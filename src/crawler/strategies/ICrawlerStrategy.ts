/**
 * ICrawlerStrategy — интерфейс стратегии краулинга
 *
 * Pattern: Strategy (GoF)
 * Принцип: Interface Segregation (SOLID)
 *
 * Каждая стратегия инкапсулирует логику краулинга для определённого типа сайтов:
 * - StaticCrawlerStrategy: статические HTML сайты (CheerioCrawler)
 * - SpaCrawlerStrategy: SPA приложения (PlaywrightCrawler)
 * - WixCrawlerStrategy: Wix-специфичные сайты
 */

import type { CrawlerConfig } from '@core/types/config.types';
import type {
  StrategyResult,
  PageProcessResult,
} from './types';

/**
 * Интерфейс стратегии краулинга
 *
 * SOLID: Interface Segregation — минимальный набор методов
 */
export interface ICrawlerStrategy {
  /** Имя стратегии (для логирования и метрик) */
  readonly name: string;

  /**
   * Проверяет, может ли стратегия обработать данный URL
   *
   * @param url - URL для проверки
   * @param htmlHint - опциональный HTML контент для детекции
   * @returns true если стратегия подходит
   */
  canHandle(url: string, htmlHint?: string): Promise<boolean>;

  /**
   * Запускает краулинг сайта
   *
   * @param baseUrl - начальный URL
   * @param config - конфигурация краулера
   * @param onProgress - callback для отчёта о прогрессе
   * @returns результат краулинга
   */
  crawl(
    baseUrl: string,
    config: CrawlerConfig,
    onProgress?: (pages: number, assets: number) => void
  ): Promise<StrategyResult>;

  /**
   * Обрабатывает одну страницу (опционально)
   *
   * Используется для тестирования и отладки.
   *
   * @param url - URL страницы
   * @param config - конфигурация
   * @returns результат обработки
   */
  crawlSingle?(url: string, config: CrawlerConfig): Promise<PageProcessResult>;
}

// Реэкспорт типов для удобства
export type { StrategyResult, PageProcessResult, StrategyError } from './types';
