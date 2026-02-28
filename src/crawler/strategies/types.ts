/**
 * Типы для стратегий краулинга
 */

import type { CrawlError } from '@core/types/crawler.types';

/**
 * Результат работы стратегии
 */
export interface StrategyResult {
  /** Количество обработанных страниц */
  pagesScraped: number;
  /** Количество скачанных ассетов */
  assetsDownloaded: number;
  /** Ошибки */
  errors: StrategyError[];
  /** Время выполнения (ms) */
  duration: number;
  /** Какая стратегия использовалась */
  strategyName: string;
}

/**
 * Результат обработки одной страницы
 */
export interface PageProcessResult {
  /** URL страницы */
  url: string;
  /** HTML контент (опционально) */
  html?: string;
  /** Найденные ссылки */
  links: string[];
  /** Найденные ассеты */
  assets: string[];
  /** Глубина относительно стартового URL */
  depth: number;
  /** Является ли external доменом */
  isExternal: boolean;
  /** Время обработки (ms) */
  processingTime?: number;
}

/**
 * Ошибка стратегии
 */
export interface StrategyError extends CrawlError {
  /** Стратегия в которой произошла ошибка */
  strategy?: string;
}

/**
 * Контекст для обработки запроса
 */
export interface RequestContext {
  /** Текущая глубина */
  currentDepth: number;
  /** Является ли external */
  isExternal: boolean;
  /** Базовый URL */
  baseUrl: string;
  /** Конфигурация */
  config: import('@core/types/config.types').CrawlerConfig;
}

/**
 * Результат извлечения ссылок для enqueue
 */
export interface EnqueueLinksResult {
  internal: string[];
  external: string[];
}
