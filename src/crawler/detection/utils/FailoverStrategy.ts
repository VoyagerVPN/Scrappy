/**
 * FailoverStrategy — стратегия с fallback на Playwright
 *
 * SOLID: Single Responsibility — только логика fallback
 *
 * Принцип:
 * 1. Пытаем static crawl
 * 2. Если результат неполный → fallback на Playwright
 * 3. Behavioural analysis определяет нужна ли fallback
 */

import type { ILogger } from '@core/interfaces/ILogger';
import type { SiteBehaviour, BehaviouralAnalysisResult } from '../types';
import { BehaviouralAnalyzer } from './BehaviouralAnalyzer';

/**
 * Результат static crawl
 */
export interface StaticCrawlResult {
  /** URL страницы */
  url: string;
  /** HTML контент */
  html: string;
  /** Успешен ли crawl */
  success: boolean;
  /** Количество извлечённых элементов */
  elementCount: number;
  /** Ошибка если есть */
  error?: Error;
}

/**
 * Результат failover crawl
 */
export interface FailoverCrawlResult {
  /** URL страницы */
  url: string;
  /** HTML контент после Playwright */
  html: string;
  /** Использовался ли Playwright */
  usedPlaywright: boolean;
  /** behavioural анализ */
  behaviour: SiteBehaviour;
  /** Время выполнения (ms) */
  duration: number;
}

/**
 * Конфигурация failover стратегии
 */
export interface FailoverStrategyConfig {
  /** Порог elementCount для определения неполного контента */
  minElementCount?: number;
  /** Включить автоматический fallback */
  enableAutoFallback?: boolean;
  /** Таймаут для Playwright (ms) */
  playwrightTimeout?: number;
}

/**
 * FailoverStrategy — определяет нужен ли fallback
 *
 * Принцип Crawlee AdaptivePlaywrightCrawler:
 * - Сначала пробуем static
 * - Если неполный контент → Playwright
 */
export class FailoverStrategy {
  private readonly config: Required<FailoverStrategyConfig>;
  private readonly analyzer: BehaviouralAnalyzer;

  constructor(
    private readonly logger: ILogger,
    config?: FailoverStrategyConfig,
  ) {
    this.config = {
      minElementCount: config?.minElementCount ?? 5,
      enableAutoFallback: config?.enableAutoFallback ?? true,
      playwrightTimeout: config?.playwrightTimeout ?? 30000,
    };
    this.analyzer = new BehaviouralAnalyzer();
  }

  /**
   * Анализирует HTML и определяет нужен ли fallback
   */
  analyse(html: string, url: string): BehaviouralAnalysisResult {
    const result = this.analyzer.analyse(html);

    this.logger.debug?.('FailoverStrategy analysis', {
      url: url.substring(0, 100),
      renderingType: result.behaviour.renderingType,
      needsBrowser: result.behaviour.needsBrowser,
      requiresFallback: result.requiresFallback,
    });

    return result;
  }

  /**
   * Проверяет нужен ли fallback на основе static crawl результата
   */
  needsFallback(staticResult: StaticCrawlResult, behaviour: SiteBehaviour): boolean {
    // Явный признак CSR — нужен браузер
    if (behaviour.needsBrowser) {
      this.logger.info('Fallback required: CSR detected', {
        url: staticResult.url.substring(0, 100),
        renderingType: behaviour.renderingType,
      });
      return true;
    }

    // Слишком мало элементов — возможно неполный контент
    if (staticResult.elementCount < this.config.minElementCount) {
      this.logger.info('Fallback required: low element count', {
        url: staticResult.url.substring(0, 100),
        elementCount: staticResult.elementCount,
        minElementCount: this.config.minElementCount,
      });
      return true;
    }

    // Ошибка при static crawl
    if (!staticResult.success || staticResult.error) {
      this.logger.warn('Fallback required: static crawl failed', {
        url: staticResult.url.substring(0, 100),
        error: staticResult.error?.message,
      });
      return true;
    }

    return false;
  }

  /**
   * Определяет стратегию краулинга на основе behavioural анализа
   */
  determineStrategy(behaviour: SiteBehaviour): 'static' | 'spa' {
    // CSR всегда требует Playwright
    if (behaviour.renderingType === 'csr') {
      return 'spa';
    }

    // Hybrid — может потребоваться Playwright для islands
    if (behaviour.renderingType === 'hybrid' && behaviour.scriptCount > 2) {
      return 'spa';
    }

    // SSR/SSG — обычно можно использовать static
    return 'static';
  }
}
