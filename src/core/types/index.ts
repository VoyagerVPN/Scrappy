/**
 * Реэкспорт всех типов
 *
 * Общие типы мигрированы в @shared/types.
 * Специфичные для core типы остаются здесь.
 */

// === Общие типы из shared ===
export type {
  AppConfig,
  CrawlerConfig,
  SecurityConfig,
  OutputConfig,
  CliOptions,
  WindowConfig,
  ConcurrencyConfig,
  PerformanceConfig,
  DepthMode,
} from '@shared';

export {
  DEFAULT_CRAWLER_CONFIG,
  DEFAULT_WINDOW_CONFIG,
  DEFAULT_CONCURRENCY_CONFIG,
  DEFAULT_PERFORMANCE_CONFIG,
} from '@shared';

export type {
  CrawlResult,
  PageContext,
  PageResult,
  CrawlError,
  NavigationMapping,
  ScrapedPageInfo,
} from '@shared';

export { PaginationType } from '@shared';

export type {
  AssetCategory,
  AssetEntry,
  AssetDownloadResult,
} from '@shared';

// === Специфичные типы для core ===
export type {
  PathMapping,
  RewriteRule,
  HtmlRewriteContext,
  AssetPathOptions,
} from './output.types';

// Handler types (SOLID: centralized config)
export type {
  PageReadyConfig,
  AnimationConfig,
  PaginationConfig,
  CdpCaptureConfig,
  LazyLoadingConfig,
  PageHandlerConfig,
  AssetExtractionResult,
} from './handler.types';

export { DEFAULT_PAGE_HANDLER_CONFIG } from './handler.types';
