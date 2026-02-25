/**
 * CDP Network Capture
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Использует Chrome DevTools Protocol для полного перехвата сетевых запросов.
 * 
 * Используется как дополнение к ResourceInterceptor для:
 * - Полного перехвата fetch/XHR запросов
 * - Захвата response bodies для любого content-type
 * - Перехвата WebSocket соединений
 * - Захвата запросов которые пропускает Playwright Route API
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
import {
  WEBGL_CONTENT_TYPES,
  ALL_ASSET_EXTENSIONS,
} from '@core/constants';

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
 * Content-types которые всегда захватываем (объединение из констант)
 */
const CAPTURE_CONTENT_TYPES = [
  ...WEBGL_CONTENT_TYPES,
  'audio/',
  'video/',
  'model/',
];

/**
 * Default options
 */
const DEFAULT_CDP_OPTIONS: CdpCaptureOptions = {
  captureBodies: true,
  maxBodySize: 50 * 1024 * 1024, // 50MB
  urlPatterns: ['*'],
  resourceTypes: ['Document', 'Stylesheet', 'Image', 'Media', 'Font', 'Script', 'XHR', 'Fetch', 'WebSocket', 'Other'],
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
  private isAttached = false;
  private readonly options: Required<CdpCaptureOptions>;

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
        features: ['network', 'fetch-response', 'body-capture'],
        options: this.options.captureBodies ? 'with-bodies' : 'headers-only',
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

    return urls;
  }

  /**
   * Сбрасывает состояние
   */
  reset(): void {
    this.resources.clear();
    this.pendingUrls.clear();
    this.capturedCount = 0;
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
   * Это основное место для перехвата response bodies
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

    // Проверяем, нужно ли захватывать
    if (!this.shouldCapture(request.url, contentType)) {
      await this.continueRequest(requestId);
      return;
    }

    // Check if we should capture bodies
    if (!this.options.captureBodies) {
      // Just add URL without body
      if (!this.assetRegistry.has(request.url)) {
        this.pendingUrls.add(request.url);
        this.capturedCount++;
        
        this.logger.info('CDP: Resource URL captured (no body)', {
          url: request.url,
          contentType,
          resourceType,
        });
      }
      await this.continueRequest(requestId);
      return;
    }

    try {
      // Захватываем response body
      const response = await this.client?.send('Fetch.getResponseBody', { requestId });
      
      if (response) {
        const body = response.body;
        const base64Encoded = response.base64Encoded;

        // Создаём CapturedResource
        const resource: CapturedResource = {
          url: request.url,
          method: request.method,
          resourceType: resourceType || 'Unknown',
          status: responseStatusCode,
          contentType,
          body: base64Encoded 
            ? Buffer.from(body as string, 'base64')
            : Buffer.from(body as string, 'utf-8'),
          base64Encoded,
          headers: this.headersToObject(responseHeaders || []),
          timestamp: Date.now(),
        };

        // Проверяем размер body
        if (resource.body && resource.body.length > this.options.maxBodySize) {
          this.logger.warn('CDP: Response body too large, skipping', {
            url: request.url,
            size: resource.body.length,
            maxSize: this.options.maxBodySize,
          });
        } else {
          // Сохраняем ресурс
          this.resources.set(request.url, resource);
          this.capturedCount++;

          // Добавляем в pending URLs для скачивания
          if (!this.assetRegistry.has(request.url)) {
            this.pendingUrls.add(request.url);
            
            this.logger.info('CDP: Resource captured', {
              url: request.url,
              contentType,
              size: resource.body?.length || 0,
              resourceType,
            });
          }
        }
      }
    } catch (error) {
      // Ошибка при получении body - продолжаем запрос
      this.logger.info('CDP: Failed to get response body', {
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
   * Проверяет, нужно ли захватывать ресурс
   */
  private shouldCapture(url: string, contentType: string): boolean {
    const lowerContentType = contentType.toLowerCase();

    // Проверяем content-type
    if (CAPTURE_CONTENT_TYPES.some(type => lowerContentType.includes(type.toLowerCase()))) {
      return true;
    }

    // Проверяем по расширению URL (используем ALL_ASSET_EXTENSIONS из констант)
    return ALL_ASSET_EXTENSIONS.some(ext => url.toLowerCase().endsWith(ext));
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
