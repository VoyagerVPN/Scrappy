/**
 * Оркестратор краулера
 * 
 * Координирует весь процесс краулинга.
 * Интегрирует CrawleeAdapter, AssetManager и OutputWriter.
 */

import type { ICrawler } from '@core/interfaces/ICrawler';
import type { IAssetManager } from '@core/interfaces/IAssetManager';
import type { IOutputWriter } from '@core/interfaces/IOutputWriter';
import type { ILogger } from '@core/interfaces/ILogger';
import type { SecurityService } from '@services/SecurityService';
import type { CrawlResult, PageResult } from '@core/types/crawler.types';
import type { CrawlerConfig } from '@core/types/config.types';
import { Dataset } from 'crawlee';

/**
 * Оркестратор краулера — координирует весь процесс
 * 
 * Является фасадом для CLI, делегирует краулинг в CrawleeAdapter.
 * Не реализует ICrawler намеренно — это не "чистый" краулер, а оркестратор.
 */
export class CrawlerOrchestrator {
  private processedPages = 0;
  private originDomain: string = '';

  constructor(
    private readonly config: CrawlerConfig,
    private readonly crawler: ICrawler,
    private readonly assetManager: IAssetManager,
    private readonly outputWriter: IOutputWriter,
    private readonly logger: ILogger,
    private readonly security: SecurityService,
  ) {}

  /**
   * Запускает процесс краулинга
   */
  async crawl(baseUrl: string, config: CrawlerConfig): Promise<CrawlResult> {
    const startTime = Date.now();
    
    // Сохраняем originDomain для корректных путей файлов
    this.originDomain = baseUrl;
    
    // Устанавливаем baseUrl в OutputWriter (для ServiceWorker и Manifest)
    this.outputWriter.setBaseUrl(baseUrl);
    
    // 1. Проверка безопасности
    if (!this.security.isUrlAllowed(baseUrl)) {
      throw new Error(`URL blocked by security policy: ${baseUrl}`);
    }

    this.logger.info('Starting crawler orchestrator', { baseUrl, config });
    
    // 2. Запуск краулера через адаптер
    const result = await this.crawler.crawl(baseUrl, config);
    
    this.logger.info('Crawler finished, processing results', {
      pagesScraped: result.pagesScraped,
      assetsDownloaded: result.assetsDownloaded,
    });
    
    // 3. Получение результатов из Dataset
    const dataset = await Dataset.getData();
    const pages = dataset.items as Array<PageResult & { url: string }>;
    
    this.logger.info('Dataset loaded', { pagesCount: pages.length });
    
    // 4. Обработка и сохранение каждой страницы
    this.processedPages = 0;
    
    for (const page of pages) {
      await this.processPage(page, baseUrl);
      this.processedPages++;
    }
    
    // 5. Финализация вывода (включает CSS/JS rewriting, manifest и SW generation)
    await this.outputWriter.finalize();
    
    const duration = Date.now() - startTime;
    
    // 6. Статистика дедупликации
    const dedupStats = this.assetManager.getDedupStats?.() || { uniqueAssets: 0, duplicatesSkipped: 0 };
    
    this.logger.info('Crawling completed', {
      pagesScraped: result.pagesScraped,
      assetsDownloaded: result.assetsDownloaded,
      uniqueAssets: dedupStats.uniqueAssets,
      duplicatesSkipped: dedupStats.duplicatesSkipped,
      errors: result.errors.length,
      duration: `${duration}ms`,
      outputDir: this.config.outputDir,
    });
    
    return {
      ...result,
      duration,
    };
  }

  /**
   * Обрабатывает и сохраняет страницу
   */
  private async processPage(
    page: PageResult & { url: string }, 
    baseUrl: string,
  ): Promise<void> {
    // HTML уже переписан в PageHandler (двухфазный подход)
    // Просто сохраняем
    
    // 1. Определяем URL страницы
    const url = page.url ?? this.guessPageUrl(page, baseUrl);
    
    // 2. Записываем HTML с originDomain для корректных путей субдоменов
    await this.outputWriter.writeHtml(url, page.html, this.originDomain);
    
    this.logger.progress(
      this.processedPages + 1,
      this.processedPages + 1,
      `Processing ${url}`,
    );
  }

  /**
   * Пытается угадать URL страницы из контента
   */
  private guessPageUrl(page: PageResult, baseUrl: string): string {
    // Если есть links, берём первый как текущий URL
    if (page.links.length > 0) {
      return page.links[0]!;
    }
    
    // Иначе возвращаем baseUrl
    return baseUrl;
  }
}
