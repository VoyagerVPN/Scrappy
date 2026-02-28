/**
 * Стратегии краулинга
 *
 * Pattern: Strategy (GoF)
 *
 * Экспортирует интерфейсы, типы и реализации для стратегий краулинга.
 */

// Интерфейсы и типы
export type { ICrawlerStrategy } from './ICrawlerStrategy';
export type {
  StrategyResult,
  PageProcessResult,
  StrategyError,
  RequestContext,
  EnqueueLinksResult,
} from './types';

// Реализации
export { StaticCrawlerStrategy } from './StaticCrawlerStrategy';
export { SpaCrawlerStrategy } from './SpaCrawlerStrategy';

// Shared utilities
export {
  LinkExtractor,
  AssetExtractor,
  ContentDetector,
  type LinkExtractionResult,
  type AssetExtractionResult,
  type AssetCategories,
} from './shared';
