/**
 * SiteTypeDetector — детектор типа сайта
 *
 * Pattern: Strategy (GoF) — определение стратегии по типу сайта
 * Principle: Single Responsibility (SOLID) — только координация детекции
 *
 * Архитектура (behavioural-first):
 * 1. BehaviouralAnalyzer — универсальный анализ HTML (без whitelist)
 * 2. FailoverStrategy — fallback на Playwright при неполном контенте
 * 3. Platform patterns — OPTIONAL hints для оптимизации (MPA force для Wix)
 *
 * Определяет тип сайта для выбора оптимальной стратегии краулинга:
 * - static → CheerioCrawler (быстро, ~50MB)
 * - spa/* → PlaywrightCrawler (медленно, ~500MB)
 */

import type { ILogger } from '@core/interfaces/ILogger';
import type {
  SiteType,
  SiteCategory,
  SiteDetectionResult,
  SiteDetectionMetadata,
  SiteDetectorConfig,
  QuickDetectionResult,
  BehaviouralAnalysisResult,
} from './types';

import { ALL_PLATFORM_PATTERNS } from './patterns';
import { HtmlAnalyzer } from './utils/HtmlAnalyzer';
import { HttpDetector } from './utils/HttpDetector';
import { BehaviouralAnalyzer } from './utils/BehaviouralAnalyzer';

/**
 * Детектор типа сайта
 *
 * SOLID: Single Responsibility — только координация детекции
 *
 * Порядок детекции:
 * 1. Behavioural analysis (универсальный, без whitelist)
 * 2. Platform patterns (optional hints для оптимизации)
 * 3. URL patterns (быстрая детекция builders)
 */
export class SiteTypeDetector {
  private readonly config: Required<SiteDetectorConfig>;
  private readonly httpDetector: HttpDetector;
  private readonly behaviouralAnalyzer: BehaviouralAnalyzer;

  constructor(
    private readonly logger: ILogger,
    config?: SiteDetectorConfig,
  ) {
    this.config = {
      timeout: config?.timeout ?? 10000,
      maxHtmlSize: config?.maxHtmlSize ?? 1024 * 1024,
      minContentLength: config?.minContentLength ?? 100,
      useHeadersDetection: config?.useHeadersDetection ?? true,
      useHtmlDetection: config?.useHtmlDetection ?? true,
    };
    this.httpDetector = new HttpDetector(this.config);
    this.behaviouralAnalyzer = new BehaviouralAnalyzer({
      minContentLength: this.config.minContentLength,
    });
  }

  /**
   * Быстрая детекция по URL и headers (без полного HTML)
   */
  async detectQuick(url: string): Promise<QuickDetectionResult> {
    // 1. Проверка по URL паттернам (builders)
    const urlResult = this.detectFromUrlPattern(url);
    if (urlResult.confidence > 0.8) {
      return urlResult;
    }

    // 2. Быстрый HEAD запрос для headers
    if (this.config.useHeadersDetection) {
      const headersResult = await this.httpDetector.detectFromHeaders(
        url,
        [...ALL_PLATFORM_PATTERNS],
      );
      if (headersResult.confidence > 0.7) {
        return headersResult;
      }
    }

    // 3. По умолчанию — требуется полный анализ
    return {
      type: 'static',
      category: 'static',
      needsFullAnalysis: true,
      confidence: 0.5,
    };
  }

  /**
   * Полная детекция по URL
   */
  async detectFromUrl(url: string): Promise<SiteDetectionResult> {
    try {
      const quickResult = await this.detectQuick(url);

      if (!quickResult.needsFullAnalysis) {
        return this.buildResult(
          quickResult.type,
          quickResult.category,
          quickResult.confidence,
          'headers',
        );
      }

      const html = await this.httpDetector.fetchHtml(url);
      return this.detectFromHtml(html, url);
    } catch (error) {
      this.logger.warn('Detection failed, defaulting to spa-unknown', {
        url,
        error: error instanceof Error ? error.message : String(error),
      });

      return this.buildResult('spa-unknown', 'spa', 0.3, 'default');
    }
  }

  /**
   * Детекция по HTML контенту (behavioural-first)
   *
   * Порядок:
   * 1. Behavioural analysis — универсальная детекция rendering type
   * 2. Platform patterns — optional hints для известных платформ
   */
  detectFromHtml(html: string, url?: string): SiteDetectionResult {
    // === PHASE 1: Behavioural Analysis (универсальный) ===
    const behaviouralResult = this.behaviouralAnalyzer.analyse(html);

    this.logger.debug?.('Behavioural analysis result', {
      url: url?.substring(0, 100),
      renderingType: behaviouralResult.behaviour.renderingType,
      needsBrowser: behaviouralResult.behaviour.needsBrowser,
      webglScore: behaviouralResult.behaviour.webglScore,
      confidence: behaviouralResult.confidence,
    });

    // === PHASE 2: Platform Patterns (optional hints) ===
    // Проверяем только если нужна дополнительная информация
    const platformResult = this.detectPlatformFromPatterns(html);

    // === PHASE 3: Комбинируем результаты ===
    // ВАЖНО: behaviouralResult.recommendedStrategy имеет приоритет над platform detection
    // WebGL/Canvas сайты (webglScore > 0.3) всегда требуют браузер, даже если платформа детектирована как static
    const finalRecommendedStrategy = behaviouralResult.recommendedStrategy === 'spa' || behaviouralResult.behaviour.needsBrowser
      ? 'spa'
      : (platformResult.detected && platformResult.category !== 'static' ? 'spa' : 'static');

    if (platformResult.detected) {
      // Платформа детектирована — используем её hints, НО учитываем WebGL
      return this.buildResult(
        platformResult.type,
        finalRecommendedStrategy === 'spa' ? 'spa' : platformResult.category,
        Math.max(platformResult.confidence, behaviouralResult.behaviour.confidence),
        'html',
        {
          framework: platformResult.type,
          requiresBrowser: behaviouralResult.behaviour.needsBrowser,
          recommendedStrategy: finalRecommendedStrategy,
          indicators: [...behaviouralResult.behaviour.indicators, ...platformResult.indicators],
        },
      );
    }

    // === PHASE 4: Behavioural fallback ===
    // Платформа не детектирована — используем behavioural анализ
    return this.buildResult(
      behaviouralResult.behaviour.renderingType === 'csr' ? 'spa-unknown' : 'static',
      behaviouralResult.behaviour.renderingType === 'csr' ? 'spa' : 'static',
      behaviouralResult.behaviour.confidence,
      'html',
      {
        requiresBrowser: behaviouralResult.behaviour.needsBrowser,
        recommendedStrategy: behaviouralResult.recommendedStrategy,
        indicators: behaviouralResult.behaviour.indicators,
      },
    );
  }

  /**
   * Быстрый behavioural анализ (без platform patterns)
   */
  analyseBehaviour(html: string): BehaviouralAnalysisResult {
    return this.behaviouralAnalyzer.analyse(html);
  }

  /**
   * Проверяет, нужен ли браузер для рендеринга
   */
  needsBrowserQuick(html: string): boolean {
    return this.behaviouralAnalyzer.needsBrowserQuick(html);
  }

  /**
   * Детекция платформы по whitelist паттернам (optional)
   */
  private detectPlatformFromPatterns(html: string): {
    detected: boolean;
    type: SiteType;
    category: SiteCategory;
    confidence: number;
    indicators: string[];
  } {
    for (const platform of ALL_PLATFORM_PATTERNS) {
      const result = HtmlAnalyzer.checkPatterns(html, platform);

      if (result.detected) {
        return {
          detected: true,
          type: platform.name,
          category: platform.category,
          confidence: result.confidence,
          indicators: result.indicators,
        };
      }
    }

    return {
      detected: false,
      type: 'static',
      category: 'static',
      confidence: 0,
      indicators: [],
    };
  }

  /**
   * Детекция по URL паттернам (без HTTP запросов)
   */
  private detectFromUrlPattern(url: string): QuickDetectionResult {
    const urlLower = url.toLowerCase();

    // Builders (высокая уверенность по URL)
    if (urlLower.includes('wixsite.com') || urlLower.includes('.wix.')) {
      return { type: 'wix', category: 'builder', needsFullAnalysis: false, confidence: 0.9 };
    }
    if (urlLower.includes('tilda.ws') || urlLower.includes('.tilda.')) {
      return { type: 'tilda', category: 'builder', needsFullAnalysis: false, confidence: 0.9 };
    }
    if (urlLower.includes('webflow.io') || urlLower.includes('.webflow.')) {
      return { type: 'webflow', category: 'builder', needsFullAnalysis: false, confidence: 0.9 };
    }
    if (urlLower.includes('framer.app') || urlLower.includes('.framer.')) {
      return { type: 'framer', category: 'builder', needsFullAnalysis: false, confidence: 0.9 };
    }

    // CMS
    if (urlLower.includes('myshopify.com')) {
      return { type: 'shopify', category: 'static', needsFullAnalysis: false, confidence: 0.9 };
    }

    return { type: 'static', category: 'static', needsFullAnalysis: true, confidence: 0.3 };
  }

  /**
   * Строит результат детекции
   */
  private buildResult(
    type: SiteType,
    category: SiteCategory,
    confidence: number,
    source: 'headers' | 'html' | 'url' | 'default',
    metadata?: Partial<SiteDetectionMetadata>,
  ): SiteDetectionResult {
    return {
      type,
      category,
      confidence,
      source,
      metadata: {
        requiresBrowser: category !== 'static',
        recommendedStrategy: category === 'static' ? 'static' : 'spa',
        ...metadata,
      },
    };
  }
}
