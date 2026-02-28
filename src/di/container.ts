/**
 * DI контейнер
 * 
 * Создание и инъекция зависимостей.
 * Согласно RAILS.MD раздел 8.
 * 
 * SOLID: Dependency Inversion Principle (DIP)
 * Все зависимости инжектируются через конструкторы.
 * 
 * URL rerouting: Service Worker вместо JS rewriting (безопаснее для executable code)
 */

import type { AppConfig } from '@core/types/config.types';
import type { IMediaExtractor, IAnimationHandler, IRequestFilter } from '@core/interfaces';
import { DEFAULT_PAGE_HANDLER_CONFIG } from '@core/types/handler.types';
import { Logger } from '@services/Logger';
import { SecurityService } from '@services/SecurityService';
import { AssetRegistry } from '@assets/AssetRegistry';
import { AssetManager } from '@assets/AssetManager';
import { AssetUrlRegistry } from '@assets/AssetUrlRegistry';
import { CssRewriter } from '@assets/CssRewriter';
import { CssAnalyzer } from '@assets/CssAnalyzer';
import { OutputWriter } from '@output/OutputWriter';
import { PageHandler } from '@crawler/handlers/PageHandler';
import { HybridCrawler } from '@crawler/HybridCrawler';
import { CrawlerOrchestrator } from '@crawler/CrawlerOrchestrator';
import { ResourceInterceptor } from '@crawler/interceptors/ResourceInterceptor';
import { CdpNetworkCapture } from '@crawler/interceptors/CdpNetworkCapture';
import { StreamingFilter } from '@crawler/interceptors/StreamingFilter';
import { AudioVideoExtractor } from '@crawler/handlers/AudioVideoExtractor';
import { AnimationWaiter } from '@crawler/handlers/AnimationWaiter';
import { downloadAsset } from '@assets/AssetDownloader';
import { resolveAssetPath } from '@assets/AssetPathResolver';
import { HtmlComponentDetector } from '@analysis/HtmlComponentDetector';
import { BrandingExtractor } from '@analysis/BrandingExtractor';
import { CssTokenExtractor } from '@analysis/CssTokenExtractor';
import { TailwindMapper } from '@analysis/TailwindMapper';
// Generation modules
import { HtmlSanitizer } from '@generation/security/HtmlSanitizer';
import { HtmlToJsxConverter } from '@generation/transformers/HtmlToJsxConverter';
import { SvgToJsxTransformer } from '@generation/transformers/SvgToJsxTransformer';
import { StyleToObjectConverter } from '@generation/transformers/StyleToObjectConverter';
import { EventHandlerExtractor } from '@generation/transformers/EventHandlerExtractor';
import { ComponentCodeBuilder } from '@generation/builders/ComponentCodeBuilder';
import { ImportResolver } from '@generation/builders/ImportResolver';
import { ProjectBundler } from '@generation/bundlers/ProjectBundler';

// Scoped interfaces (SOLID: ISP)
export type {
  Container,
  CoreServicesScope,
  AssetLayerScope,
  CrawlerLayerScope,
  OutputLayerScope,
  AnalysisLayerScope,
  GenerationLayerScope,
} from './scopes';

// Re-export Container interface for backward compatibility
import type { Container } from './scopes';

/**
 * Создаёт DI контейнер с конфигурацией
 */
export function createContainer(config: AppConfig): Container {
  // 1. Создаём singleton сервисы
  const logger = new Logger(config.output.directory);
  const security = new SecurityService(config.security);
  
  // 2. Создаём AssetUrlRegistry (для маппинга URL)
  const assetUrlRegistry = new AssetUrlRegistry();
  
  // 3. Создаём CssAnalyzer (для извлечения URL из CSS контента)
  const cssAnalyzer = new CssAnalyzer(logger);
  
  // 4. Создаём CssRewriter (для CSS post-processing)
  const cssRewriter = new CssRewriter(
    assetUrlRegistry,
    logger,
    config.output.directory,
  );
  
  // 5. Создаём output layer (БЕЗ JsRewriter - SW делает rerouting)
  const outputWriter = new OutputWriter(
    config.output,
    logger,
    assetUrlRegistry,
    cssRewriter,
  );
  
  // 6. Создаём asset layer
  const assetRegistry = new AssetRegistry(
    downloadAsset,
    outputWriter,
    logger,
    config.crawler.baseUrl,
    cssAnalyzer,
    assetUrlRegistry,
  );
  
  const assetManager = new AssetManager(
    assetRegistry,
    downloadAsset,
    resolveAssetPath,
    logger,
  );
  
  // 7. Создаём StreamingFilter (для фильтрации streaming URLs)
  const requestFilter: IRequestFilter = new StreamingFilter();
  
  // 8. Создаём ResourceInterceptor (для WebGL/Three.js ресурсов)
  const resourceInterceptor = new ResourceInterceptor(
    assetRegistry,
    logger,
    requestFilter,
  );
  
  // 9. Создаём CdpNetworkCapture (для CDP fetch/XHR interception)
  const cdpCapture = new CdpNetworkCapture(
    assetRegistry,
    logger,
  );
  
  // Устанавливаем output directory для сохранения захваченных ресурсов
  cdpCapture.setOutputDirectory(config.output.directory);
  
  // 10. Создаём MediaExtractor (для audio/video)
  const mediaExtractor: IMediaExtractor = new AudioVideoExtractor(
    assetManager,
    assetUrlRegistry,
    logger,
  );
  
  // 11. Создаём AnimationHandler (для ожидания CSS анимаций)
  const animationHandler: IAnimationHandler = new AnimationWaiter();
  
  // 12. Создаём analysis layer (SOLID: DIP)
  const componentDetector = new HtmlComponentDetector(logger);
  const brandingExtractor = new BrandingExtractor(logger);
  const cssTokenExtractor = new CssTokenExtractor(logger);
  const tailwindMapper = new TailwindMapper(logger);

  // 16. Создаём generation layer (SOLID: DIP)
  const htmlSanitizer = new HtmlSanitizer(logger);
  // Note: initialize() должен быть вызван асинхронно перед использованием

  const htmlToJsxConverter = new HtmlToJsxConverter(logger);
  const svgTransformer = new SvgToJsxTransformer(logger);
  const styleConverter = new StyleToObjectConverter(logger);
  const eventExtractor = new EventHandlerExtractor(logger);
  const componentBuilder = new ComponentCodeBuilder(htmlToJsxConverter, logger);
  const importResolver = new ImportResolver(logger);
  const projectBundler = new ProjectBundler(logger);

  // 13. Создаём crawler handlers (с DI)
  const pageHandler = new PageHandler(
    logger,
    assetUrlRegistry,
    resourceInterceptor,
    cdpCapture,
    mediaExtractor,
    animationHandler,
    DEFAULT_PAGE_HANDLER_CONFIG,
    assetManager,
  );
  
  // 14. Создаём HybridCrawler (замена CrawleeAdapter)
  const hybridCrawler = new HybridCrawler(
    logger,
    assetUrlRegistry,
    outputWriter,
    assetManager,
    cdpCapture,
    resourceInterceptor,
    {
      preferredStrategy: config.crawler.strategy ?? 'auto',
      enableFallback: true,
    },
  );

  // 15. Создаём orchestrator (с DI)
  // Примечание: CrawlerOrchestrator должен быть обновлён для работы с HybridCrawler
  const orchestrator = new CrawlerOrchestrator(
    config.crawler,
    hybridCrawler,  // Замена crawleeAdapter
    assetManager,
    outputWriter,
    logger,
    security,
  );
  
  return {
    logger,
    security,
    assetRegistry,
    assetManager,
    assetUrlRegistry,
    cssAnalyzer,
    cssRewriter,
    requestFilter,
    resourceInterceptor,
    cdpCapture,
    mediaExtractor,
    animationHandler,
    outputWriter,
    pageHandler,
    hybridCrawler,
    orchestrator,
    // Analysis modules
    componentDetector,
    brandingExtractor,
    cssTokenExtractor,
    tailwindMapper,
    // Generation modules
    htmlSanitizer,
    htmlToJsxConverter,
    svgTransformer,
    styleConverter,
    eventExtractor,
    componentBuilder,
    importResolver,
    projectBundler,
  };
}
