/**
 * Shared Module — Реэкспорт всех интерфейсов и типов
 *
 * Единая точка импорта для всего проекта.
 *
 * Использование:
 * import type { ILogger, IAssetManager, AssetEntry } from '@shared';
 */

// === Interfaces ===
export type {
  // Core
  ILogger,
  LogEvent,
  IAssetManager,
  IOutputWriter,
  IPageHandler,
  ICrawler,
  IResourceInterceptor,
  IMediaExtractor,
  MediaExtractionResult,
  IAnimationHandler,
  AnimationWaitResult,
  ScrollTriggerResult,
  AnimationWaitConfig,
  IRequestFilter,
  FilterableResourceType,

  // Analysis
  IHtmlComponentDetector,
  IBrandingExtractor,
  IColorExtractor,
  IFontExtractor,
  ILogoExtractor,
  IBrandNameExtractor,
  ICssTokenExtractor,
  ITailwindMapper,
  ITailwindMappingStrategy,

  // Generation
  IHtmlTransformer,
  ISanitizer,
  IComponentBuilder,
  IProjectBundler,
  ISectionSplitter,
  HtmlSection,
  SplitOptions,

  // Main
  IProjectScanner,
  IHtmlToReactConverter,
  IDesignTokenExtractor,
  IProjectFileOps,
} from './interfaces';

// === Types ===
// Asset types
export type {
  AssetCategory,
  AssetEntry,
  AssetDownloadResult,
} from './types';

// Crawler types
export type {
  CrawlResult,
  PageContext,
  PageResult,
  CrawlError,
  NavigationMapping,
  ScrapedPageInfo,
} from './types';
export { PaginationType } from './types';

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
} from './types';
export {
  DEFAULT_CRAWLER_CONFIG,
  DEFAULT_WINDOW_CONFIG,
  DEFAULT_CONCURRENCY_CONFIG,
  DEFAULT_PERFORMANCE_CONFIG,
} from './types';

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
} from './types';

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
} from './types';

// Project types
export type {
  ScrapedProject,
  ConversionResult,
  ConversionOptions,
} from './types';
