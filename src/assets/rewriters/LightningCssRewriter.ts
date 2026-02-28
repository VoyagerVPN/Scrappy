/**
 * LightningCssRewriter — высокоскоростной CSS реврайтер
 *
 * Pattern: Strategy (GoF)
 * Principle: Single Responsibility (SOLID)
 *
 * Использует Lightning CSS (Rust-based) для переписывания url() в CSS.
 * Производительность: 100x быстрее PostCSS.
 *
 * Fallback: PostCssRewriter при ошибках native addon.
 */

import type { ICssRewriter, CssRewriteResult, CssRewriteOptions } from './ICssRewriter';
import { CssRewriteError } from './ICssRewriter';
import type { AssetUrlRegistry } from '../AssetUrlRegistry';
import type { ILogger } from '@core/interfaces/ILogger';
import { UnifiedPathService } from '@core/utils/UnifiedPathService';

/**
 * LightningCssRewriter — реализация ICssRewriter через Lightning CSS
 */
export class LightningCssRewriter implements ICssRewriter {
  readonly name = 'lightningcss';

  constructor(
    private readonly registry: AssetUrlRegistry,
    private readonly logger: ILogger,
  ) {}

  /**
   * Переписывает CSS контент через Lightning CSS visitor API
   */
  async rewrite(cssContent: string, options: CssRewriteOptions): Promise<CssRewriteResult> {
    const startTime = Date.now();
    let urlsRewritten = 0;
    const urlsNotFound: string[] = [];

    try {
      // Динамический импорт lightningcss
      const lightningcss = await import('lightningcss');

      // Создаём visitor для URL rewriting
      const urlVisitor = {
        Url: (urlNode: { url: string; loc: unknown }) => {
          const originalUrl = urlNode.url;

          // Пропускаем data: URLs
          if (originalUrl.startsWith('data:')) {
            return undefined;
          }

          // Пропускаем protocol-relative URLs
          if (originalUrl.startsWith('//')) {
            return undefined;
          }

          // Резолвим абсолютный URL
          let absoluteUrl: string;
          try {
            absoluteUrl = new URL(originalUrl, options.baseUrl).href;
          } catch {
            this.logger.warn('LightningCSS: failed to resolve URL', {
              originalUrl,
              baseUrl: options.baseUrl,
            });
            return undefined;
          }

          // Ищем в registry
          const localPath = this.registry.getLocalPath(absoluteUrl);

          if (localPath) {
            const webPath = UnifiedPathService.toCssUrl(localPath, options.cssPath);
            urlsRewritten++;

            if (this.logger.debug) {
              this.logger.debug('LightningCSS: URL rewritten', {
                originalUrl,
                localPath,
                webPath,
              });
            }

            // Возвращаем только url, loc сохраняется автоматически lightningcss
            return { url: webPath } as unknown as undefined;
          } else {
            urlsNotFound.push(originalUrl);
            this.logger.warn('LightningCSS: local path not found', {
              originalUrl,
              absoluteUrl,
            });
            return undefined;
          }
        },
      };

      // Запускаем трансформацию
      const result = lightningcss.transform({
        filename: options.cssPath,
        code: Buffer.from(cssContent),
        minify: options.minify ?? false,
        visitor: urlVisitor,
      });

      const processingTime = Date.now() - startTime;

      this.logger.info('LightningCSS: CSS processed', {
        cssPath: options.cssPath,
        urlsRewritten,
        urlsNotFound: urlsNotFound.length,
        processingTime: `${processingTime}ms`,
      });

      return {
        css: result.code.toString(),
        urlsRewritten,
        urlsNotFound,
        rewriterName: this.name,
        processingTime,
      };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const error = err instanceof Error ? err : new Error(errorMessage);

      this.logger.error('LightningCSS: transformation failed', error);

      // Пробрасываем ошибку для fallback в factory
      throw new CssRewriteError(`LightningCSS failed: ${errorMessage}`, options.cssPath, err);
    }
  }

  /**
   * Синхронное переписывание inline стилей
   *
   * Для коротких inline стилей используем regex (быстрее чем Lightning CSS)
   */
  rewriteInlineStyle(styleContent: string, baseUrl: string): string {
    return styleContent.replace(
      /url\(\s*["']?([^"')]+?)["']?\s*\)/g,
      (match, urlPath) => {
        // Пропускаем data: URLs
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
   * Проверяет доступность Lightning CSS
   */
  async isAvailable(): Promise<boolean> {
    try {
      await import('lightningcss');
      return true;
    } catch {
      this.logger.warn('Lightning CSS not available');
      return false;
    }
  }
}
