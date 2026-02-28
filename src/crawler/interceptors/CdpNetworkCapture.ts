/**
 * CDP Network Capture
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Использует Chrome DevTools Protocol для перехвата XHR/Fetch/WebSocket запросов.
 * 
 * Область ответственности (после разделения с ResourceInterceptor):
 * - JSON API responses с embedded URLs
 * - XHR/Fetch запросы общего назначения
 * - WebSocket соединения
 * - Streaming media (HLS, DASH)
 * 
 * НЕ отвечает за (ResourceInterceptor handles):
 * - Изображения, шрифты, CSS, JS (glob pattern route)
 * - WebGL/3D ресурсы (.glb, .gltf, textures) — fetch/xhr intercept в ResourceInterceptor
 * - Audio/Video файлы — fetch/xhr intercept в ResourceInterceptor
 * 
 * Согласно исследованию web-archiving:
 * - CDP Fetch domain позволяет перехватывать на Response stage
 * - Network domain даёт полную картину всех запросов
 * 
 * DRY: Content-types импортируются из @core/constants
 */

import type { Page, CDPSession } from 'playwright';
import type { AssetRegistry } from '@assets/AssetRegistry';
import type { ILogger } from '@core/interfaces/ILogger';
import * as fs from 'fs';
import * as path from 'path';
import { isJsonContentType } from './ContentTypeDetector';
import { extractUrlsFromJson } from './JsonUrlExtractor';

/**
 * Захваченный ресурс
 */
export interface CapturedResource {
  url: string;
  method: string;
  resourceType: string;
  status: number;
  contentType: string;
  body: Buffer | undefined;
  base64Encoded: boolean;
  headers: Record<string, string>;
  timestamp: number;
}

/**
 * Опции CDP Capture
 */
export interface CdpCaptureOptions {
  /** Захватывать response bodies */
  captureBodies?: boolean;
  /** Максимальный размер body для захвата (bytes) */
  maxBodySize?: number;
  /** Паттерны URL для перехвата (по умолчанию все) */
  urlPatterns?: string[];
  /** Типы ресурсов для перехвата */
  resourceTypes?: string[];
}

/**
 * Default options — фокус на XHR/Fetch/WebSocket для JSON API
 */
const DEFAULT_CDP_OPTIONS: CdpCaptureOptions = {
  captureBodies: true,
  maxBodySize: 10 * 1024 * 1024, // 10MB для JSON (обычно меньше)
  urlPatterns: ['*'],
  resourceTypes: ['XHR', 'Fetch', 'WebSocket', 'Other'],
};

/**
 * CDP Network Capture
 * 
 * Использует Chrome DevTools Protocol для полного перехвата сетевых запросов.
 */
export class CdpNetworkCapture {
  private client: CDPSession | null = null;
  private readonly resources: Map<string, CapturedResource> = new Map();
  private readonly pendingUrls = new Set<string>();
  private capturedCount = 0;
  
  /** Счётчик URL извлечённых из JSON API responses */
  private jsonExtractedCount = 0;
  
  private isAttached = false;
  private readonly options: Required<CdpCaptureOptions>;
  
  /** Директория для сохранения захваченных ресурсов */
  private outputDir: string | null = null;

  constructor(
    private readonly assetRegistry: AssetRegistry,
    private readonly logger: ILogger,
    options: CdpCaptureOptions = {},
  ) {
    // Merge with defaults
    this.options = {
      captureBodies: options.captureBodies ?? DEFAULT_CDP_OPTIONS.captureBodies ?? true,
      maxBodySize: options.maxBodySize ?? DEFAULT_CDP_OPTIONS.maxBodySize ?? 50 * 1024 * 1024,
      urlPatterns: options.urlPatterns ?? DEFAULT_CDP_OPTIONS.urlPatterns ?? ['*'],
      resourceTypes: options.resourceTypes ?? DEFAULT_CDP_OPTIONS.resourceTypes ?? [],
    };
  }

  /**
   * Подключает CDP capture к странице
   */
  async attach(page: Page): Promise<void> {
    if (this.isAttached) {
      this.logger.info('CDP capture already attached');
      return;
    }

    try {
      // Создаём CDP сессию
      this.client = await page.context().newCDPSession(page);
      
      // Включаем Network domain
      await this.client.send('Network.enable');
      
      // Включаем Fetch domain для interception
      await this.client.send('Fetch.enable', {
        patterns: [
          {
            urlPattern: '*',
            requestStage: 'Response', // Перехват на Response stage
          },
        ],
      });

      // Слушаем события
      this.client.on('Network.requestWillBeSent', this.handleRequestWillBeSent.bind(this));
      this.client.on('Network.responseReceived', this.handleResponseReceived.bind(this));
      this.client.on('Fetch.requestPaused', this.handleRequestPaused.bind(this));
      this.client.on('Network.loadingFinished', this.handleLoadingFinished.bind(this));

      this.isAttached = true;
      
      this.logger.info('CDP network capture attached', {
        features: ['xhr-fetch', 'json-api', 'url-extraction'],
        resourceTypes: this.options.resourceTypes,
      });
    } catch (error) {
      this.logger.error('Failed to attach CDP capture', error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Отключает CDP capture
   */
  async detach(): Promise<void> {
    if (!this.client) return;

    try {
      await this.client.send('Fetch.disable');
      await this.client.send('Network.disable');
      await this.client.detach();
    } catch {
      // Игнорируем ошибки при отключении
    }

    this.client = null;
    this.isAttached = false;
    this.logger.info('CDP network capture detached');
  }

  /**
   * Возвращает захваченные ресурсы
   */
  getResources(): Map<string, CapturedResource> {
    return new Map(this.resources);
  }

  /**
   * Возвращает количество захваченных ресурсов
   */
  getCapturedCount(): number {
    return this.capturedCount;
  }
  
  /**
   * Возвращает количество URL извлечённых из JSON API responses
   */
  getJsonExtractedCount(): number {
    return this.jsonExtractedCount;
  }
  
  /**
   * Устанавливает директорию для сохранения ресурсов
   */
  setOutputDirectory(dir: string): void {
    this.outputDir = dir;
  }
  
  /**
   * Сохраняет захваченные ресурсы на диск
   * Возвращает Map: URL -> localPath
   * 
   * @param pathResolver - функция для получения локального пути из URL
   */
  async saveCapturedResources(
    pathResolver: (url: string) => string,
  ): Promise<Map<string, string>> {
    const results = new Map<string, string>();
    
    if (!this.outputDir) {
      this.logger.warn('Output directory not set, skipping CDP resource save');
      return results;
    }
    
    for (const [url, resource] of this.resources) {
      if (!resource.body) continue;
      
      try {
        const localPath = pathResolver(url);
        const fullPath = path.join(this.outputDir, localPath);
        
        // Валидация пути (защита от path traversal)
        const normalizedFull = path.normalize(fullPath);
        const normalizedOutput = path.normalize(this.outputDir);
        if (!normalizedFull.startsWith(normalizedOutput)) {
          this.logger.warn('Path traversal attempt blocked', { url, localPath });
          continue;
        }
        
        // Ensure directory exists
        await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
        
        // Write body to file
        await fs.promises.writeFile(fullPath, resource.body);
        
        results.set(url, localPath);
        
        this.logger.info('CDP resource saved to disk', {
          url,
          localPath,
          size: resource.body.length,
        });
      } catch (error) {
        this.logger.error('Failed to save CDP resource', error instanceof Error ? error : new Error(String(error)));
      }
    }
    
    return results;
  }

  /**
   * Возвращает pending URLs для скачивания
   */
  getPendingUrls(): string[] {
    return Array.from(this.pendingUrls);
  }

  /**
   * Возвращает pending URLs и очищает Buffer'ы для освобождения памяти
   *
   * ВАЖНО: Вызывать после получения URLs, перед повторным использованием capture.
   * Это предотвращает накопление Buffer'ов в памяти при обработке множества страниц.
   */
  flushAndClear(): string[] {
    const urls = Array.from(this.pendingUrls);

    // Полная очистка Buffer'ов для GC
    this.resources.forEach(resource => {
      resource.body = undefined;
    });
    this.resources.clear();
    this.pendingUrls.clear();
    this.capturedCount = 0;
    this.jsonExtractedCount = 0;

    return urls;
  }

  /**
   * Сбрасывает состояние
   */
  reset(): void {
    this.resources.clear();
    this.pendingUrls.clear();
    this.capturedCount = 0;
    this.jsonExtractedCount = 0;
  }

  /**
   * Обрабатывает Network.requestWillBeSent
   */
  private handleRequestWillBeSent(params: unknown): void {
    const event = params as {
      requestId: string;
      request: { url: string; method: string };
      type?: string;
    };

    // Логируем для отладки
    if (event.request.url.includes('/assets/') || 
        event.request.url.includes('/audios/') ||
        event.request.url.includes('/models/')) {
      this.logger.info('CDP: Request will be sent', {
        url: event.request.url,
        method: event.request.method,
        type: event.type,
      });
    }
  }

  /**
   * Обрабатывает Network.responseReceived
   */
  private handleResponseReceived(params: unknown): void {
    const event = params as {
      requestId: string;
      response: {
        url: string;
        status: number;
        headers: Record<string, string>;
        mimeType?: string;
      };
    };

    const { response } = event;
    const contentType = response.headers['content-type'] || response.mimeType || '';

    // Проверяем, нужно ли захватывать этот ресурс
    if (this.shouldCapture(response.url, contentType)) {
      this.logger.info('CDP: Response received for capture', {
        url: response.url,
        status: response.status,
        contentType,
      });
    }
  }

  /**
   * Обрабатывает Fetch.requestPaused
   * 
   * Это основное место для перехвата JSON API response bodies
   * и извлечения URLs из JSON контента.
   */
  private async handleRequestPaused(params: unknown): Promise<void> {
    const event = params as {
      requestId: string;
      request: { url: string; method: string };
      resourceType?: string;
      responseStatusCode?: number;
      responseHeaders?: Array<{ name: string; value: string }>;
    };

    const { requestId, request, resourceType, responseStatusCode, responseHeaders } = event;

    // Если нет response status - это request stage, пропускаем
    if (!responseStatusCode) {
      await this.continueRequest(requestId);
      return;
    }

    // Получаем content-type из headers
    const contentTypeHeader = responseHeaders?.find(
      h => h.name.toLowerCase() === 'content-type'
    );
    const contentType = contentTypeHeader?.value || '';

    // Фокус на JSON API responses
    if (!isJsonContentType(contentType)) {
      await this.continueRequest(requestId);
      return;
    }

    try {
      // Захватываем response body для JSON
      const response = await this.client?.send('Fetch.getResponseBody', { requestId });
      
      if (response) {
        const body = response.body;
        const base64Encoded = response.base64Encoded;

        // Декодируем body в строку
        const bodyString = base64Encoded 
          ? Buffer.from(body as string, 'base64').toString('utf-8')
          : body as string;

        // Извлекаем URLs из JSON
        const result = extractUrlsFromJson(bodyString, request.url, (u) => this.assetRegistry.has(u));
        
        if (result.count > 0) {
          for (const extractedUrl of result.urls) {
            this.pendingUrls.add(extractedUrl);
            this.jsonExtractedCount++;
          }
          
          this.logger.info('CDP: URLs extracted from JSON API response', {
            url: request.url,
            count: result.count,
            resourceType,
          });
        }

        // Сохраняем JSON ресурс (опционально, для debugging)
        if (this.options.captureBodies && bodyString.length <= this.options.maxBodySize) {
          const resource: CapturedResource = {
            url: request.url,
            method: request.method,
            resourceType: resourceType || 'XHR',
            status: responseStatusCode,
            contentType,
            body: Buffer.from(bodyString, 'utf-8'),
            base64Encoded: false,
            headers: this.headersToObject(responseHeaders || []),
            timestamp: Date.now(),
          };
          
          this.resources.set(request.url, resource);
          this.capturedCount++;
        }
      }
    } catch (error) {
      this.logger.info('CDP: Failed to process JSON response', {
        url: request.url,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    // Продолжаем запрос
    await this.continueRequest(requestId);
  }

  /**
   * Обрабатывает Network.loadingFinished
   */
  private handleLoadingFinished(_params: unknown): void {
    // Можно использовать для получения body если не используем Fetch domain
  }

  /**
   * Продолжает запрос
   */
  private async continueRequest(requestId: string): Promise<void> {
    try {
      await this.client?.send('Fetch.continueRequest', { requestId });
    } catch {
      // Игнорируем ошибки
    }
  }

  /**
   * Проверяет, нужно ли захватывать ресурс (только JSON API)
   */
  private shouldCapture(_url: string, contentType: string): boolean {
    return isJsonContentType(contentType);
  }

  /**
   * Конвертирует headers array в object
   */
  private headersToObject(headers: Array<{ name: string; value: string }>): Record<string, string> {
    const result: Record<string, string> = {};
    for (const header of headers) {
      result[header.name] = header.value;
    }
    return result;
  }
}
