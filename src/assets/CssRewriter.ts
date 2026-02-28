/**
 * CSS Rewriter
 * 
 * Переписывает url() пути в CSS файлах на локальные пути.
 * Поддерживает:
 * - @import url() - рекурсивная обработка
 * - url() в объявлениях
 * - Graceful fallback на regex при ошибках PostCSS
 * - Удаление sourceMappingURL комментариев
 * 
 * Согласно kimi5.md - использует PostCSS для безопасного парсинга CSS.
 * 
 * ВАЖНО: Все конвертации путей выполняются через UnifiedPathService.
 */

import postcss from 'postcss';
import valueParser from 'postcss-value-parser';
import fs from 'fs/promises';
import path from 'path';
import type { AssetUrlRegistry } from './AssetUrlRegistry';
import type { ILogger } from '@core/interfaces/ILogger';
import { UnifiedPathService } from '@core/utils/UnifiedPathService';
import { CssPathResolver } from './CssPathResolver';

/**
 * Результат извлечения URL из @import
 */
interface ImportUrl {
  url: string;
  quote: '"' | "'";
}

/**
 * CSS Rewriter - переписывает url() на локальные пути
 */
export class CssRewriter {
  private readonly pathResolver: CssPathResolver;

  constructor(
    private readonly registry: AssetUrlRegistry,
    private readonly logger: ILogger,
    private readonly outputDir: string,
  ) {
    this.pathResolver = new CssPathResolver(registry, logger);
  }

  /**
   * Переписывает CSS файл с обработкой @import и url()
   * 
   * @param cssPath - ОТНОСИТЕЛЬНЫЙ путь от outputDir (нужен для корректного вычисления url())
   * @param cssBaseUrl - Базовый URL оригинального CSS файла
   */
  async rewriteFile(cssPath: string, cssBaseUrl: string): Promise<void> {
    // Нормализуем cssPath к относительному виду (для корректного вычисления путей)
    const relativeCssPath = path.isAbsolute(cssPath) 
      ? path.relative(this.outputDir, cssPath) 
      : cssPath;
    
    const fullPath = path.isAbsolute(cssPath) ? cssPath : path.join(this.outputDir, cssPath);
    
    let css: string;
    try {
      css = await fs.readFile(fullPath, 'utf8');
    } catch (error) {
      this.logger.warn('Failed to read CSS file', { path: cssPath, error });
      return;
    }

    this.logger.info('CssRewriter: processing file', { cssPath: relativeCssPath, cssBaseUrl, cssLength: css.length });

    try {
      // ВАЖНО: Передаём ОТНОСИТЕЛЬНЫЙ путь для корректного вычисления url()
      const result = await this.processWithPostCSS(css, cssBaseUrl, relativeCssPath);
      await fs.writeFile(fullPath, result);
      this.logger.info('CssRewriter: file processed successfully', { cssPath: relativeCssPath });
    } catch (error) {
      // Graceful degradation: fallback на regex
      this.logger.warn('PostCSS failed, using regex fallback', { 
        path: relativeCssPath, 
        error: error instanceof Error ? error.message : String(error) 
      });
      
      const fallbackCss = this.fallbackRewrite(css, cssBaseUrl, relativeCssPath);
      await fs.writeFile(fullPath, fallbackCss);
    }
  }

  /**
   * Синхронная версия для inline styles
   */
  rewriteInlineStyle(styleContent: string, baseUrl: string): string {
    return styleContent.replace(
      /url\(\s*["']?([^"')]+?)["']?\s*\)/g,
      (match, urlPath) => {
        // Пропускаем data: URLs
        if (urlPath.startsWith('data:')) return match;
        
        // Резолвим абсолютный URL
        try {
          const absolute = new URL(urlPath, baseUrl).href;
          const local = this.registry.getLocalPath(absolute);
          return local ? `url("${local}")` : match;
        } catch {
          return match;
        }
      }
    );
  }

  /**
   * Обрабатывает CSS через PostCSS AST
   */
  private async processWithPostCSS(
    css: string, 
    baseUrl: string,
    cssPath: string
  ): Promise<string> {
    const root = postcss.parse(css, { from: cssPath });

    // 1. Обработка @import (может требовать скачивания)
    await this.processImports(root, baseUrl);

    // 2. Обработка url() в объявлениях
    root.walkDecls((decl) => {
      if (decl.value.includes('url(')) {
        decl.value = this.rewriteUrlsInValue(decl.value, baseUrl, cssPath);
      }
    });

    // 3. Удаление source map комментариев (чтобы не было 404 на .map)
    root.walkComments((comment) => {
      if (comment.text.includes('sourceMappingURL')) {
        comment.remove();
      }
    });

    return root.toString();
  }

  /**
   * Обрабатывает @import правила
   */
  private async processImports(root: postcss.Root, baseUrl: string): Promise<void> {
    const importPromises: Promise<void>[] = [];

    root.walkAtRules('import', (rule) => {
      importPromises.push(this.handleImport(rule, baseUrl));
    });

    await Promise.all(importPromises);
  }

  /**
   * Обрабатывает одно @import правило
   */
  private async handleImport(rule: postcss.AtRule, baseUrl: string): Promise<void> {
    const importUrl = this.extractUrlFromImport(rule.params);
    if (!importUrl) return;

    // Резолвим абсолютный URL
    let absoluteUrl: string;
    try {
      absoluteUrl = new URL(importUrl.url, baseUrl).href;
    } catch {
      return;
    }

    // Получаем локальный путь (CSS уже должен быть скачан)
    const localPath = this.registry.getLocalPath(absoluteUrl);

    if (localPath) {
      // Оставляем как есть - путь уже локальный
      rule.params = `${importUrl.quote}${localPath}${importUrl.quote}`;
    }
  }

  /**
   * Извлекает URL из @import params
   */
  private extractUrlFromImport(params: string): ImportUrl | null {
    // @import "url" или @import url("url")
    const match = params.match(/(?:url\(\s*)?["']([^"']+)["']/);
    if (!match || !match[1]) return null;

    const quote: '"' | "'" = params.includes('"') ? '"' : "'";
    return { url: match[1], quote };
  }

  /**
   * Переписывает url() в значении CSS-свойства
   */
  private rewriteUrlsInValue(value: string, baseUrl: string, cssPath: string): string {
    const parsed = valueParser(value);
    let urlsRewritten = 0;
    let urlsNotFound = 0;

    parsed.walk((node) => {
      if (node.type === 'function' && node.value === 'url') {
        const urlNode = node.nodes?.[0];
        if (!urlNode) return;

        const originalUrl = urlNode.value.replace(/['"]/g, '');

        // Пропускаем data: URLs
        if (originalUrl.startsWith('data:')) return;

        // Пропускаем protocol-relative URLs (//example.com/...)
        if (originalUrl.startsWith('//')) return;

        // Резолвим абсолютный URL
        let absoluteUrl: string;
        try {
          absoluteUrl = new URL(originalUrl, baseUrl).href;
        } catch {
          this.logger.warn('CssRewriter: failed to resolve URL', { originalUrl, baseUrl });
          return;
        }

        // Используем единый CssPathResolver вместо трёх fallback-ей
        let localPath = this.pathResolver.resolve(absoluteUrl, baseUrl, cssPath);

        // Если не нашли по absoluteUrl, пробуем originalUrl для относительных путей
        if (!localPath && originalUrl !== absoluteUrl) {
          localPath = this.pathResolver.resolve(originalUrl, baseUrl, cssPath);
        }

        if (localPath) {
          // Вычисляем путь от CSS файла к ассету
          const webPath = this.makeRelativePath(cssPath, localPath);
          this.logger.info('CssRewriter: URL rewritten', { 
            originalUrl, 
            absoluteUrl, 
            localPath, 
            webPath,
            cssPath 
          });
          // postcss-value-parser ожидает значение без кавычек для url()
          // Парсер сам добавит кавычки при необходимости
          urlNode.value = webPath;
          urlsRewritten++;
        } else {
          this.logger.warn('CssRewriter: local path not found', { 
            originalUrl, 
            absoluteUrl,
            cssPath 
          });
          urlsNotFound++;
        }
      }
    });

    if (urlsRewritten > 0 || urlsNotFound > 0) {
      this.logger.info('CssRewriter: value processed', { 
        urlsRewritten, 
        urlsNotFound,
        cssPath 
      });
    }

    return parsed.toString();
  }

  /**
   * Вычисляет путь от CSS файла к ассету для url()
   *
   * Использует UnifiedPathService для консистентной конвертации путей.
   * По умолчанию возвращает абсолютный путь (с ведущим /), который
   * работает независимо от глубины вложенности CSS файла.
   *
   * @param cssPath - путь к CSS файлу (относительный от outputDir)
   * @param localPath - путь к ассету (относительный от outputDir)
   * @returns WebPath для использования в url()
   */
  private makeRelativePath(cssPath: string, localPath: string): string {
    return UnifiedPathService.toCssUrl(localPath, cssPath);
  }

  /**
   * Fallback на regex для malformed CSS
   */
  private fallbackRewrite(css: string, baseUrl: string, cssPath: string): string {
    return css.replace(
      /url\(\s*["']?(\/[^"')]+?)["']?\s*\)/g,
      (match, urlPath) => {
        try {
          const absolute = new URL(urlPath, baseUrl).href;
          const local = this.registry.getLocalPath(absolute);
          if (local) {
            // Используем UnifiedPathService для консистентности
            const webPath = UnifiedPathService.toCssUrl(local, cssPath);
            return `url("${webPath}")`;
          }
          return match;
        } catch {
          return match;
        }
      }
    );
  }
}
