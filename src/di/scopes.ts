/**
 * Scoped Container Interfaces
 * 
 * SOLID: Interface Segregation Principle (ISP)
 * Вместо одного огромного Container интерфейса, используем scoped interfaces.
 * Потребители получают только те зависимости, которые им нужны.
 */

import type { ILogger } from '@core/interfaces/ILogger';
import type { IAssetManager } from '@core/interfaces/IAssetManager';
import type { IOutputWriter } from '@core/interfaces/IOutputWriter';
import type { IMediaExtractor } from '@core/interfaces/IMediaExtractor';
import type { IAnimationHandler } from '@core/interfaces/IAnimationHandler';
import type { IResourceInterceptor } from '@core/interfaces/IResourceInterceptor';
import type { IRequestFilter } from '@core/interfaces/IRequestFilter';

// Core services
import type { Logger } from '@services/Logger';
import type { SecurityService } from '@services/SecurityService';

// Asset layer
import type { AssetRegistry } from '@assets/AssetRegistry';
import type { AssetManager } from '@assets/AssetManager';
import type { AssetUrlRegistry } from '@assets/AssetUrlRegistry';
import type { CssAnalyzer } from '@assets/CssAnalyzer';
import type { CssRewriter } from '@assets/CssRewriter';

// Crawler layer
import type { PageHandler } from '@crawler/handlers/PageHandler';
import type { HybridCrawler } from '@crawler/HybridCrawler';
import type { CrawlerOrchestrator } from '@crawler/CrawlerOrchestrator';
import type { CdpNetworkCapture } from '@crawler/interceptors/CdpNetworkCapture';

// Analysis layer
import type { IHtmlComponentDetector, IBrandingExtractor, ICssTokenExtractor, ITailwindMapper } from '@analysis/interfaces';

// Generation layer
import type { ISanitizer, IHtmlTransformer, IComponentBuilder, IProjectBundler, ISectionSplitter } from '@generation/interfaces';
import type { SvgToJsxTransformer } from '@generation/transformers/SvgToJsxTransformer';
import type { StyleToObjectConverter } from '@generation/transformers/StyleToObjectConverter';
import type { EventHandlerExtractor } from '@generation/transformers/EventHandlerExtractor';
import type { ImportResolver } from '@generation/builders/ImportResolver';

/**
 * Core Services Scope
 * Логирование, безопасность
 */
export interface CoreServicesScope {
  logger: Logger;
  security: SecurityService;
}

/**
 * Asset Layer Scope
 * Работа с ассетами
 */
export interface AssetLayerScope {
  logger: ILogger;
  assetRegistry: AssetRegistry;
  assetManager: AssetManager;
  assetUrlRegistry: AssetUrlRegistry;
  cssAnalyzer: CssAnalyzer;
  cssRewriter: CssRewriter;
}

/**
 * Crawler Layer Scope
 * Краулинг страниц
 */
export interface CrawlerLayerScope {
  logger: ILogger;
  assetManager: IAssetManager;
  assetUrlRegistry: AssetUrlRegistry;
  resourceInterceptor: IResourceInterceptor;
  cdpCapture: CdpNetworkCapture | null;
  mediaExtractor: IMediaExtractor;
  animationHandler: IAnimationHandler;
  outputWriter: IOutputWriter;
  pageHandler: PageHandler;
  hybridCrawler: HybridCrawler;
  orchestrator: CrawlerOrchestrator;
}

/**
 * Output Layer Scope
 * Запись результатов
 */
export interface OutputLayerScope {
  logger: ILogger;
  outputWriter: IOutputWriter;
  assetUrlRegistry: AssetUrlRegistry;
  cssRewriter: CssRewriter;
}

/**
 * Analysis Layer Scope
 * Анализ компонентов и брендинга
 */
export interface AnalysisLayerScope {
  logger: ILogger;
  componentDetector: IHtmlComponentDetector;
  brandingExtractor: IBrandingExtractor;
  cssTokenExtractor: ICssTokenExtractor;
  tailwindMapper: ITailwindMapper;
}

/**
 * Generation Layer Scope
 * Генерация React компонентов
 */
export interface GenerationLayerScope {
  logger: ILogger;
  htmlSanitizer: ISanitizer;
  htmlToJsxConverter: IHtmlTransformer;
  svgTransformer: SvgToJsxTransformer;
  styleConverter: StyleToObjectConverter;
  eventExtractor: EventHandlerExtractor;
  componentBuilder: IComponentBuilder;
  importResolver: ImportResolver;
  projectBundler: IProjectBundler;
  sectionSplitter: ISectionSplitter;
}

/**
 * Full Container (для обратной совместимости)
 * @deprecated Используйте scoped interfaces вместо этого
 */
export interface Container extends CoreServicesScope {
  // Asset layer (переименованы для избежания конфликтов)
  assetRegistry: AssetRegistry;
  assetManager: AssetManager;
  assetUrlRegistry: AssetUrlRegistry;
  cssAnalyzer: CssAnalyzer;
  cssRewriter: CssRewriter;

  // Crawler layer
  hybridCrawler: HybridCrawler;
  resourceInterceptor: IResourceInterceptor;
  cdpCapture: CdpNetworkCapture | null;
  mediaExtractor: IMediaExtractor;
  animationHandler: IAnimationHandler;
  outputWriter: IOutputWriter;
  pageHandler: PageHandler;
  orchestrator: CrawlerOrchestrator;
  requestFilter: IRequestFilter;
  
  // Analysis modules
  componentDetector: IHtmlComponentDetector;
  brandingExtractor: IBrandingExtractor;
  cssTokenExtractor: ICssTokenExtractor;
  tailwindMapper: ITailwindMapper;
  
  // Generation modules
  htmlSanitizer: ISanitizer;
  htmlToJsxConverter: IHtmlTransformer;
  svgTransformer: SvgToJsxTransformer;
  styleConverter: StyleToObjectConverter;
  eventExtractor: EventHandlerExtractor;
  componentBuilder: IComponentBuilder;
  importResolver: ImportResolver;
  projectBundler: IProjectBundler;
}
