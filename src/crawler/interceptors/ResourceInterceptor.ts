/**
 * Resource Interceptor
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Перехватывает сетевые ресурсы через Playwright route/response API.
 * 
 * Используется для:
 * - WebGL текстур (Three.js, Babylon.js)
 * - 3D моделей (.glb, .gltf)
 * - Шейдеров (.glsl, .vert, .frag)
 * - Бинарных данных (.bin, .wasm)
 * - Шрифтов, изображений, etc.
 * - JSON API responses с embedded URLs
 * - Audio/Video файлов (new Audio(), AudioContext)
 * 
 * Согласно kimithreejs.md - Dual-Channel Interception:
 * - Primary: page.route() перехватывает запросы ДО отправки
 * - Fallback: page.on('response') ловит пропущенные
 * 
 * DRY: Расширения и content-types импортируются из @core/constants
 */

import type { Page } from 'playwright';
import type { IResourceInterceptor } from '@core/interfaces/IResourceInterceptor';
import type { AssetRegistry } from '@assets/AssetRegistry';
import type { ILogger } from '@core/interfaces/ILogger';
import type { IRequestFilter } from '@core/interfaces/IRequestFilter';
import {
  ASSET_EXTENSIONS_WITHOUT_DOT,
  WEBGL_CONTENT_TYPES,
  AUDIO_CONTENT_TYPES,
  VIDEO_CONTENT_TYPES,
  JSON_CONTENT_TYPES,
} from '@core/constants';
import { ASSET_DOWNLOAD_LIMITER } from '@core/concurrency';
import { resolveUrl } from '@core/utils';

/**
 * URL pattern для поиска в JSON
 */
const URL_PATTERN = /https?:\/\/[^\s"\'<>]+\.(png|jpg|jpeg|webp|svg|gif|glb|gltf|ktx2|dds|hdr|bin|buf|woff2?|ttf|otf|mp3|wav|mp4|webm|ogg|m4a|aac|flac|json|exr)/gi;

/**
 * Создаёт glob паттерн для route
 */
function createRoutePattern(): string {
  return `**/*.{${ASSET_EXTENSIONS_WITHOUT_DOT.join(',')}}`;
}

/**
 * Resource Interceptor - перехватывает сетевые запросы для ассетов
 * 
 * ВАЖНО: attach() должен вызываться ДО page.goto()
 */
export class ResourceInterceptor implements IResourceInterceptor {
  /** Очередь URL для отложенного скачивания */
  private readonly pendingUrls = new Set<string>();
  
  /** Счётчик захваченных ресурсов */
  private capturedCount = 0;
  
  /** Счётчик URL извлечённых из JSON */
  private jsonExtractedCount = 0;
  
  /** Счётчик audio ресурсов */
  private audioCapturedCount = 0;
  
  /** Flag для отслеживания инициализации */
  private isAttached = false;
  
  /** Текущая страница */
  private currentPage: Page | null = null;

  constructor(
    private readonly assetRegistry: AssetRegistry,
    private readonly logger: ILogger,
    private readonly requestFilter?: IRequestFilter,
  ) {}

  /**
   * Подключает перехватчик к странице
   * ВАЖНО: Вызывать ДО page.goto()
   */
  async attach(page: Page): Promise<void> {
    if (this.isAttached && this.currentPage === page) {
      this.logger.info('Interceptor already attached to this page');
      return;
    }
    
    // Reset для новой страницы
    if (this.currentPage !== page) {
      this.reset();
    }
    
    this.currentPage = page;
    
    // Primary: page.route() для перехвата ДО отправки
    await this.attachRouteHandler(page);
    
    // Secondary: перехват fetch/XHR для JSON
    await this.attachFetchInterceptor(page);
    
    // Fallback: page.on('response') для пропущенных
    this.attachResponseListener(page);
    
    this.isAttached = true;
    
    this.logger.info('Resource interceptor attached', { 
      pattern: createRoutePattern(),
      features: ['assets', 'fetch/xhr', 'json-extraction', 'audio-capture']
    });
  }

  /**
   * Возвращает количество захваченных ресурсов
   */
  getCapturedCount(): number {
    return this.capturedCount;
  }

  /**
   * Возвращает количество URL извлечённых из JSON
   */
  getJsonExtractedCount(): number {
    return this.jsonExtractedCount;
  }

  /**
   * Возвращает количество захваченных audio ресурсов
   */
  getAudioCapturedCount(): number {
    return this.audioCapturedCount;
  }

  /**
   * Сбрасывает счётчики для новой страницы
   */
  reset(): void {
    this.pendingUrls.clear();
    this.capturedCount = 0;
    this.jsonExtractedCount = 0;
    this.audioCapturedCount = 0;
    this.isAttached = false;
  }

  /**
   * Скачивает все захваченные ресурсы
   */
  async flushPendingDownloads(): Promise<void> {
    const urls = Array.from(this.pendingUrls);
    this.pendingUrls.clear();
    
    if (urls.length === 0) {
      this.logger.info('No pending downloads to flush');
      return;
    }
    
    this.logger.info('Flushing pending downloads', { 
      count: urls.length,
      fromJson: this.jsonExtractedCount,
      audioCount: this.audioCapturedCount,
    });
    
    // Скачиваем параллельно с throttling через p-limit
    const promises = urls.map(url => 
      ASSET_DOWNLOAD_LIMITER(() => this.assetRegistry.register(url).catch(error => {
        this.logger.warn('Failed to download captured resource', { 
          url, 
          error: error instanceof Error ? error.message : String(error) 
        });
      }))
    );
    
    await Promise.all(promises);
    
    this.logger.info('Pending downloads completed', { count: urls.length });
  }

  /**
   * Подключает route handler для перехвата запросов
   */
  private async attachRouteHandler(page: Page): Promise<void> {
    const pattern = createRoutePattern();
    
    await page.route(pattern, async (route) => {
      const request = route.request();
      const url = request.url();
      const resourceType = request.resourceType();
      
      try {
        // Проверяем фильтр для пропуска нежелательных URL (streaming, xjs и т.д.)
        if (this.requestFilter?.shouldSkip(url, resourceType)) {
          const reason = this.requestFilter.getSkipReason(url);
          this.logger.info('Skipping filtered URL', { url, reason });
          await route.continue();
          return;
        }
        
        // Пропускаем если уже зарегистрирован
        if (this.assetRegistry.has(url)) {
          await route.continue();
          return;
        }
        
        // ВАЖНО: НЕ пропускать fetch/xhr для WebGL ресурсов!
        // Three.js использует fetch для загрузки .glb, .bin, textures
        
        // Получаем response с увеличенным timeout для больших файлов
        const response = await route.fetch({ timeout: 120000 });
        const body = await response.body();
        
        // Регистрируем в очереди для скачивания
        this.pendingUrls.add(url);
        this.capturedCount++;
        
        this.logger.info('Resource captured via route', { 
          url, 
          resourceType,
          size: body.length 
        });
        
        // Продолжаем с оригинальным response (страница получает данные)
        await route.fulfill({ response });
        
      } catch (error) {
        this.logger.warn('Route handler error, adding to fallback queue', { 
          url, 
          error: error instanceof Error ? error.message : String(error) 
        });
        
        // Fallback: добавляем URL в pending для повторного скачивания через Node.js fetch
        // Это предотвращает потерю ассетов при timeout в route.fetch()
        if (!this.assetRegistry.has(url)) {
          this.pendingUrls.add(url);
          this.capturedCount++;
        }
        
        await route.continue();
      }
    });
  }

  /**
   * Подключает fetch/XHR interceptor для JSON responses и binary
   * 
   * Перехватывает API calls и извлекает URLs из JSON
   * Также захватывает audio/binary responses
   */
  private async attachFetchInterceptor(page: Page): Promise<void> {
    // Перехватываем все запросы для анализа fetch/XHR
    await page.route('**/*', async (route) => {
      const request = route.request();
      const url = request.url();
      const resourceType = request.resourceType();
      
      // Обрабатываем только fetch и xhr запросы
      if (resourceType !== 'fetch' && resourceType !== 'xhr') {
        await route.continue();
        return;
      }
      
      try {
        // Получаем response с увеличенным timeout для больших файлов
        const response = await route.fetch({ timeout: 120000 });
        const contentType = response.headers()['content-type'] || '';
        
        // Анализируем JSON responses
        if (this.isJsonContentType(contentType)) {
          const text = await response.text();
          const extractedCount = this.extractUrlsFromJson(text, url);
          
          if (extractedCount > 0) {
            this.logger.info('URLs extracted from JSON response', {
              url,
              count: extractedCount,
            });
          }
          
          // Возвращаем оригинальный response
          await route.fulfill({ response });
        } 
        // Захватываем audio content через fetch/XHR
        else if (this.isAudioContentType(contentType)) {
          if (!this.assetRegistry.has(url)) {
            this.pendingUrls.add(url);
            this.audioCapturedCount++;
            this.capturedCount++;
            
            this.logger.info('Audio captured via fetch interceptor', {
              url,
              contentType,
            });
          }
          await route.fulfill({ response });
        }
        // Захватываем video content через fetch/XHR
        else if (this.isVideoContentType(contentType)) {
          if (!this.assetRegistry.has(url)) {
            this.pendingUrls.add(url);
            this.capturedCount++;
            
            this.logger.info('Video captured via fetch interceptor', {
              url,
              contentType,
            });
          }
          await route.fulfill({ response });
        }
        else {
          // Не JSON/Audio/Video - просто продолжаем
          await route.fulfill({ response });
        }
        
      } catch (error) {
        this.logger.warn('Fetch interceptor error, adding to fallback queue', { 
          url, 
          error: error instanceof Error ? error.message : String(error) 
        });
        
        // Fallback: добавляем URL в pending для повторного скачивания
        if (!this.assetRegistry.has(url)) {
          this.pendingUrls.add(url);
          this.capturedCount++;
        }
        
        await route.continue();
      }
    });
  }

  /**
   * Подключает response listener для пропущенных ресурсов
   */
  private attachResponseListener(page: Page): void {
    page.on('response', async (response) => {
      const url = response.url();
      const headers = response.headers();
      const contentType = headers['content-type'] || '';
      const status = response.status();
      
      // Пропускаем ошибки
      if (status >= 400) return;
      
      // Проверяем по content-type для пропущенных WebGL ресурсов
      if (this.isWebGlContentType(contentType) && !this.assetRegistry.has(url)) {
        this.pendingUrls.add(url);
        this.capturedCount++;
        
        this.logger.info('Resource captured via response', { 
          url, 
          contentType,
          status 
        });
      }
      
      // Проверяем audio content-type
      if (this.isAudioContentType(contentType) && !this.assetRegistry.has(url)) {
        this.pendingUrls.add(url);
        this.audioCapturedCount++;
        this.capturedCount++;
        
        this.logger.info('Audio captured via response listener', { 
          url, 
          contentType,
          status 
        });
      }
      
      // Проверяем video content-type
      if (this.isVideoContentType(contentType) && !this.assetRegistry.has(url)) {
        this.pendingUrls.add(url);
        this.capturedCount++;
        
        this.logger.info('Video captured via response listener', { 
          url, 
          contentType,
          status 
        });
      }
      
      // Дополнительно проверяем JSON responses которые не были перехвачены через route
      if (this.isJsonContentType(contentType)) {
        try {
          const text = await response.text();
          this.extractUrlsFromJson(text, url);
        } catch {
          // Игнорируем ошибки парсинга
        }
      }
    });
  }

  /**
   * Проверяет, является ли content-type WebGL-связанным
   */
  private isWebGlContentType(contentType: string): boolean {
    const lower = contentType.toLowerCase();
    return WEBGL_CONTENT_TYPES.some(type => lower.includes(type));
  }

  /**
   * Проверяет, является ли content-type audio
   */
  private isAudioContentType(contentType: string): boolean {
    const lower = contentType.toLowerCase();
    return AUDIO_CONTENT_TYPES.some(type => lower.includes(type)) ||
           lower.startsWith('audio/');
  }

  /**
   * Проверяет, является ли content-type video
   */
  private isVideoContentType(contentType: string): boolean {
    const lower = contentType.toLowerCase();
    return VIDEO_CONTENT_TYPES.some(type => lower.includes(type)) ||
           lower.startsWith('video/');
  }

  /**
   * Проверяет, является ли content-type JSON
   */
  private isJsonContentType(contentType: string): boolean {
    const lower = contentType.toLowerCase();
    return JSON_CONTENT_TYPES.some(type => lower.includes(type));
  }

  /**
   * Извлекает URLs из JSON text
   * 
   * Ищет URL паттерны в строковом представлении JSON
   */
  private extractUrlsFromJson(jsonText: string, baseUrl: string): number {
    let count = 0;
    
    try {
      // Прямой поиск URL паттернов в JSON
      const matches = jsonText.match(URL_PATTERN);
      
      if (matches) {
        for (const url of matches) {
          // Резолвим относительные URL
          const absoluteUrl = resolveUrl(url, baseUrl);
          
          if (absoluteUrl && !this.assetRegistry.has(absoluteUrl)) {
            this.pendingUrls.add(absoluteUrl);
            this.jsonExtractedCount++;
            count++;
          }
        }
      }
      
      // Дополнительно парсим JSON для более глубокого анализа
      const data = JSON.parse(jsonText);
      const deepUrls = this.findUrlsInObject(data, baseUrl);
      
      for (const url of deepUrls) {
        if (!this.assetRegistry.has(url)) {
          this.pendingUrls.add(url);
          this.jsonExtractedCount++;
          count++;
        }
      }
      
    } catch {
      // Invalid JSON или ошибка парсинга - игнорируем
    }
    
    return count;
  }

  /**
   * Рекурсивно ищет URLs в объекте
   */
  private findUrlsInObject(obj: unknown, baseUrl: string): string[] {
    const urls: string[] = [];
    
    const traverse = (value: unknown): void => {
      if (typeof value === 'string') {
        // Проверяем, выглядит ли строка как URL
        if (value.startsWith('http://') || value.startsWith('https://')) {
          const absoluteUrl = resolveUrl(value, baseUrl);
          if (absoluteUrl) {
            urls.push(absoluteUrl);
          }
        } else if (value.startsWith('/assets/') || value.startsWith('/images/')) {
          // Относительные пути к ассетам
          const absoluteUrl = resolveUrl(value, baseUrl);
          if (absoluteUrl) {
            urls.push(absoluteUrl);
          }
        }
      } else if (Array.isArray(value)) {
        value.forEach(traverse);
      } else if (typeof value === 'object' && value !== null) {
        Object.values(value).forEach(traverse);
      }
    };
    
    traverse(obj);
    return urls;
  }
}
