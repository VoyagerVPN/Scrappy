/**
 * HybridCrawler — гибридный краулер с авто-детекцией типа сайта
 *
 * Pattern: Facade + Strategy (GoF)
 * Principle: Open/Closed (SOLID) — добавление новых стратегий без изменения
 *
 * Автоматически выбирает оптимальную стратегию:
 * - StaticCrawlerStrategy: для статических сайтов (CheerioCrawler, 8-12x быстрее)
 * - SpaCrawlerStrategy: для SPA (PlaywrightCrawler, JavaScript рендеринг)
 *
 * Fallback: при ошибке StaticCrawlerStrategy → SpaCrawlerStrategy
 */

import type { ICrawler } from '@core/interfaces/ICrawler';
import type { CrawlResult } from '@core/types/crawler.types';
import type { CrawlerConfig } from '@core/types/config.types';
import type { ILogger } from '@core/interfaces/ILogger';
import type { IAssetManager } from '@core/interfaces/IAssetManager';
import type { AssetUrlRegistry } from '@assets/AssetUrlRegistry';
import type { IOutputWriter } from '@shared/interfaces/IOutputWriter';
import { SiteTypeDetector, type SiteDetectionResult, type SiteType } from './detection';
import { StaticCrawlerStrategy, SpaCrawlerStrategy, type ICrawlerStrategy, type StrategyResult } from './strategies';

/**
 * Интерфейс для CDP Network Capture (опциональная зависимость)
 */
interface ICdpNetworkCapture {
  attach(page: import('playwright').Page): Promise<void>;
  detach(): Promise<void>;
  getPendingUrls(): string[];
  flushAndClear(): string[];
  reset(): void;
  getCapturedCount(): number;
  saveCapturedResources(pathResolver: (url: string) => string): Promise<Map<string, string>>;
}

/**
 * Интерфейс для Resource Interceptor (опциональная зависимость)
 */
interface IResourceInterceptor {
  attach(page: import('playwright').Page): Promise<void>;
  flushPendingDownloads(): Promise<void>;
}

/**
 * Конфигурация HybridCrawler
 */
export interface HybridCrawlerConfig {
  /** Предпочтительная стратегия ('auto' | 'static' | 'spa') */
  preferredStrategy?: 'auto' | 'static' | 'spa';

  /** Минимальная уверенность для автоматического выбора */
  minConfidence?: number;

  /** Включить fallback на SPA при пустом контенте */
  enableFallback?: boolean;

  /** Минимальная длина контента для статического сайта */
  minContentLength?: number;
}

/**
 * Результат детекции с выбранной стратегией
 */
export interface DetectionWithStrategy {
  detection: SiteDetectionResult;
  strategy: ICrawlerStrategy;
  strategyName: string;
}

/**
 * HybridCrawler — фасад для стратегий краулинга
 *
 * SOLID:
 * - Single Responsibility: координация стратегий
 * - Open/Closed: новые стратегии через registerStrategy
 * - Dependency Inversion: зависит от ICrawlerStrategy, не от реализаций
 */
export class HybridCrawler implements ICrawler {
  private readonly detector: SiteTypeDetector;
  private readonly strategies: Map<string, ICrawlerStrategy>;
  private readonly config: Required<HybridCrawlerConfig>;

  constructor(
    private readonly logger: ILogger,
    private readonly assetRegistry: AssetUrlRegistry,
    private readonly outputWriter: IOutputWriter,
    private readonly assetManager?: IAssetManager,
    private readonly cdpCapture?: ICdpNetworkCapture,
    private readonly resourceInterceptor?: IResourceInterceptor,
    config?: HybridCrawlerConfig,
  ) {
    this.config = {
      preferredStrategy: config?.preferredStrategy ?? 'auto',
      minConfidence: config?.minConfidence ?? 0.6,
      enableFallback: config?.enableFallback ?? true,
      minContentLength: config?.minContentLength ?? 100,
    };

    this.detector = new SiteTypeDetector(logger);
    this.strategies = new Map();

    // Регистрируем стандартные стратегии
    this.registerStrategy(new StaticCrawlerStrategy(
      logger, 
      assetRegistry, 
      outputWriter,
      undefined,  // siteType
      assetManager,
    ));
    this.registerStrategy(new SpaCrawlerStrategy(
      logger,
      assetRegistry,
      outputWriter,
      undefined,
      cdpCapture,
      resourceInterceptor,
      assetManager,
    ));
  }

  /**
   * Регистрирует новую стратегию
   *
   * SOLID: Open/Closed — расширение без модификации
   */
  registerStrategy(strategy: ICrawlerStrategy): void {
    this.strategies.set(strategy.name, strategy);
    this.logger.info('HybridCrawler: strategy registered', { strategy: strategy.name });
  }

  /**
   * Запускает краулинг с автоматическим выбором стратегии
   */
  async crawl(baseUrl: string, config: CrawlerConfig): Promise<CrawlResult> {
    const startTime = Date.now();

    this.logger.info('HybridCrawler: starting', {
      baseUrl,
      preferredStrategy: this.config.preferredStrategy,
    });

    try {
      // 1. Детектируем тип сайта
      const detection = await this.detector.detectFromUrl(baseUrl);

      this.logger.info('HybridCrawler: site detected', {
        type: detection.type,
        confidence: detection.confidence,
        source: detection.source,
      });

      // 2. Выбираем стратегию
      const { strategy, strategyName } = this.selectStrategy(detection);

      this.logger.info('HybridCrawler: strategy selected', {
        strategy: strategyName,
        detectionType: detection.type,
      });

      // 3. Запускаем краулинг
      const strategyResult = await strategy.crawl(baseUrl, config, (pages, assets) => {
        if (this.logger.debug) {
          this.logger.debug('HybridCrawler: progress', { pages, assets });
        }
      });

      // 4. Проверяем необходимость fallback
      if (this.needsFallback(strategyResult, detection)) {
        this.logger.warn('HybridCrawler: fallback triggered', {
          originalStrategy: strategyName,
          reason: 'low content or high error rate',
        });

        return this.executeFallback(baseUrl, config, detection);
      }

      const duration = Date.now() - startTime;

      this.logger.info('HybridCrawler: completed', {
        strategy: strategyName,
        pages: strategyResult.pagesScraped,
        assets: strategyResult.assetsDownloaded,
        duration: `${duration}ms`,
      });

      return {
        pagesScraped: strategyResult.pagesScraped,
        assetsDownloaded: strategyResult.assetsDownloaded,
        errors: strategyResult.errors,
        duration,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.error('HybridCrawler: crawl failed', error instanceof Error ? error : new Error(String(error)));

      // Критическая ошибка — fallback на SPA (безопасный вариант)
      if (this.config.enableFallback) {
        this.logger.info('HybridCrawler: critical error fallback to SPA');
        return this.executeSpaCrawl(baseUrl, config);
      }

      throw new Error(`HybridCrawler failed: ${errorMessage}`);
    }
  }

  /**
   * Выбирает стратегию на основе детекции и конфигурации
   */
  private selectStrategy(detection: SiteDetectionResult): { strategy: ICrawlerStrategy; strategyName: string } {
    // Приоритет 1: WebGL/Canvas сайты всегда используют SPA
    // (metadata.recommendedStrategy установлен SiteTypeDetector'ом)
    if (detection.metadata?.recommendedStrategy === 'spa' || detection.metadata?.requiresBrowser) {
      const spaStrategy = this.strategies.get('spa');
      if (spaStrategy) {
        this.logger.info('HybridCrawler: using SPA strategy (WebGL/Canvas detected)', {
          type: detection.type,
          requiresBrowser: detection.metadata?.requiresBrowser,
        });
        return { strategy: spaStrategy, strategyName: 'spa' };
      }
    }

    // Если preferredStrategy задана явно
    if (this.config.preferredStrategy !== 'auto') {
      const strategy = this.strategies.get(this.config.preferredStrategy);
      if (strategy) {
        return { strategy, strategyName: this.config.preferredStrategy };
      }
    }

    // Автоматический выбор на основе детекции
    const strategyName = this.mapSiteTypeToStrategy(detection.type);
    const strategy = this.strategies.get(strategyName);

    if (!strategy) {
      this.logger.warn('HybridCrawler: strategy not found, falling back to spa', { strategyName });
      const spaStrategy = this.strategies.get('spa');
      if (!spaStrategy) {
        throw new Error('No SPA strategy registered');
      }
      return { strategy: spaStrategy, strategyName: 'spa' };
    }

    // Проверка уверенности детекции
    if (detection.confidence < this.config.minConfidence) {
      this.logger.warn('HybridCrawler: low confidence, using safe fallback', {
        confidence: detection.confidence,
        minConfidence: this.config.minConfidence,
      });

      const spaStrategy = this.strategies.get('spa');
      if (spaStrategy) {
        return { strategy: spaStrategy, strategyName: 'spa' };
      }
    }

    return { strategy, strategyName };
  }

  /**
   * Маппит тип сайта в имя стратегии
   */
  private mapSiteTypeToStrategy(type: SiteType): string {
    switch (type) {
      case 'static':
        return 'static';

      case 'spa-unknown':
      case 'wix':
      case 'tilda':
      case 'webflow':
      case 'framer':
      case 'squarespace':
      case 'next':
      case 'nuxt':
      case 'remix':
      case 'react':
      case 'vue':
      case 'angular':
      case 'svelte':
      case 'astro':
        return 'spa';

      default:
        // CMS и docs тоже могут быть static
        return 'static';
    }
  }

  /**
   * Проверяет, нужен ли fallback
   *
   * Industry standard patterns:
   * - Страницы есть, ассетов 0 = WebGL/Canvas сайт (контент рендерится в браузере)
   * - Страниц 0 при высокой confidence = неверная детекция
   * - Высокий процент ошибок = проблема со стратегией
   */
  private needsFallback(result: StrategyResult, detection: SiteDetectionResult): boolean {
    if (!this.config.enableFallback) {
      return false;
    }

    // Если использовали static стратегию
    if (result.strategyName === 'static') {
      // Industry standard: страницы есть, но ассетов 0 = WebGL/Canvas контент
      // (например lusion.co — Astro SSG + Three.js, контент рендерится в canvas)
      if (result.pagesScraped > 0 && result.assetsDownloaded === 0) {
        this.logger.info('HybridCrawler: fallback triggered — pages exist but no assets (possible WebGL)', {
          pagesScraped: result.pagesScraped,
          assetsDownloaded: result.assetsDownloaded,
        });
        return true;
      }

      // Мало страниц при высокой confidence детекции
      if (result.pagesScraped === 0 && detection.confidence > 0.7) {
        return true;
      }

      // Высокий процент ошибок
      if (result.errors.length > 0 && result.pagesScraped === 0) {
        return true;
      }
    }

    return false;
  }

  /**
   * Выполняет fallback на SPA стратегию
   */
  private async executeFallback(
    baseUrl: string,
    config: CrawlerConfig,
    originalDetection: SiteDetectionResult,
  ): Promise<CrawlResult> {
    this.logger.info('HybridCrawler: executing fallback to SPA strategy');

    const spaStrategy = this.strategies.get('spa');
    if (!spaStrategy) {
      throw new Error('SPA strategy not available for fallback');
    }

    // Создаём SPA стратегию с информацией об исходном типе
    const fallbackStrategy = new SpaCrawlerStrategy(
      this.logger,
      this.assetRegistry,
      this.outputWriter,
      originalDetection.type,
      this.cdpCapture,
      this.resourceInterceptor,
      this.assetManager,
    );

    const startTime = Date.now();
    const result = await fallbackStrategy.crawl(baseUrl, config);
    const duration = Date.now() - startTime;

    this.logger.info('HybridCrawler: fallback completed', {
      pages: result.pagesScraped,
      assets: result.assetsDownloaded,
      duration: `${duration}ms`,
    });

    return {
      pagesScraped: result.pagesScraped,
      assetsDownloaded: result.assetsDownloaded,
      errors: result.errors,
      duration,
    };
  }

  /**
   * Выполняет краулинг через SPA стратегию
   */
  private async executeSpaCrawl(baseUrl: string, config: CrawlerConfig): Promise<CrawlResult> {
    const spaStrategy = this.strategies.get('spa');
    if (!spaStrategy) {
      throw new Error('SPA strategy not available');
    }

    const startTime = Date.now();
    const result = await spaStrategy.crawl(baseUrl, config);
    const duration = Date.now() - startTime;

    return {
      pagesScraped: result.pagesScraped,
      assetsDownloaded: result.assetsDownloaded,
      errors: result.errors,
      duration,
    };
  }

  /**
   * Быстрая детекция типа сайта (для внешнего использования)
   */
  async detectSiteType(url: string): Promise<SiteDetectionResult> {
    return this.detector.detectFromUrl(url);
  }

  /**
   * Возвращает зарегистрированные стратегии
   */
  getRegisteredStrategies(): string[] {
    return Array.from(this.strategies.keys());
  }
}
