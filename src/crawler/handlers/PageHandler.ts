/**
 * Обработчик страницы (Координатор)
 * 
 * SOLID: Single Responsibility Principle
 * - Координирует обработку страницы
 * - Делегирует специализированным handler'ам
 * - НЕ содержит хардкод для конкретных сайтов
 */

import type { Page } from 'playwright';
import type { IPageHandler } from '@core/interfaces/IPageHandler';
import type { PageContext, PageResult } from '@core/types/crawler.types';
import type { IAssetManager } from '@core/interfaces/IAssetManager';
import type { ILogger } from '@core/interfaces/ILogger';
import type { IResourceInterceptor } from '@core/interfaces/IResourceInterceptor';
import type { IMediaExtractor } from '@core/interfaces/IMediaExtractor';
import type { IAnimationHandler } from '@core/interfaces/IAnimationHandler';
import type { PageHandlerConfig } from '@core/types/handler.types';
import { DEFAULT_PAGE_HANDLER_CONFIG } from '@core/types/handler.types';
import { PaginationType } from '@core/types/crawler.types';
import { AssetUrlRegistry } from '@assets/AssetUrlRegistry';

import { extractLinks } from './LinkExtractor';
import { handleCookieConsent } from './CookieHandler';
import { detectPaginationType, handleInfiniteScroll } from './PaginationHandler';
import { applyTrackerBlocker } from '../interceptors/TrackerBlocker';
import { CdpNetworkCapture } from '../interceptors/CdpNetworkCapture';
import { extractAndInjectStyles } from '@assets/processors/CssInJsExtractor';
import { waitForPageReady } from './SmartWait';

import { AssetExtractor } from './AssetExtractor';
import { HtmlCapture } from './HtmlCapture';
import { CdpResourceHandler } from './CdpResourceHandler';
import { CssVariableInjector } from '../capture/CssVariableInjector';

/**
 * PageHandler — Координатор обработки страницы
 */
export class PageHandler implements IPageHandler {
  private readonly assetExtractor: AssetExtractor;
  private readonly htmlCapture: HtmlCapture;
  private readonly cdpResourceHandler: CdpResourceHandler | null;
  private readonly cssVariableInjector: CssVariableInjector;

  constructor(
    private readonly logger: ILogger,
    private readonly registry: AssetUrlRegistry,
    private readonly interceptor: IResourceInterceptor,
    private readonly cdpCapture: CdpNetworkCapture | null,
    private readonly mediaExtractor: IMediaExtractor,
    private readonly animationHandler: IAnimationHandler,
    private readonly config: PageHandlerConfig = DEFAULT_PAGE_HANDLER_CONFIG,
    assetManager: IAssetManager,
  ) {
    this.assetExtractor = new AssetExtractor(assetManager, registry, logger);
    this.htmlCapture = new HtmlCapture(logger);
    this.cssVariableInjector = new CssVariableInjector(logger);
    
    if (cdpCapture) {
      this.cdpResourceHandler = new CdpResourceHandler(
        assetManager, registry, logger, config.cdpCapture, config.lazyLoading,
      );
    } else {
      this.cdpResourceHandler = null;
    }
  }

  /**
   * Обрабатывает страницу
   */
  async handle(page: Page, context: PageContext): Promise<PageResult> {
    this.logger.info('PageHandler.handle started', { 
      url: context.baseUrl, 
      depth: context.currentDepth 
    });
    
    // === PHASE 1: Preparation ===
    const htmlWithAnimations = await this.preparePage(page, context);
    
    // === PHASE 2: Discovery ===
    const assets = await this.discoverAssets(page, context.baseUrl);
    
    // === PHASE 3: CDP Resources ===
    if (this.cdpCapture && this.cdpResourceHandler) {
      await this.processCdpResources(page);
    }
    
    // === PHASE 4: Rewriting ===
    const { html, links } = await this.captureAndRewrite(page, context, htmlWithAnimations);
    
    this.logger.info('PageHandler.handle completed', {
      url: context.baseUrl,
      htmlLength: html.length,
      linksCount: links.length,
    });
    
    return { html, links, assets, depth: context.currentDepth };
  }

  /**
   * Подготавливает страницу
   * 
   * Универсальный подход:
   * 1. Ждём загрузки
   * 2. Триггерим scroll анимации
   * 3. Захватываем computed CSS переменные (УНИВЕРСАЛЬНО!)
   * 4. Захватываем HTML
   */
  private async preparePage(page: Page, context: PageContext): Promise<string | null> {
    await waitForPageReady(page, this.config.pageReady, this.logger);
    await handleCookieConsent(page);
    await applyTrackerBlocker(page);
    
    // Ждём начальные анимации
    await this.animationHandler.waitForAnimations(page, this.config.animation.waitTimeout);
    
    // Триггерим scroll-based анимации (БЕЗ возврата наверх!)
    await this.animationHandler.triggerScrollAnimations(
      page,
      this.config.animation.scrollSteps ?? 10,
      this.config.animation.waitTimeout,
      false
    );
    
    // Ждём завершения GSAP анимаций
    await this.animationHandler.waitForAnimations(page, this.config.animation.waitTimeout);
    
    // === КЛЮЧЕВОЙ МОМЕНТ ===
    // Универсальный захват computed CSS переменных для ВСЕХ элементов
    await this.cssVariableInjector.injectAllComputedStyles(page);
    
    // Захватываем HTML с очисткой анимаций (DomCleanup + AnimationStateReset)
    const captureResult = await this.htmlCapture.capture(page);
    const html = captureResult.html;
    
    this.logger.info('HTML captured with cleanup', {
      htmlLength: html.length,
      hiddenDuplicatesRemoved: captureResult.cleanupStats.hiddenDuplicatesRemoved,
      stylesReset: captureResult.cleanupStats.stylesReset,
      slotMachineContainersFound: captureResult.cleanupStats.slotMachineContainersFound ?? 0,
      slotMachinesCleaned: captureResult.cleanupStats.slotMachinesCleaned ?? 0,
      animationChanges: captureResult.animationChanges,
    });
    
    // Возвращаемся наверх
    await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    
    // Pagination
    const paginationType = await detectPaginationType(page);
    if (paginationType === PaginationType.INFINITE_SCROLL && context.currentDepth === 1) {
      await handleInfiniteScroll(page, this.config.pagination.maxScrollSteps);
    }
    
    return html;
  }

  private async discoverAssets(page: Page, baseUrl: string): Promise<string[]> {
    const extractionResult = await this.assetExtractor.extractAll(page, baseUrl);
    const assets = [...extractionResult.urls];
    
    const mediaResult = await this.mediaExtractor.extractFromPage(page, baseUrl);
    assets.push(...mediaResult.audioUrls, ...mediaResult.videoUrls, ...mediaResult.posterUrls);
    
    if (this.cdpCapture) {
      await this.mediaExtractor.triggerMediaLoad(page);
    }
    
    await this.interceptor.flushPendingDownloads();
    
    return assets;
  }

  private async processCdpResources(page: Page): Promise<void> {
    if (!this.cdpCapture || !this.cdpResourceHandler) return;
    
    await this.cdpResourceHandler.triggerLazyResources(page);
    await this.cdpResourceHandler.processCapturedResources(this.cdpCapture);
  }

  private async captureAndRewrite(
    page: Page, 
    context: PageContext,
    htmlWithAnimations: string | null
  ): Promise<{ html: string; links: string[] }> {
    let html = htmlWithAnimations;
    
    if (!html) {
      const captureResult = await this.htmlCapture.capture(page);
      html = captureResult.html;
    }
    
    // CSS-in-JS extraction
    const cssInJsResult = await extractAndInjectStyles(page, html);
    html = cssInJsResult.html;
    
    // Извлекаем ссылки
    const links = extractLinks(html, context.baseUrl, context.originDomain);
    
    // Переписываем URL
    html = this.registry.rewriteHtml(html, context.baseUrl);
    
    return { html, links };
  }
}
