/**
 * PostCssRewriter — JavaScript-based CSS реврайтер
 *
 * Pattern: Strategy (GoF)
 * Principle: Single Responsibility (SOLID)
 *
 * Использует PostCSS для переписывания url() в CSS.
 * Работает везде, где доступен JavaScript.
 *
 * Fallback для Lightning CSS при ошибках native addon.
 */

import postcss from 'postcss';
import valueParser from 'postcss-value-parser';
import type { ICssRewriter, CssRewriteResult, CssRewriteOptions } from './ICssRewriter';
import { CssRewriteError } from './ICssRewriter';
import type { AssetUrlRegistry } from '../AssetUrlRegistry';
import type { ILogger } from '@core/interfaces/ILogger';
import { UnifiedPathService } from '@core/utils/UnifiedPathService';

/**
 * PostCssRewriter — реализация ICssRewriter через PostCSS
 */
export class PostCssRewriter implements ICssRewriter {
  readonly name = 'postcss';

  constructor(
    private readonly registry: AssetUrlRegistry,
    private readonly logger: ILogger,
  ) {}

  /**
   * Переписывает CSS контент через PostCSS AST
   */
  async rewrite(cssContent: string, options: CssRewriteOptions): Promise<CssRewriteResult> {
    const startTime = Date.now();
    let urlsRewritten = 0;
    const urlsNotFound: string[] = [];

    try {
      const root = postcss.parse(cssContent, { from: options.cssPath });

      // 1. Обработка @import
      await this.processImports(root, options.baseUrl);

      // 2. Обработка url() в объявлениях
      root.walkDecls((decl) => {
        if (decl.value.includes('url(')) {
          const result = this.rewriteUrlsInValue(decl.value, options);
          urlsRewritten += result.urlsRewritten;
          urlsNotFound.push(...result.urlsNotFound);
          decl.value = result.value;
        }
      });

      // 3. Удаление source map комментариев
      if (options.removeSourceMaps !== false) {
        root.walkComments((comment) => {
          if (comment.text.includes('sourceMappingURL')) {
            comment.remove();
          }
        });
      }

      const css = root.toString();
      const processingTime = Date.now() - startTime;

      this.logger.info('PostCSS: CSS processed', {
        cssPath: options.cssPath,
        urlsRewritten,
        urlsNotFound: urlsNotFound.length,
        processingTime: `${processingTime}ms`,
      });

      return {
        css,
        urlsRewritten,
        urlsNotFound,
        rewriterName: this.name,
        processingTime,
      };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const error = err instanceof Error ? err : new Error(errorMessage);

      this.logger.error('PostCSS: transformation failed', error);

      throw new CssRewriteError(`PostCSS failed: ${errorMessage}`, options.cssPath, err);
    }
  }

  /**
   * Синхронное переписывание inline стилей
   */
  rewriteInlineStyle(styleContent: string, baseUrl: string): string {
    return styleContent.replace(
      /url\(\s*["']?([^"')]+?)["']?\s*\)/g,
      (match, urlPath) => {
        if (urlPath.startsWith('data:')) {
          return match;
        }

        try {
          const absolute = new URL(urlPath, baseUrl).href;
          const local = this.registry.getLocalPath(absolute);
          return local ? `url("${local}")` : match;
        } catch {
          return match;
        }
      },
    );
  }

  /**
   * Проверяет доступность PostCSS
   */
  async isAvailable(): Promise<boolean> {
    return true; // PostCSS всегда доступен в JS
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
    if (!importUrl) {
      return;
    }

    let absoluteUrl: string;
    try {
      absoluteUrl = new URL(importUrl.url, baseUrl).href;
    } catch {
      return;
    }

    const localPath = this.registry.getLocalPath(absoluteUrl);

    if (localPath) {
      rule.params = `${importUrl.quote}${localPath}${importUrl.quote}`;
    }
  }

  /**
   * Извлекает URL из @import params
   */
  private extractUrlFromImport(params: string): { url: string; quote: '"' | "'" } | null {
    const match = params.match(/(?:url\(\s*)?["']([^"']+)["']/);
    if (!match || !match[1]) {
      return null;
    }

    const quote: '"' | "'" = params.includes('"') ? '"' : "'";
    return { url: match[1], quote };
  }

  /**
   * Переписывает url() в значении CSS-свойства
   */
  private rewriteUrlsInValue(
    value: string,
    options: CssRewriteOptions,
  ): { value: string; urlsRewritten: number; urlsNotFound: string[] } {
    const parsed = valueParser(value);
    let urlsRewritten = 0;
    const urlsNotFound: string[] = [];

    parsed.walk((node) => {
      if (node.type === 'function' && node.value === 'url') {
        const urlNode = node.nodes?.[0];
        if (!urlNode) {
          return;
        }

        const originalUrl = urlNode.value.replace(/['"]/g, '');

        // Пропускаем data: URLs
        if (originalUrl.startsWith('data:')) {
          return;
        }

        // Пропускаем protocol-relative URLs
        if (originalUrl.startsWith('//')) {
          return;
        }

        // Резолвим абсолютный URL
        let absoluteUrl: string;
        try {
          absoluteUrl = new URL(originalUrl, options.baseUrl).href;
        } catch {
          this.logger.warn('PostCSS: failed to resolve URL', {
            originalUrl,
            baseUrl: options.baseUrl,
          });
          return;
        }

        // Ищем localPath в registry
        let localPath = this.registry.getLocalPath(absoluteUrl);

        // Fallback для относительных путей
        if (!localPath && originalUrl.startsWith('../')) {
          const cleanPath = originalUrl.replace(/^(?:\.\.\/)+/, '');
          const possiblePaths = [
            `assets/${cleanPath}`,
            `_external/${cleanPath}`,
            cleanPath,
          ];

          for (const possibleLocalPath of possiblePaths) {
            try {
              const possibleAbsoluteUrl = new URL(possibleLocalPath, options.baseUrl).href;
              localPath =
                this.registry.getLocalPath(possibleAbsoluteUrl) ||
                this.registry.getLocalPath(`/${possibleLocalPath}`) ||
                this.registry.getLocalPath(possibleLocalPath);

              if (localPath) {
                break;
              }
            } catch {
              localPath =
                this.registry.getLocalPath(`/${possibleLocalPath}`) ||
                this.registry.getLocalPath(possibleLocalPath);
              if (localPath) {
                break;
              }
            }
          }
        }

        if (localPath) {
          const webPath = UnifiedPathService.toCssUrl(localPath, options.cssPath);
          urlNode.value = webPath;
          urlsRewritten++;

          if (this.logger.debug) {
            this.logger.debug('PostCSS: URL rewritten', {
              originalUrl,
              absoluteUrl,
              localPath,
              webPath,
            });
          }
        } else {
          urlsNotFound.push(originalUrl);
          this.logger.warn('PostCSS: local path not found', {
            originalUrl,
            absoluteUrl,
          });
        }
      }
    });

    return {
      value: parsed.toString(),
      urlsRewritten,
      urlsNotFound,
    };
  }
}
