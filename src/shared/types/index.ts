/**
 * Реэкспорт всех типов
 */

// Asset types
export type {
  AssetCategory,
  AssetEntry,
  AssetDownloadResult,
} from './asset.types';

// Crawler types
export type {
  CrawlResult,
  PageContext,
  PageResult,
  CrawlError,
  NavigationMapping,
  ScrapedPageInfo,
} from './crawler.types';
export { PaginationType } from './crawler.types';

// Config types
export type {
  AppConfig,
  WindowConfig,
  ConcurrencyConfig,
  PerformanceConfig,
  CrawlerConfig,
  SecurityConfig,
  OutputConfig,
  CliOptions,
  DepthMode,
} from './config.types';
export {
  DEFAULT_CRAWLER_CONFIG,
  DEFAULT_WINDOW_CONFIG,
  DEFAULT_CONCURRENCY_CONFIG,
  DEFAULT_PERFORMANCE_CONFIG,
} from './config.types';

// Analysis types
export type {
  DetectedComponent,
  ComponentManifest,
  ColorTokens,
  FontTokens,
  LogoInfo,
  DesignTokens,
  CssTokens,
  TailwindConfig,
  TailwindMapping,
  AnalysisResult,
} from './analysis.types';

// Generation types
export type {
  TransformResult,
  ImportStatement,
  PropDefinition,
  ComponentDefinition,
  ProjectManifest,
  ProjectBundle,
  SanitizationResult,
  ExtractedEvent,
  GenerationOptions,
} from './generation.types';

// Project types
export type {
  ScrapedProject,
  ConversionResult,
  ConversionOptions,
} from './project.types';
