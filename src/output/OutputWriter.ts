/**
 * Writer результатов (Facade)
 *
 * Фасад для сохранения результатов.
 * Координирует HtmlWriter, UrlRewriter, CssPostProcessor, SwOrchestrator и FileSystem.
 *
 * ВАЖНО: JsRewriter отключен - используем Service Worker для URL rerouting.
 * Причина: JsRewriter ломает JS код, заменяя пустые строки и другие паттерны.
 *
 * SOLID: Single Responsibility Principle
 * Делегирует:
 * - CSS post-processing → CssPostProcessor
 * - SW generation → SwOrchestrator
 */

import type { IOutputWriter } from '@core/interfaces/IOutputWriter';
import type { OutputConfig } from '@core/types/config.types';
import type { RewriteRule } from '@core/types/output.types';
import type { ILogger } from '@core/interfaces/ILogger';
import type { CssRewriter } from '@assets/CssRewriter';
import type { AssetUrlRegistry } from '@assets/AssetUrlRegistry';
import type { ScrapedPageInfo } from '@core/types/crawler.types';

import { writeHtmlFile } from './HtmlWriter';
import { rewriteHtmlLinks } from './UrlRewriter';
import { ensureDir, writeFile } from './FileSystem';
import { ManifestGenerator } from './ManifestGenerator';
import { CssPostProcessor } from './css';
import { SwOrchestrator } from './sw';

/**
 * Writer результатов — фасад для сохранения HTML и ассетов
 */
export class OutputWriter implements IOutputWriter {
  private readonly rewriteRules: RewriteRule[] = [];
  private pagesWritten = 0;
  private assetsWritten = 0;

  // Список записанных страниц для SPA-навигации
  private readonly scrapedPages: ScrapedPageInfo[] = [];

  // Sub-processors
  private readonly cssPostProcessor: CssPostProcessor | null;
  private readonly swOrchestrator: SwOrchestrator | null;
  private manifestGenerator: ManifestGenerator | null = null;

  constructor(
    private readonly config: OutputConfig,
    private readonly logger: ILogger,
    private readonly registry?: AssetUrlRegistry,
    cssRewriter?: CssRewriter,
  ) {
    // Инициализируем sub-processors если есть registry
    if (registry && cssRewriter) {
      this.cssPostProcessor = new CssPostProcessor(
        { outputDir: config.directory },
        cssRewriter,
        registry,
        logger,
      );

      this.swOrchestrator = new SwOrchestrator(
        { outputDir: config.directory },
        logger,
      );

      this.manifestGenerator = new ManifestGenerator({
        outputDir: config.directory,
        baseUrl: '',
      }, logger);
    } else {
      this.cssPostProcessor = null;
      this.swOrchestrator = null;
    }
  }

  /**
   * Устанавливает базовый URL для генераторов
   */
  setBaseUrl(url: string): void {
    if (this.cssPostProcessor) {
      this.cssPostProcessor.setBaseUrl(url);
    }

    if (this.swOrchestrator) {
      this.swOrchestrator.setBaseUrl(url);
    }

    if (this.registry) {
      this.manifestGenerator = new ManifestGenerator({
        outputDir: this.config.directory,
        baseUrl: url,
      }, this.logger);
    }
  }

  /**
   * Записывает HTML файл с переписыванием ссылок
   */
  async writeHtml(url: string, content: string, originDomain?: string): Promise<void> {
    // Переписать ссылки согласно правилам
    const rewritten = rewriteHtmlLinks(content, this.rewriteRules);

    // Инжектим Service Worker registration если есть
    const withSwRegistration = this.swOrchestrator
      ? this.swOrchestrator.injectRegistration(rewritten)
      : rewritten;

    // Записать через HtmlWriter с originDomain для корректных путей
    const relativePath = await writeHtmlFile(url, withSwRegistration, this.config, originDomain);

    // Сохраняем информацию о странице для SPA-навигации
    const pageInfo: ScrapedPageInfo = {
      url,
      localPath: relativePath.replace(/\\/g, '/'),
    };
    this.scrapedPages.push(pageInfo);

    // Добавляем страницу в SW orchestrator
    if (this.swOrchestrator) {
      this.swOrchestrator.addPage(pageInfo);
    }

    this.pagesWritten++;
    this.logger.info('HTML saved', { url, relativePath });
  }

  /**
   * Записывает файл ассета
   */
  async writeAsset(localPath: string, content: Buffer): Promise<void> {
    const fullPath = `${this.config.directory}/${localPath}`;

    // Создаём директорию
    await ensureDir(fullPath);

    // Записываем файл
    await writeFile(fullPath, content);

    this.assetsWritten++;
    this.logger.info('Asset saved', { localPath, size: content.byteLength });
  }

  /**
   * Сохраняет страницу (для стратегий краулинга)
   *
   * Упрощённый метод для сохранения HTML с глубиной
   */
  async savePage(pageData: { url: string; html: string; depth: number; isExternal: boolean }): Promise<void> {
    // Используем writeHtml с originDomain = undefined для внутренних страниц
    await this.writeHtml(pageData.url, pageData.html, pageData.isExternal ? 'external' : undefined);
  }

  /**
   * Финализирует запись
   *
   * Выполняет CSS post-processing, генерирует manifest и Service Worker.
   */
  async finalize(): Promise<void> {
    // CSS Post-processing (безопасно - CSS не содержит executable code)
    if (this.cssPostProcessor) {
      await this.cssPostProcessor.processAll();
    }

    // Generate manifest
    if (this.manifestGenerator && this.registry) {
      await this.generateManifest();
    }

    // Generate Service Worker
    if (this.swOrchestrator && this.registry) {
      await this.swOrchestrator.generate(this.registry, this.pagesWritten);
    }

    this.logger.info('Output finalized', {
      pagesWritten: this.pagesWritten,
      assetsWritten: this.assetsWritten,
      rewriteRules: this.rewriteRules.length,
      directory: this.config.directory,
      jsRewriterEnabled: false,
    });
  }

  /**
   * Генерирует manifest.json
   */
  private async generateManifest(): Promise<void> {
    if (!this.manifestGenerator || !this.registry) return;

    try {
      const entries = this.registry.getDownloaded();
      const manifestPath = await this.manifestGenerator.generate(entries, this.pagesWritten);

      this.logger.info('Manifest generated', {
        path: manifestPath,
        mappingsCount: entries.length,
        totalRegistered: this.registry.size,
      });
    } catch (error) {
      this.logger.warn('Manifest generation failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Добавляет правило переписывания ссылок
   */
  addRewriteRule(rule: RewriteRule): void {
    this.rewriteRules.push(rule);
  }

  /**
   * Добавляет несколько правил переписывания
   */
  addRewriteRules(rules: RewriteRule[]): void {
    this.rewriteRules.push(...rules);
  }

  /**
   * Возвращает количество записанных страниц
   */
  getPagesWritten(): number {
    return this.pagesWritten;
  }

  /**
   * Возвращает количество записанных ассетов
   */
  getAssetsWritten(): number {
    return this.assetsWritten;
  }
}
