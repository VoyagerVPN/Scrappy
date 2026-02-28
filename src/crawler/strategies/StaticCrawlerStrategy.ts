/**
 * StaticCrawlerStrategy — стратегия для статических сайтов
 *
 * Паттерн: Strategy (GoF)
 * Принцип: Single Responsibility (SOLID)
 *
 * Использует CheerioCrawler для быстрого парсинга статических HTML:
 * - Скорость: 500+ pages/min (vs 2-5 для Playwright)
 * - Память: ~50MB (vs ~500MB для Playwright)
 * - Интеграция с ImpitHttpClient для TLS fingerprinting
 */

import { CheerioCrawler, Dataset, purgeDefaultStorages } from 'crawlee';
import type * as Cheerio from 'cheerio';
import type { Request, Dictionary, Source } from 'crawlee';
import type { ICrawlerStrategy } from './ICrawlerStrategy';
import type { StrategyResult, PageProcessResult, StrategyError } from './types';
import type { CrawlerConfig } from '@core/types/config.types';
import type { ILogger } from '@core/interfaces/ILogger';
import type { IAssetManager } from '@core/interfaces/IAssetManager';
import type { AssetUrlRegistry } from '@assets/AssetUrlRegistry';
import type { IOutputWriter } from '@shared/interfaces/IOutputWriter';
import type { SiteType } from '@crawler/detection';
import { LinkExtractor, AssetExtractor, ContentDetector } from './shared';
import { createNextDepthUserData } from '../types/crawlee';

/**
 * Контекст для обработки страницы
 */
interface PageContext {
  $: Cheerio.CheerioAPI;
  url: string;
  html: string;
  depth: number;
  isExternal: boolean;
  config: CrawlerConfig;
  baseUrl: string;
}

/**
 * StaticCrawlerStrategy — стратегия для статических сайтов
 */
export class StaticCrawlerStrategy implements ICrawlerStrategy {
  readonly name = 'static';

  constructor(
    private readonly logger: ILogger,
    private readonly assetRegistry: AssetUrlRegistry,
    private readonly outputWriter: IOutputWriter,
    private readonly siteType?: SiteType,
    private readonly assetManager?: IAssetManager,
  ) {
    // assetRegistry используется для HTML rewriting
  }

  async canHandle(_url: string, htmlHint?: string): Promise<boolean> {
    if (this.siteType) {
      return this.siteType === 'static';
    }

    if (htmlHint) {
      return ContentDetector.isStaticHtml(htmlHint);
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

    this.logger.info('StaticCrawlerStrategy: starting', {
      baseUrl,
      maxDepth: config.maxDepth,
      maxConcurrency: config.maxConcurrency,
    });

    try {
      await purgeDefaultStorages();
    } catch {
      // Игнорируем ошибки очистки
    }

    const crawler = await this.createCrawler(
      baseUrl,
      config,
      errors,
      (pages, assets) => {
        pagesScraped += pages;
        assetsDownloaded += assets;
        onProgress?.(pages, assets);
      },
    );

    try {
      await crawler.run([
        {
          url: baseUrl,
          userData: { depth: 0, isExternal: false },
        },
      ]);
    } catch (error) {
      this.logger.error('StaticCrawlerStrategy: crawler failed', error instanceof Error ? error : new Error(String(error)));
    }

    const duration = Date.now() - startTime;

    this.logger.info('StaticCrawlerStrategy: completed', {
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

  private async createCrawler(
    baseUrl: string,
    config: CrawlerConfig,
    errors: StrategyError[],
    onProgress: (pages: number, assets: number) => void,
  ): Promise<CheerioCrawler> {
    const self = this;

    let httpClient: unknown;
    try {
      const { ImpitHttpClient } = await import('@crawlee/impit-client');
      httpClient = new ImpitHttpClient({
        browser: 'chrome',
        http3: true,
      });

      this.logger.info('StaticCrawlerStrategy: using ImpitHttpClient with TLS fingerprinting');
    } catch (error) {
      this.logger.warn('StaticCrawlerStrategy: ImpitHttpClient not available, using default', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const crawlerOptions: Record<string, unknown> = {
      requestHandlerTimeoutSecs: config.requestHandlerTimeoutSecs ?? 60,
      navigationTimeoutSecs: config.navigationTimeoutSecs ?? 30,
      maxRequestRetries: config.maxRequestRetries ?? 3,

      minConcurrency: Math.min(5, config.maxConcurrency),
      maxConcurrency: config.maxConcurrency,
      maxRequestsPerMinute: config.maxRequestsPerMinute ?? 500,

      async requestHandler({ $, request, body, enqueueLinks }: {
        $: Cheerio.CheerioAPI;
        request: Request;
        body: Buffer;
        enqueueLinks: (options?: { selector?: string; transformRequestFunction?: (req: Source) => Dictionary }) => Promise<void>;
      }) {
        const currentDepth = (request.userData as { depth?: number })?.depth ?? 0;
        const isExternal = (request.userData as { isExternal?: boolean })?.isExternal ?? false;

        const context: PageContext = {
          $,
          url: request.url,
          html: body.toString(),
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
          self.logger.error('StaticCrawlerStrategy: page processing failed', error instanceof Error ? error : new Error(String(error)));
        }
      },

      failedRequestHandler: async ({ request, error }: { request: Request; error: Error }) => {
        const crawlError: StrategyError = {
          url: request.url,
          code: 'REQUEST_FAILED',
          message: error instanceof Error ? error.message : String(error),
          timestamp: new Date(),
          strategy: self.name,
        };

        errors.push(crawlError);
        self.logger.error('StaticCrawlerStrategy: request failed', error instanceof Error ? error : new Error(String(error)));
      },
    };

    if (httpClient) {
      crawlerOptions.httpClient = httpClient;
    }

    return new CheerioCrawler(crawlerOptions as ConstructorParameters<typeof CheerioCrawler>[0]);
  }

  private async processPage(context: PageContext): Promise<PageProcessResult> {
    const { $, url, html, depth, isExternal } = context;

    // Проверка на "псевдо-статику"
    const textContent = $('body').text().trim();
    if (textContent.length < 100) {
      this.logger.warn('StaticCrawlerStrategy: suspicious empty content, may require JS', { url });
    }

    // Используем shared extractors
    const links = LinkExtractor.extractFromCheerio($, url);
    const assetsResult = AssetExtractor.extractFromCheerio($, url);

    // === PHASE 1: PRE-REGISTRATION ===
    // Регистрируем все ассеты с originalValue для корректного HTML rewriting
    // Это позволяет rewriteHtml() найти и заменить относительные пути
    if (this.assetManager && assetsResult.all.length > 0) {
      for (const asset of assetsResult.all) {
        // Резолвим localPath синхронно БЕЗ скачивания
        const localPath = this.assetManager.resolveLocalPath(asset.absoluteUrl);
        
        // Pre-register с originalValue для HTML rewriting
        this.assetRegistry.preRegister({
          absoluteUrl: asset.absoluteUrl,
          originalValue: asset.originalValue,
          localPath,
        });
      }
    }

    // === PHASE 2: DOWNLOAD ===
    // Скачиваем ассеты параллельно
    if (this.assetManager && assetsResult.all.length > 0) {
      this.logger.info('StaticCrawlerStrategy: downloading assets', { 
        url, 
        count: assetsResult.all.length 
      });
      try {
        const absoluteUrls = assetsResult.all.map(a => a.absoluteUrl);
        await this.assetManager.downloadBatch(absoluteUrls, { concurrency: 5 });
      } catch (error) {
        this.logger.error('StaticCrawlerStrategy: batch download failed', error instanceof Error ? error : new Error(String(error)));
      }
    }

    // === PHASE 3: HTML REWRITING ===
    // Переписываем URL на локальные пути (теперь originalValue известны)
    let processedHtml = html;
    if (this.assetRegistry) {
      processedHtml = this.assetRegistry.rewriteHtml(html, url);
    }

    await this.outputWriter.savePage({
      url,
      html: processedHtml,
      depth,
      isExternal,
    });

    // Возвращаем absoluteUrls для совместимости с существующим кодом
    const assetUrls = assetsResult.all.map(a => a.absoluteUrl);

    return {
      url,
      html: processedHtml,
      links,
      assets: assetUrls,
      depth,
      isExternal,
    };
  }
}
