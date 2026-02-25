/**
 * Адаптер Crawlee
 * 
 * Обёртка над PlaywrightCrawler из Crawlee.
 * Интегрирует PageHandler для обработки страниц.
 * 
 * HTTrack-style depth tracking:
 * - Depth 0: start URL
 * - Depth 1: all links from start URL
 * - Depth N: all links from depth N-1
 * 
 * HTTrack-style domain control:
 * - sameDomainOnly: stay on same domain (-d flag)
 * - includeSubdomains: treat subdomains as same site
 * - externalDepth: separate depth for external domains
 */

import { PlaywrightCrawler, Dataset, purgeDefaultStorages } from 'crawlee';
import type { Request } from 'crawlee';
import type { ICrawler } from '@core/interfaces/ICrawler';
import type { CrawlResult, PageContext, CrawlError } from '@core/types/crawler.types';
import type { CrawlerConfig } from '@core/types/config.types';
import type { IPageHandler } from '@core/interfaces/IPageHandler';
import type { ILogger } from '@core/interfaces/ILogger';
import type { CdpNetworkCapture } from '@crawler/interceptors/CdpNetworkCapture';
import type { ResourceInterceptor } from '@crawler/interceptors/ResourceInterceptor';
import { PerformanceMonitor } from '@monitoring/PerformanceMonitor';

/**
 * Интерфейс для userData в Crawlee request
 */
interface RequestUserData {
  depth?: number;
  isExternal?: boolean;
}

/**
 * Адаптер для Crawlee PlaywrightCrawler
 */
export class CrawleeAdapter implements ICrawler {
  /** Базовый домен для same-domain фильтрации */
  private baseHostname: string = '';
  
  /** TLD для same-TLD фильтрации */
  private baseTld: string = '';

  constructor(
    private readonly pageHandler: IPageHandler,
    private readonly logger: ILogger,
    private readonly cdpCapture?: CdpNetworkCapture,
    private readonly resourceInterceptor?: ResourceInterceptor,
  ) {}

  /**
   * Запускает краулинг сайта
   */
  async crawl(baseUrl: string, config: CrawlerConfig): Promise<CrawlResult> {
    const startTime = Date.now();
    const errors: CrawlError[] = [];
    let pagesScraped = 0;
    let assetsDownloaded = 0;

    // Очищаем Dataset от предыдущего запуска
    // Это критично для повторных запусков в Electron
    try {
      await purgeDefaultStorages();
    } catch {
      // Игнорируем ошибки очистки (может не существовать)
    }

    // Извлекаем базовый домен и TLD
    this.extractBaseDomainInfo(baseUrl);

    this.logger.info('Starting Crawlee adapter', { 
      baseUrl, 
      config,
      baseHostname: this.baseHostname,
      baseTld: this.baseTld,
    });

    // Запуск мониторинга производительности (если включён)
    const perfMonitor = new PerformanceMonitor(this.logger, {
      enabled: config.enableMonitoring ?? false,
      ...(config.cpuWarningThreshold !== undefined && { cpuWarningThreshold: config.cpuWarningThreshold }),
    });
    perfMonitor.start();

    // Создаём краулер с настройками из конфига
    // Используем AutoScaledPool для адаптивного масштабирования
    const crawler = new PlaywrightCrawler({
      // Настройки таймаутов (из конфига или дефолты)
      requestHandlerTimeoutSecs: config.requestHandlerTimeoutSecs ?? 180,
      navigationTimeoutSecs: config.navigationTimeoutSecs ?? 30,
      maxRequestRetries: config.maxRequestRetries ?? 3,
      
      // AutoScaledPool configuration
      // ВАЖНО: minConcurrency должен быть > 1 для параллельной обработки
      // AutoScaledPool начинает с min и постепенно увеличивает до max
      // Для WebGL/SPA сайтов URLs добавляются последовательно (depth-based),
      // поэтому начинаем сразу с 3 параллельных запросов
      minConcurrency: Math.min(3, config.maxConcurrency),
      maxConcurrency: config.maxConcurrency,
      maxRequestsPerMinute: config.maxRequestsPerMinute ?? 200,
      
      // Настройки запуска браузера
      launchContext: {
        launchOptions: {
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
          ],
        },
      },
      
      // Pre-navigation hooks для раннего CDP attach
      // КРИТИЧНО: CDP должен быть attach'ен ДО навигации для перехвата WebGL ресурсов
      preNavigationHooks: [
        async ({ page }) => {
          // Attach CDP capture до навигации для перехвата всех запросов
          if (this.cdpCapture) {
            await this.cdpCapture.attach(page);
            this.logger.info('CDP capture attached before navigation');
          }
          
          // Attach ResourceInterceptor для WebGL ресурсов
          if (this.resourceInterceptor) {
            await this.resourceInterceptor.attach(page);
            this.logger.info('ResourceInterceptor attached before navigation');
          }
        },
      ],
      
      // Обработчик запросов
      requestHandler: async ({ page, request, enqueueLinks }) => {
        // Получаем depth из userData (HTTrack-style)
        const currentDepth = this.getRequestDepth(request);
        const isExternal = this.isRequestExternal(request);
        
        // Определяем лимит глубины в зависимости от external/internal
        const depthLimit = isExternal ? config.externalDepth : config.maxDepth;
        
        // Пропускаем если превышена глубина
        if (currentDepth > depthLimit) {
          this.logger.info('Skipping due to depth', { 
            url: request.url, 
            depth: currentDepth,
            maxDepth: depthLimit,
            isExternal,
          });
          return;
        }
        
        // Создаём контекст для обработки
        // ВАЖНО: baseUrl должен быть текущим URL страницы для корректного резолвинга путей
        const context: PageContext = {
          baseUrl: request.url,  // Используем текущий URL для резолвинга путей
          originDomain: baseUrl,  // Оригинальный домен для same-domain фильтрации
          currentDepth,
          maxDepth: config.maxDepth,
        };
        
        try {
          // Обрабатываем страницу через PageHandler
          const result = await this.pageHandler.handle(page, context);
          
          // Сохраняем результат в Dataset
          await Dataset.pushData({
            url: request.url,
            ...result,
          });
          
          pagesScraped++;
          assetsDownloaded += result.assets.length;
          
          this.logger.info('Page processed', {
            url: request.url,
            depth: currentDepth,
            links: result.links.length,
            assets: result.assets.length,
            isExternal,
          });
          
          // Добавляем найденные ссылки в очередь (только если не достигнута максимальная глубина)
          if (currentDepth < depthLimit && result.links.length > 0) {
            // Передаём depth + 1 в userData для каждой новой ссылки
            const nextDepth = currentDepth + 1;
            
            // Фильтруем ссылки по domain policy
            const filteredLinks = this.filterLinksByDomainPolicy(
              result.links, 
              config
            );
            
            if (filteredLinks.length > 0) {
              // Разделяем на internal и external для разных depth
              const internalLinks = filteredLinks.filter(url => !this.isExternalUrl(url));
              const externalLinks = filteredLinks.filter(url => this.isExternalUrl(url));
              
              // Добавляем internal links
              if (internalLinks.length > 0) {
                await enqueueLinks({
                  urls: internalLinks,
                  strategy: 'all',
                  userData: { depth: nextDepth, isExternal: false },
                });
              }
              
              // Добавляем external links (если разрешено)
              if (externalLinks.length > 0 && config.externalDepth > 0) {
                await enqueueLinks({
                  urls: externalLinks,
                  strategy: 'all',
                  userData: { depth: nextDepth, isExternal: true },
                });
              }
            }
          }
        } catch (error) {
          const crawlError: CrawlError = {
            url: request.url,
            code: 'HANDLER_ERROR',
            message: error instanceof Error ? error.message : String(error),
            timestamp: new Date(),
          };
          
          errors.push(crawlError);
          this.logger.error('Page handler failed', error instanceof Error ? error : new Error(String(error)));
        }
      },
      
      // Обработчик failed requests
      failedRequestHandler: async ({ request, error }) => {
        const crawlError: CrawlError = {
          url: request.url,
          code: 'REQUEST_FAILED',
          message: error instanceof Error ? error.message : String(error),
          timestamp: new Date(),
        };
        
        errors.push(crawlError);
        this.logger.error('Request failed', error instanceof Error ? error : new Error(String(error)));
      },
    });

    // Запуск краулера с начальным URL и depth = 0
    try {
      await crawler.run([
        {
          url: baseUrl,
          userData: { depth: 0, isExternal: false },
        },
      ]);
    } catch (error) {
      this.logger.error('Crawler run failed', error instanceof Error ? error : new Error(String(error)));
    } finally {
      // Всегда останавливаем мониторинг
      perfMonitor.stop();
    }

    const duration = Date.now() - startTime;
    
    this.logger.info('Crawlee adapter completed', {
      pagesScraped,
      assetsDownloaded,
      errors: errors.length,
      duration: `${duration}ms`,
    });

    return {
      pagesScraped,
      assetsDownloaded,
      errors,
      duration,
    };
  }

  /**
   * Извлекает базовый домен и TLD из URL
   */
  private extractBaseDomainInfo(baseUrl: string): void {
    try {
      const urlObj = new URL(baseUrl);
      this.baseHostname = urlObj.hostname;
      
      // Извлекаем TLD (последняя часть домена)
      const parts = this.baseHostname.split('.');
      this.baseTld = parts.length >= 2 ? parts.slice(-2).join('.') : this.baseHostname;
    } catch {
      this.baseHostname = '';
      this.baseTld = '';
    }
  }

  /**
   * Извлекает depth из request.userData
   * 
   * HTTrack-style depth tracking:
   * - Depth 0: start URL (initial request)
   * - Depth 1: all links found on start URL
   * - Depth N: all links found on pages at depth N-1
   * 
   * Это отличается от path segment counting:
   * - /blog/2024/01/post → path segments = 4, но crawl depth может быть 1
   */
  private getRequestDepth(request: Request): number {
    const userData = request.userData as RequestUserData | undefined;
    return userData?.depth ?? 0;
  }

  /**
   * Проверяет, является ли запрос external
   */
  private isRequestExternal(request: Request): boolean {
    const userData = request.userData as RequestUserData | undefined;
    return userData?.isExternal ?? false;
  }

  /**
   * Фильтрует ссылки по domain policy
   * 
   * HTTrack-style:
   * - sameDomainOnly: только тот же домен
   * - includeSubdomains: сабдомены считаются тем же сайтом
   */
  private filterLinksByDomainPolicy(links: string[], config: CrawlerConfig): string[] {
    return links.filter(link => {
      // Если не sameDomainOnly - все ссылки проходят
      if (!config.sameDomainOnly) {
        return true;
      }
      
      try {
        const linkUrl = new URL(link);
        const linkHostname = linkUrl.hostname;
        
        // Точное совпадение домена
        if (linkHostname === this.baseHostname) {
          return true;
        }
        
        // Сабдомены (если разрешено)
        if (config.includeSubdomains) {
          // cdn.example.com -> .example.com
          if (linkHostname.endsWith(`.${this.baseHostname}`)) {
            return true;
          }
          // ИЛИ общий TLD
          const linkParts = linkHostname.split('.');
          const linkTld = linkParts.length >= 2 ? linkParts.slice(-2).join('.') : linkHostname;
          if (linkTld === this.baseTld) {
            return true;
          }
        }
        
        return false;
      } catch {
        return false;
      }
    });
  }

  /**
   * Проверяет, является ли URL external относительно базового
   */
  private isExternalUrl(url: string): boolean {
    try {
      const urlObj = new URL(url);
      
      // Точное совпадение - не external
      if (urlObj.hostname === this.baseHostname) {
        return false;
      }
      
      // Сабдомен - не external если базовый домен содержится
      if (urlObj.hostname.endsWith(`.${this.baseHostname}`)) {
        return false;
      }
      
      return true;
    } catch {
      return true;
    }
  }
}
