/**
 * Реэкспорт всех интерфейсов
 */

// === Core interfaces ===
export type { ILogger, LogEvent } from './ILogger';
export type { IAssetManager } from './IAssetManager';
export type { IOutputWriter } from './IOutputWriter';
export type { IPageHandler } from './IPageHandler';
export type { ICrawler } from './ICrawler';
export type { IResourceInterceptor } from './IResourceInterceptor';
export type { IMediaExtractor, MediaExtractionResult } from './IMediaExtractor';
export type {
  IAnimationHandler,
  AnimationWaitResult,
  ScrollTriggerResult,
  AnimationWaitConfig,
} from './IAnimationHandler';
export type { IRequestFilter, FilterableResourceType } from './IRequestFilter';

// === Analysis interfaces ===
export type { IHtmlComponentDetector } from './IHtmlComponentDetector';
export type {
  IBrandingExtractor,
  IColorExtractor,
  IFontExtractor,
  ILogoExtractor,
  IBrandNameExtractor,
} from './IBrandingExtractor';
export type { ICssTokenExtractor } from './ICssTokenExtractor';
export type { ITailwindMapper, ITailwindMappingStrategy } from './ITailwindMapper';

// === Generation interfaces ===
export type { IHtmlTransformer } from './IHtmlTransformer';
export type { ISanitizer } from './ISanitizer';
export type { IComponentBuilder } from './IComponentBuilder';
export type { IProjectBundler } from './IProjectBundler';
export type { ISectionSplitter, HtmlSection, SplitOptions } from './ISectionSplitter';

// === Main interfaces ===
export type { IProjectScanner } from './IProjectScanner';
export type { IHtmlToReactConverter } from './IHtmlToReactConverter';
export type { IDesignTokenExtractor } from './IDesignTokenExtractor';
export type { IProjectFileOps } from './IProjectFileOps';
