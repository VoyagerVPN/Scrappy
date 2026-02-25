/**
 * Writer результатов
 * 
 * Фасад для сохранения результатов.
 * Координирует HtmlWriter, UrlRewriter, CssRewriter, ServiceWorkerGenerator и FileSystem.
 * 
 * ВАЖНО: JsRewriter отключен - использум Service Worker для URL rerouting.
 * Причина: JsRewriter ломает JS код, заменяя пустые строки и другие паттерны.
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
import { ServiceWorkerGenerator } from './ServiceWorkerGenerator';
import { ManifestGenerator, type Manifest } from './ManifestGenerator';
import { promises as fs } from 'fs';
import path from 'path';

/**
 * Writer результатов — фасад для сохранения HTML и ассетов
 */
export class OutputWriter implements IOutputWriter {
  private readonly rewriteRules: RewriteRule[] = [];
  private pagesWritten = 0;
  private assetsWritten = 0;
  private baseUrl: string = '';
  
  // Список записанных страниц для SPA-навигации
  private readonly scrapedPages: ScrapedPageInfo[] = [];
  
  // Service Worker и Manifest генераторы
  private swGenerator: ServiceWorkerGenerator | null = null;
  private manifestGenerator: ManifestGenerator | null = null;

  constructor(
    private readonly config: OutputConfig,
    private readonly logger: ILogger,
    private readonly registry?: AssetUrlRegistry,
    private readonly cssRewriter?: CssRewriter,
    // JsRewriter отключен - используем Service Worker для rerouting
    // private readonly jsRewriter?: JsRewriter,
  ) {
    // Инициализируем генераторы если есть registry
    if (registry) {
      this.swGenerator = new ServiceWorkerGenerator({
        outputDir: config.directory,
      }, logger);
      
      this.manifestGenerator = new ManifestGenerator({
        outputDir: config.directory,
        baseUrl: '', // Will be set in finalize()
      }, logger);
    }
  }

  /**
   * Устанавливает базовый URL для генераторов
   */
  setBaseUrl(url: string): void {
    this.baseUrl = url;
    if (this.manifestGenerator) {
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
    const withSwRegistration = this.injectSwRegistration(rewritten);
    
    // Записать через HtmlWriter с originDomain для корректных путей
    // writeHtmlFile возвращает ОТНОСИТЕЛЬНЫЙ путь (например, "projects/devin_ai/index.html")
    const relativePath = await writeHtmlFile(url, withSwRegistration, this.config, originDomain);
    
    // Сохраняем информацию о странице для SPA-навигации
    this.scrapedPages.push({
      url,
      localPath: relativePath.replace(/\\/g, '/'),
    });
    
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
   * Финализирует запись
   * 
   * Выполняет CSS post-processing, генерирует manifest и Service Worker.
   * JsRewriter отключен - Service Worker обрабатывает URL rerouting.
   */
  async finalize(): Promise<void> {
    // CSS Post-processing (безопасно - CSS не содержит executable code)
    if (this.cssRewriter) {
      await this.rewriteCssFiles();
    }
    
    // JsRewriter ОТКЛЮЧЕН - Service Worker делает rerouting
    // Причина: JsRewriter ломает JS код, заменяя пустые строки ""
    
    // Generate manifest
    if (this.manifestGenerator && this.registry) {
      await this.generateManifest();
    }
    
    // Generate Service Worker
    if (this.swGenerator && this.registry) {
      await this.generateServiceWorker();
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
      // Используем только успешно скачанные файлы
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
   * Генерирует Service Worker
   */
  private async generateServiceWorker(): Promise<void> {
    if (!this.swGenerator || !this.registry) return;

    try {
      // Используем только успешно скачанные файлы
      const entries = this.registry.getDownloaded();
      
      // Создаём manifest для SW
      const manifest: Manifest = {
        version: '1.0',
        timestamp: Date.now(),
        baseUrl: this.baseUrl || 'https://example.com/',
        totalPages: this.pagesWritten,
        totalAssets: entries.length,
        mappings: {},
      };
      
      // Заполняем mappings
      for (const entry of entries) {
        if (entry.localPath) {
          manifest.mappings[entry.absoluteUrl] = entry.localPath;
        }
      }
      
      // Пересоздаём SW генератор с информацией о страницах для SPA-навигации
      this.swGenerator = new ServiceWorkerGenerator({
        outputDir: this.config.directory,
        pages: this.scrapedPages,
      }, this.logger);
      
      // Генерируем SW
      const swPath = await this.swGenerator.generate(manifest);
      
      this.logger.info('Service Worker generated', {
        path: swPath,
        assetMappingsCount: Object.keys(manifest.mappings).length,
        navigationMappingsCount: this.scrapedPages.length,
      });
    } catch (error) {
      this.logger.warn('Service Worker generation failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Инжектит Service Worker registration в HTML
   */
  private injectSwRegistration(html: string): string {
    // Только если SW генератор активен
    if (!this.swGenerator) return html;
    
    // Проверяем, есть ли уже registration
    if (html.includes('navigator.serviceWorker.register')) {
      return html;
    }
    
    // Инжектим registration script перед </body>
    const registrationScript = `
<script>
// ServiceWorker Registration - deferred to not block page load
window.addEventListener('load', function() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js')
      .then(function(registration) {
        console.log('SW registered:', registration.scope);
      })
      .catch(function(error) {
        console.log('SW registration failed:', error);
      });
  }
});
</script>`;
    
    // Ищем </body> и инжектим перед ним
    const bodyEndIndex = html.toLowerCase().indexOf('</body>');
    if (bodyEndIndex !== -1) {
      return html.slice(0, bodyEndIndex) + registrationScript + html.slice(bodyEndIndex);
    }
    
    // Если нет </body>, добавляем в конец
    return html + registrationScript;
  }

  /**
   * Переписывает URL во всех CSS файлах
   */
  private async rewriteCssFiles(): Promise<void> {
    try {
      // Находим все CSS файлы рекурсивно
      const cssFiles = await this.findCssFiles(this.config.directory);
      
      this.logger.info('CSS post-processing started', { count: cssFiles.length });
      
      for (const cssFile of cssFiles) {
        // Получаем относительный путь от output directory
        const relativePath = path.relative(this.config.directory, cssFile);
        
        // Получаем оригинальный URL CSS файла из registry
        const cssBaseUrl = this.getCssBaseUrl(relativePath);
        
        await this.cssRewriter!.rewriteFile(relativePath, cssBaseUrl);
      }
      
      this.logger.info('CSS post-processing completed', { count: cssFiles.length });
    } catch (error) {
      this.logger.warn('CSS post-processing failed', { 
        error: error instanceof Error ? error.message : String(error) 
      });
    }
  }

  /**
   * Рекурсивно находит все CSS файлы в директории
   */
  private async findCssFiles(dir: string): Promise<string[]> {
    const files: string[] = [];
    
    const entries = await fs.readdir(dir, { withFileTypes: true });
    
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      
      if (entry.isDirectory()) {
        // Рекурсивно обходим поддиректории
        const subFiles = await this.findCssFiles(fullPath);
        files.push(...subFiles);
      } else if (entry.isFile() && entry.name.endsWith('.css')) {
        files.push(fullPath);
      }
    }
    
    return files;
  }

  /**
   * Получает базовый URL для CSS файла
   */
  private getCssBaseUrl(relativePath: string): string {
    // Пытаемся найти оригинальный URL в registry
    if (this.registry) {
      const localPath = relativePath.replace(/\\/g, '/');
      const entry = this.registry.getAll().find(e => e.localPath === localPath);
      if (entry) {
        this.logger.info('OutputWriter: CSS baseUrl found', {
          cssPath: relativePath,
          baseUrl: entry.absoluteUrl
        });
        return entry.absoluteUrl;
      }
      this.logger.warn('OutputWriter: CSS baseUrl not found in registry', {
        cssPath: relativePath,
        localPath
      });
    }

    // Fallback: используем this.baseUrl если он установлен
    if (this.baseUrl) {
      this.logger.warn('OutputWriter: CSS using stored baseUrl', {
        cssPath: relativePath,
        baseUrl: this.baseUrl
      });
      return this.baseUrl;
    }

    // Последний fallback — некорректный URL, но лучше чем хардкод
    this.logger.error('OutputWriter: CSS baseUrl not found, using placeholder', new Error(`cssPath: ${relativePath}`));
    return 'http://localhost/';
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
