/**
 * Реэкспорт всех типов
 */

export type {
  AppConfig,
  CrawlerConfig,
  SecurityConfig,
  OutputConfig,
  CliOptions,
  WindowConfig,
  ConcurrencyConfig,
  PerformanceConfig,
} from './config.types';

export {
  DEFAULT_CRAWLER_CONFIG,
  DEFAULT_WINDOW_CONFIG,
  DEFAULT_CONCURRENCY_CONFIG,
  DEFAULT_PERFORMANCE_CONFIG,
} from './config.types';

export type {
  CrawlResult,
  PageContext,
  PageResult,
  CrawlError,
} from './crawler.types';

export { PaginationType } from './crawler.types';

export type {
  AssetCategory,
  AssetEntry,
  AssetDownloadResult,
} from './asset.types';

export type {
  PathMapping,
  RewriteRule,
  HtmlRewriteContext,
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
