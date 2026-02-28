/**
 * Resource Interceptor
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Перехватывает сетевые ресурсы через Playwright route/response API.
 * 
 * Область ответственности (после разделения с CdpNetworkCapture):
 * - Изображения, шрифты, CSS, JS (через page.route с glob pattern)
 * - WebGL/3D ресурсы (.glb, .gltf, textures) — через fetch/xhr intercept
 * - Audio/Video файлы — через fetch/xhr intercept
 * 
 * НЕ отвечает за (CdpNetworkCapture handles):
 * - JSON API responses с embedded URLs
 * - XHR/Fetch запросы общего назначения
 * - WebSocket соединения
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
import { ASSET_EXTENSIONS_WITHOUT_DOT } from '@core/constants';
import { ASSET_DOWNLOAD_LIMITER } from '@core/concurrency';
import { 
  isWebGlContentType, 
  isAudioContentType, 
  isVideoContentType 
} from './ContentTypeDetector';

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

  /** Map для отслеживания range requests: canonical URL -> content-length */
  private readonly rangeRequests = new Map<string, number>();

  /** Множество уже обработанных canonical URLs (для deduplication) */
  private readonly processedRangeUrls = new Set<string>();

  /** Счётчик захваченных ресурсов */
  private capturedCount = 0;

  /** Счётчик audio ресурсов */
  private audioCapturedCount = 0;

  /** Счётчик video ресурсов */
  private videoCapturedCount = 0;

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
      features: ['assets', 'fetch/xhr-webgl', 'audio-capture', 'video-capture']
    });
  }

  /**
   * Возвращает количество захваченных ресурсов
   */
  getCapturedCount(): number {
    return this.capturedCount;
  }

  /**
   * Возвращает количество захваченных audio ресурсов
   */
  getAudioCapturedCount(): number {
    return this.audioCapturedCount;
  }

  /**
   * Возвращает количество захваченных video ресурсов
   */
  getVideoCapturedCount(): number {
    return this.videoCapturedCount;
  }

  /**
   * Сбрасывает счётчики для новой страницы
   */
  reset(): void {
    this.pendingUrls.clear();
    this.capturedCount = 0;
    this.audioCapturedCount = 0;
    this.videoCapturedCount = 0;
    this.isAttached = false;
  }

  /**
   * Скачивает все захваченные ресурсы
   */
  async flushPendingDownloads(): Promise<void> {
    const urls = Array.from(this.pendingUrls);
    this.pendingUrls.clear();
    
    if (urls.length === 0 && this.rangeRequests.size === 0) {
      this.logger.info('No pending downloads to flush');
      return;
    }
    
    this.logger.info('Flushing pending downloads', { 
      count: urls.length,
      rangeRequests: this.rangeRequests.size,
      audioCount: this.audioCapturedCount,
      videoCount: this.videoCapturedCount,
    });
    
    // Скачиваем обычные ресурсы параллельно с throttling через p-limit
    const promises = urls.map(url => 
      ASSET_DOWNLOAD_LIMITER(() => this.assetRegistry.register(url).catch(error => {
        this.logger.warn('Failed to download captured resource', { 
          url, 
          error: error instanceof Error ? error.message : String(error) 
        });
      }))
    );
    
    await Promise.all(promises);
    
    // === Process Range Requests: Download full videos ===
    for (const [canonicalUrl, expectedSize] of this.rangeRequests) {
      if (!this.assetRegistry.has(canonicalUrl)) {
        this.logger.info('Downloading full video from range request', {
          url: canonicalUrl,
          expectedSize,
        });
        
        try {
          const localPath = await ASSET_DOWNLOAD_LIMITER(() =>
            this.assetRegistry.register(canonicalUrl)
          );
          
          this.logger.info('Full video downloaded', {
            url: canonicalUrl,
            localPath,
            expectedSize,
          });
        } catch (error) {
          this.logger.error('Failed to download full video', error instanceof Error ? error : new Error(String(error)));
        }
      } else {
        this.logger.info('Video already registered, skipping range request', {
          url: canonicalUrl,
        });
      }
    }
    
    // Clear range request tracking
    this.rangeRequests.clear();
    this.processedRangeUrls.clear();
    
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
   * Подключает fetch/XHR interceptor для WebGL, Audio, Video ресурсов
   * 
   * ВАЖНО: Этот метод перехватывает ТОЛЬКО бинарные/медиа контенты через fetch/xhr.
   * JSON API responses обрабатываются CdpNetworkCapture.
   * 
   * Three.js/Babylon.js используют fetch для загрузки:
   * - .glb, .gltf (3D models)
   * - .bin (binary data)
   * - textures (png, jpg, ktx2, dds)
   */
  private async attachFetchInterceptor(page: Page): Promise<void> {
    await page.route('**/*', async (route) => {
      const request = route.request();
      const url = request.url();
      const resourceType = request.resourceType();
      
      // Обрабатываем только fetch и xhr запросы
      if (resourceType !== 'fetch' && resourceType !== 'xhr') {
        await route.continue();
        return;
      }
      
      // Проверяем фильтр для пропуска нежелательных URL (streaming, xjs и т.д.)
      if (this.requestFilter?.shouldSkip(url, resourceType)) {
        const reason = this.requestFilter.getSkipReason(url);
        this.logger.info('Skipping filtered URL in fetch interceptor', { url, reason });
        await route.continue();
        return;
      }
      
      try {
        // Получаем response с увеличенным timeout для больших файлов
        const response = await route.fetch({ timeout: 120000 });
        const contentType = response.headers()['content-type'] || '';
        
        // Захватываем WebGL/3D контент (Three.js/Babylon.js assets)
        if (isWebGlContentType(contentType)) {
          if (!this.assetRegistry.has(url)) {
            this.pendingUrls.add(url);
            this.capturedCount++;
            
            this.logger.info('WebGL/3D resource captured via fetch interceptor', {
              url,
              contentType,
              resourceType,
            });
          }
          await route.fulfill({ response });
          return;
        }
        
        // Захватываем audio content через fetch/XHR
        if (isAudioContentType(contentType)) {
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
          return;
        }
        
        // Захватываем video content через fetch/XHR
        if (isVideoContentType(contentType)) {
          if (!this.assetRegistry.has(url)) {
            this.pendingUrls.add(url);
            this.videoCapturedCount++;
            this.capturedCount++;
            
            this.logger.info('Video captured via fetch interceptor', {
              url,
              contentType,
            });
          }
          await route.fulfill({ response });
          return;
        }
        
        // JSON API responses - НЕ обрабатываем здесь!
        // CdpNetworkCapture отвечает за JSON extraction
        // Просто продолжаем запрос без захвата
        await route.fulfill({ response });
        
      } catch (error) {
        this.logger.warn('Fetch interceptor error, continuing request', { 
          url, 
          error: error instanceof Error ? error.message : String(error) 
        });
        
        await route.continue();
      }
    });
  }

  /**
   * Извлекает canonical URL из URL с Range параметрами
   * Удаляет query-параметры связанные с range запросами
   */
  private extractCanonicalUrl(url: string): string {
    try {
      const parsed = new URL(url);
      // Remove range-related query params
      parsed.searchParams.delete('range');
      parsed.searchParams.delete('start');
      parsed.searchParams.delete('end');
      return parsed.origin + parsed.pathname;
    } catch {
      return url.split('?')[0] ?? url;
    }
  }

  /**
   * Подключает response listener для пропущенных ресурсов
   * 
   * Fallback для WebGL/audio/video, которые не были перехвачены через route.
   */
  private attachResponseListener(page: Page): void {
    page.on('response', async (response) => {
      const url = response.url();
      const headers = response.headers();
      const contentType = headers['content-type'] || '';
      const status = response.status();
      
      // Пропускаем ошибки
      if (status >= 400) return;
      
      // === Range Request Detection (status 206) ===
      // Видео/аудио файлы могут запрашиваться чанками через Range header
      if (status === 206 && isVideoContentType(contentType)) {
        const canonicalUrl = this.extractCanonicalUrl(url);
        const contentLength = parseInt(headers['content-length'] || '0', 10);
        
        if (!this.processedRangeUrls.has(canonicalUrl)) {
          this.rangeRequests.set(canonicalUrl, contentLength);
          this.processedRangeUrls.add(canonicalUrl);
          this.logger.info('Range request detected for video', {
            canonicalUrl,
            contentLength,
            originalUrl: url,
          });
        }
        return; // Skip adding to pendingUrls - will be downloaded fully in flush
      }
      
      // Проверяем по content-type для пропущенных WebGL ресурсов
      if (isWebGlContentType(contentType) && !this.assetRegistry.has(url)) {
        this.pendingUrls.add(url);
        this.capturedCount++;
        
        this.logger.info('WebGL/3D resource captured via response', { 
          url, 
          contentType,
          status 
        });
      }
      
      // Проверяем audio content-type
      if (isAudioContentType(contentType) && !this.assetRegistry.has(url)) {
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
      if (isVideoContentType(contentType) && !this.assetRegistry.has(url)) {
        this.pendingUrls.add(url);
        this.videoCapturedCount++;
        this.capturedCount++;
        
        this.logger.info('Video captured via response listener', { 
          url, 
          contentType,
          status 
        });
      }
      
      // JSON API responses обрабатываются CdpNetworkCapture
      // НЕ извлекаем URLs из JSON здесь
    });
  }
}
