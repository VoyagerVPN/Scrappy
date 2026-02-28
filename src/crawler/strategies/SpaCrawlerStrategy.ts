/**
 * SpaCrawlerStrategy — стратегия для SPA сайтов
 *
 * Pattern: Strategy (GoF)
 * Principle: Single Responsibility (SOLID)
 *
 * Использует PlaywrightCrawler для:
 * - Рендеринга JavaScript-heavy страниц
 * - Обработки Wix, Tilda, Next.js, Vue, Angular
 * - Network interception для capture ассетов
 *
 * SOLID: Liskov Substitution — взаимозаменяема с StaticCrawlerStrategy
 */

import { PlaywrightCrawler, Dataset, purgeDefaultStorages } from 'crawlee';
import type { Page, Request } from 'playwright';
import type { ICrawlerStrategy } from './ICrawlerStrategy';
import type { StrategyResult, PageProcessResult, StrategyError } from './types';
import type { CrawlerConfig } from '@core/types/config.types';
import type { ILogger } from '@core/interfaces/ILogger';
import type { IAssetManager } from '@core/interfaces/IAssetManager';
import type { AssetUrlRegistry } from '@assets/AssetUrlRegistry';
import type { IOutputWriter } from '@shared/interfaces/IOutputWriter';
import type { SiteType } from '@crawler/detection';
import { getRequestDepth, isRequestExternal, createNextDepthUserData } from '../types/crawlee';
import { LinkExtractor, AssetExtractor, ContentDetector } from './shared';
import { waitForPageReady } from '../handlers/SmartWait';
import { triggerLazyResources } from '../handlers/LazyResourceTrigger';
import { DomCleanup } from '../handlers/DomCleanup';
import { AnimationStateReset } from '../handlers/AnimationStateReset';
import { CssVariableInjector } from '../capture/CssVariableInjector';

/**
 * Интерфейс для CDP capture (опциональная зависимость)
 */
interface ICdpCapture {
  attach(page: Page): Promise<void>;
  getPendingUrls(): string[];
  flushAndClear(): string[];
  getCapturedCount(): number;
  saveCapturedResources(pathResolver: (url: string) => string): Promise<Map<string, string>>;
}

/**
 * Интерфейс для resource interceptor (опциональная зависимость)
 */
interface IResourceInterceptor {
  attach(page: Page): Promise<void>;
  flushPendingDownloads(): Promise<void>;
}

/**
 * Контекст для обработки страницы SPA
 */
interface SpaPageContext {
  page: Page;
  request: Request;
  depth: number;
  isExternal: boolean;
  config: CrawlerConfig;
  baseUrl: string;
}

/**
 * SpaCrawlerStrategy — стратегия для SPA сайтов
 */
export class SpaCrawlerStrategy implements ICrawlerStrategy {
  readonly name = 'spa';

  constructor(
    private readonly logger: ILogger,
    private readonly assetRegistry: AssetUrlRegistry,
    private readonly outputWriter: IOutputWriter,
    private readonly siteType?: SiteType,
    private readonly cdpCapture?: ICdpCapture,
    private readonly resourceInterceptor?: IResourceInterceptor,
    private readonly assetManager?: IAssetManager,
  ) {
    void this.assetRegistry;
  }

  async canHandle(_url: string, htmlHint?: string): Promise<boolean> {
    if (this.siteType) {
      return this.siteType !== 'static';
    }

    if (htmlHint) {
      return ContentDetector.isSpaHtml(htmlHint);
    }

    return true;
  }

  async crawl(
    baseUrl: string,
    config: CrawlerConfig,
    onProgress?: (pages: number, assets: number) => void,
  ): Promise<StrategyResult> {
    const startTime = Date.now();
    const errors: StrategyError[] = [];
    let pagesScraped = 0;
    let assetsDownloaded = 0;

    this.logger.info('SpaCrawlerStrategy: starting', {
      baseUrl,
      siteType: this.siteType,
      maxDepth: config.maxDepth,
      maxConcurrency: config.maxConcurrency,
    });

    try {
      await purgeDefaultStorages();
    } catch {
      // Игнорируем ошибки очистки
    }

    const crawler = this.createCrawler(
      baseUrl,
      config,
      errors,
      (pages, assets) => {
        pagesScraped += pages;
        assetsDownloaded += assets;
        onProgress?.(pages, assets);
      },
    );

    const startUrl = this.getStartUrl(baseUrl);

    try {
      await crawler.run([
        {
          url: startUrl,
          userData: { depth: 0, isExternal: false },
        },
      ]);
    } catch (error) {
      this.logger.error('SpaCrawlerStrategy: crawler failed', error instanceof Error ? error : new Error(String(error)));
    }

    const duration = Date.now() - startTime;

    this.logger.info('SpaCrawlerStrategy: completed', {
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
      strategyName: this.name,
    };
  }

  private createCrawler(
    baseUrl: string,
    config: CrawlerConfig,
    errors: StrategyError[],
    onProgress: (pages: number, assets: number) => void,
  ): PlaywrightCrawler {
    const self = this;

    return new PlaywrightCrawler({
      requestHandlerTimeoutSecs: config.requestHandlerTimeoutSecs ?? 300,
      navigationTimeoutSecs: config.navigationTimeoutSecs ?? 60,
      maxRequestRetries: config.maxRequestRetries ?? 2,

      minConcurrency: Math.min(3, config.maxConcurrency),
      maxConcurrency: config.maxConcurrency,
      maxRequestsPerMinute: config.maxRequestsPerMinute ?? 200,

      launchContext: {
        launchOptions: {
          args: ['--no-sandbox', '--disable-setuid-sandbox'],
        },
      },

      browserPoolOptions: {
        postPageCreateHooks: [
          (page) => {
            // Фикс для tsx/esbuild __name helper (ReferenceError в page.evaluate)
            // Инжектим polyfill который будет доступен во всех evaluate() вызовах
            void page.addInitScript(() => {
              // @ts-ignore
              window.__name = (fn) => fn;
            });
          },
        ],
      },

      preNavigationHooks: [
        async ({ page }) => {
          if (self.cdpCapture) {
            await self.cdpCapture.attach(page);
            self.logger.info('CDP capture attached before navigation');
          }

          if (self.resourceInterceptor) {
            await self.resourceInterceptor.attach(page);
            self.logger.info('ResourceInterceptor attached before navigation');
          }
        },
      ],

      requestHandler: async ({ page, request, enqueueLinks }) => {
        const currentDepth = getRequestDepth(request);
        const isExternal = isRequestExternal(request);

        // SPA client-side navigation не вызывает page.goto(), поэтому interceptors
        // могут быть не подключены для depth > 0 страниц. Проверяем и подключаем.
        if (currentDepth > 0) {
          if (self.cdpCapture) {
            await self.cdpCapture.attach(page);
            self.logger.info('CDP capture attached in requestHandler (SPA navigation)');
          }
          if (self.resourceInterceptor) {
            await self.resourceInterceptor.attach(page);
            self.logger.info('ResourceInterceptor attached in requestHandler (SPA navigation)');
          }
        }

        const context: SpaPageContext = {
          page,
          request: request as unknown as Request,
          depth: currentDepth,
          isExternal,
          config,
          baseUrl,
        };

        try {
          const result = await self.processPage(context);

          await Dataset.pushData({
            url: result.url,
            links: result.links,
            assets: result.assets,
            html: result.html,
          });

          onProgress(1, result.assets.length);

          const depthLimit = isExternal ? config.externalDepth : config.maxDepth;

          if (result.depth < depthLimit && result.links.length > 0) {
            const nextDepth = result.depth + 1;

            await enqueueLinks({
              selector: 'a[href]',
              transformRequestFunction: (req) => {
                return {
                  ...req,
                  userData: createNextDepthUserData(nextDepth),
                };
              },
            });
          }
        } catch (error) {
          const crawlError: StrategyError = {
            url: request.url,
            code: 'PAGE_PROCESS_ERROR',
            message: error instanceof Error ? error.message : String(error),
            timestamp: new Date(),
            strategy: self.name,
          };

          errors.push(crawlError);
          self.logger.error('SpaCrawlerStrategy: page processing failed', error instanceof Error ? error : new Error(String(error)));
        }
      },

      failedRequestHandler: async ({ request, error }) => {
        const crawlError: StrategyError = {
          url: request.url,
          code: 'REQUEST_FAILED',
          message: error instanceof Error ? error.message : String(error),
          timestamp: new Date(),
          strategy: self.name,
        };

        errors.push(crawlError);
        self.logger.error('SpaCrawlerStrategy: request failed', error instanceof Error ? error : new Error(String(error)));
      },
    });
  }

  private async processPage(context: SpaPageContext): Promise<PageProcessResult> {
    const { page, request, depth, isExternal, config } = context;
    // SAFETY: Crawlee Request имеет url как string, Playwright Request имеет url() как method
    const url: string = typeof (request as unknown as { url: string | (() => string) }).url === 'function'
      ? (request as unknown as { url: () => string }).url()
      : (request as unknown as { url: string }).url;

    this.logger.info('SpaCrawlerStrategy: processing page', { url, depth });

    // === PHASE 1: Smart Wait ===
    // Используем полноценный waitForPageReady вместо простого networkidle
    // Это включает: domcontentloaded → load → networkidle → SPA delay → MutationObserver → Fonts → WebGL
    await waitForPageReady(page, {
      loadTimeout: 15000,
      networkIdleTimeout: 5000,
      finalDelay: config.spaDelayMs ?? 2000,
      useMutationObserver: true,
      checkFonts: true,
      webGlTimeout: 30000,
    }, this.logger);

    // === PHASE 1.5: CSS Variables Injection ===
    // Вычисляем computed values для CSS custom properties и инъектируем в DOM
    // Это захватывает актуальные значения CSS переменных (var(--primary-color) и т.д.)
    try {
      const cssInjector = new CssVariableInjector(this.logger);
      const injectedCount = await cssInjector.injectAllComputedStyles(page);
      if (injectedCount > 0) {
        this.logger.info('SpaCrawlerStrategy: CSS variables injected', { elementsCount: injectedCount });
      }
    } catch (error) {
      // Graceful degradation — продолжаем даже если CSS injection упал
      this.logger.warn('SpaCrawlerStrategy: CSS variable injection failed, continuing', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    // === PHASE 2: Lazy Resource Trigger ===
    // Агрессивный scroll для IntersectionObserver lazy loading
    await triggerLazyResources(page, {
      minSteps: 10,
      maxSteps: 30,
      networkTimeoutMs: 2000,
      finalNetworkTimeoutMs: 5000,
      rescanDelayMs: 500,
    }, this.logger);

    // Flush pending downloads после scroll
    if (this.resourceInterceptor && 'flushPendingDownloads' in this.resourceInterceptor) {
      await (this.resourceInterceptor as { flushPendingDownloads: () => Promise<void> }).flushPendingDownloads();
    }

    // === PHASE 3: Извлечение pending URLs из CDP capture ===
    // CDP capture перехватывает fetch/XHR запросы которые не видны в DOM
    let cdpUrls: string[] = [];
    if (this.cdpCapture && 'getPendingUrls' in this.cdpCapture) {
      const cdpCapture = this.cdpCapture as unknown as ICdpCapture;
      cdpUrls = cdpCapture.getPendingUrls();
      
      if (cdpUrls.length > 0) {
        this.logger.info('SpaCrawlerStrategy: CDP captured URLs', { 
          count: cdpUrls.length,
          sample: cdpUrls.slice(0, 5),
        });
      }
    }

    // === PHASE 3.5: DOM Cleanup ===
    // Удаляем slot-machine дубликаты и сбрасываем анимации ПЕРЕД захватом HTML
    // Это критично для GSAP SplitText анимаций (lusion.co и подобные)
    const cleanupResult = await DomCleanup.execute(page);
    this.logger.info('SpaCrawlerStrategy: DOM cleanup completed', {
      hiddenDuplicatesRemoved: cleanupResult.hiddenDuplicatesRemoved,
      slotMachineContainersFound: cleanupResult.slotMachineContainersFound ?? 0,
      slotMachinesCleaned: cleanupResult.slotMachinesCleaned ?? 0,
    });

    const htmlRaw = await page.content();

    // Постобработка HTML (сброс inline transforms)
    const resetter = new AnimationStateReset();
    const resetResult = resetter.reset(htmlRaw);

    if (resetResult.changes.length > 0) {
      this.logger.info('SpaCrawlerStrategy: AnimationStateReset applied', {
        changes: resetResult.changes.slice(0, 3),
      });
    }

    const html = resetResult.html;

    // Используем shared extractors
    const links = await LinkExtractor.extractFromPage(page, url);
    const assetsResult = await AssetExtractor.extractFromPage(page, url);

    // === PHASE 4: Объединение ассетов из DOM и CDP ===
    // CDP URLs содержат WebGL textures, 3D models, XHR/fetch ресурсы
    const domAssetUrls = assetsResult.all.map(a => a.absoluteUrl);
    const allAssetUrls = [...new Set([...domAssetUrls, ...cdpUrls])];
    
    if (cdpUrls.length > 0) {
      this.logger.info('SpaCrawlerStrategy: merged assets', {
        domAssets: domAssetUrls.length,
        cdpAssets: cdpUrls.length,
        total: allAssetUrls.length,
      });
    }
    
    // === PHASE 4.5: Сохранение CDP bodies на диск ===
    // Это позволяет избежать повторного скачивания ресурсов уже захваченных CDP
    if (this.cdpCapture && 'saveCapturedResources' in this.cdpCapture && this.assetManager) {
      const savedResources = await (this.cdpCapture as ICdpCapture).saveCapturedResources(
        (url: string) => this.assetManager!.resolveLocalPath(url),
      );
      
      if (savedResources.size > 0) {
        this.logger.info('SpaCrawlerStrategy: CDP bodies saved to disk', {
          count: savedResources.size,
          sample: Array.from(savedResources.entries()).slice(0, 3),
        });
        
        // Регистрируем сохранённые пути в AssetUrlRegistry
        for (const [url, localPath] of savedResources) {
          // Pre-register с localPath, затем mark как downloaded
          this.assetRegistry.preRegister({
            absoluteUrl: url,
            originalValue: url,
            localPath,
          });
          this.assetRegistry.markDownloaded(url, 0); // Size unknown
        }
      }
    }

    // === PHASE 4.6: Pre-register DOM assets с originalValue ===
    // Для корректного HTML rewriting (относительные пути в HTML)
    if (this.assetManager && assetsResult.all.length > 0) {
      for (const asset of assetsResult.all) {
        const localPath = this.assetManager.resolveLocalPath(asset.absoluteUrl);
        this.assetRegistry.preRegister({
          absoluteUrl: asset.absoluteUrl,
          originalValue: asset.originalValue,
          localPath,
        });
      }
    }

    // Скачиваем все ассеты (DOM + CDP)
    if (this.assetManager && allAssetUrls.length > 0) {
      this.logger.info('SpaCrawlerStrategy: downloading assets', { count: allAssetUrls.length });
      try {
        await this.assetManager.downloadBatch(allAssetUrls, { concurrency: 5 });
      } catch (error) {
        this.logger.error('SpaCrawlerStrategy: batch download failed', error instanceof Error ? error : new Error(String(error)));
      }
    }

    // === PHASE 5: Очистка pending URLs после скачивания ===
    // Освобождаем память в CDP capture
    if (this.cdpCapture && 'flushAndClear' in this.cdpCapture) {
      const clearedCount = (this.cdpCapture as unknown as ICdpCapture).flushAndClear().length;
      if (clearedCount > 0) {
        this.logger.info('SpaCrawlerStrategy: CDP URLs cleared', { count: clearedCount });
      }
    }

    await this.outputWriter.savePage({
      url,
      html,
      depth,
      isExternal,
    });

    return {
      url,
      html,
      links,
      assets: domAssetUrls,
      depth,
      isExternal,
    };
  }

  private getStartUrl(baseUrl: string): string {
    if (this.siteType === 'wix' || baseUrl.includes('.wix.') || baseUrl.includes('wixsite.com')) {
      const url = new URL(baseUrl);
      url.searchParams.set('isMpa', '1');
      return url.href;
    }

    return baseUrl;
  }
}
