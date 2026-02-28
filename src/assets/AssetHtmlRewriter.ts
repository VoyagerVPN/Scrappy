/**
 * Asset HTML Rewriter
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Переписывает URL в HTML на локальные пути.
 * 
 * Вынесено из AssetUrlRegistry.ts для уменьшения God Score.
 */

import { escapeRegex } from '@core/utils/regex';
import { UnifiedPathService } from '@core/utils/UnifiedPathService';
import type { AssetUrlEntry } from './AssetUrlRegistry';

/**
 * Интерфейс для получения локального пути по URL
 */
export interface UrlPathResolver {
  getLocalPath(url: string): string | undefined;
  getAllEntries(): IterableIterator<AssetUrlEntry>;
}

/**
 * Asset HTML Rewriter - переписывает URL в HTML
 * 
 * Функциональность:
 * - Замена оригинальных URL на локальные пути
 * - Обработка query params URL
 * - Переписывание inline styles (background: url())
 * - Переписывание внутренних навигационных ссылок
 * - Удаление security атрибутов (integrity, crossorigin, nonce)
 */
export class AssetHtmlRewriter {
  constructor(
    private readonly resolver: UrlPathResolver,
    private readonly baseDomain?: string,
  ) {}

  /**
   * Переписывает URL в HTML строке
   * 
   * Заменяет все вхождения оригинальных URL на локальные пути.
   * Работает с href, src, srcset атрибутами и inline styles.
   * 
   * Поддерживает URL с query params:
   * - /image.jpg?v=1 → localPath
   * - /image.jpg?v=2 → тот же localPath
   * 
   * Удаляет security атрибуты (integrity, crossorigin, nonce)
   */
  rewriteHtml(html: string, pageUrl?: string): string {
    let result = html;

    // 1. Переписываем зарегистрированные assets
    for (const entry of this.resolver.getAllEntries()) {
      result = this.rewriteEntryUrls(result, entry);
    }

    // 2. Обработка URL с query params
    result = this.rewriteQueryParamsUrls(result);

    // 3. Обработка inline styles: style="background: url(/assets/bg.jpg)"
    if (pageUrl) {
      result = this.rewriteInlineStyles(result, pageUrl);
    }

    // 4. Переписываем внутренние навигационные ссылки
    result = this.rewriteInternalNavigationLinks(result, pageUrl);

    // 5. Удаляем security атрибуты
    result = this.cleanupSecurityAttributes(result);

    return result;
  }

  /**
   * Переписывает URL для одной записи
   */
  private rewriteEntryUrls(html: string, entry: AssetUrlEntry): string {
    let result = html;

    const escapedOriginal = escapeRegex(entry.originalValue);
    const escapedAbsolute = escapeRegex(entry.absoluteUrl);
    const webPath = UnifiedPathService.toWebPath(entry.localPath);

    // Двойные кавычки
    result = result.replace(
      new RegExp(`"${escapedOriginal}"`, 'g'),
      `"${webPath}"`,
    );
    result = result.replace(
      new RegExp(`"${escapedAbsolute}"`, 'g'),
      `"${webPath}"`,
    );

    // Одинарные кавычки
    result = result.replace(
      new RegExp(`'${escapedOriginal}'`, 'g'),
      `'${webPath}'`,
    );
    result = result.replace(
      new RegExp(`'${escapedAbsolute}'`, 'g'),
      `'${webPath}'`,
    );

    return result;
  }

  /**
   * Переписывает URL с query params через normalized matching
   */
  private rewriteQueryParamsUrls(html: string): string {
    return html.replace(
      /(?:(?:src|href)=["'])([^"'\s]+\?[^"'\s]+)(?:["'])/gi,
      (match, urlWithPath: string) => {
        const localPath = this.resolver.getLocalPath(urlWithPath);
        if (localPath) {
          const quote = match.includes('"') ? '"' : "'";
          const attr = match.toLowerCase().includes('src=') ? 'src' : 'href';
          return `${attr}=${quote}${localPath}${quote}`;
        }
        return match;
      }
    );
  }

  /**
   * Переписывает url() в inline styles
   */
  private rewriteInlineStyles(html: string, pageUrl: string): string {
    return html.replace(
      /style="([^"]*)"/gi,
      (_match: string, styleContent: string) => {
        const rewritten = styleContent.replace(
          /url\(\s*["']?([^"')]+?)["']?\s*\)/gi,
          (urlMatch: string, urlPath: string) => {
            // Пропускаем data: URLs
            if (urlPath.startsWith('data:')) return urlMatch;

            try {
              const absolute = new URL(urlPath, pageUrl).href;
              const local = this.resolver.getLocalPath(absolute);
              return local ? `url("${local}")` : urlMatch;
            } catch {
              return urlMatch;
            }
          }
        );
        return `style="${rewritten}"`;
      }
    );
  }

  /**
   * Переписывает внутренние навигационные ссылки
   * 
   * Превращает абсолютные URL в относительные:
   * - href="https://domain.com/page" → href="/page/"
   */
  private rewriteInternalNavigationLinks(html: string, pageUrl?: string): string {
    if (!pageUrl && !this.baseDomain) return html;

    const domain = this.baseDomain ?? this.extractDomain(pageUrl);
    if (!domain) return html;

    const linkPattern = new RegExp(
      `(href|action)=["']https?://${escapeRegex(domain)}(/[^"']*)?["']`,
      'gi'
    );

    return html.replace(linkPattern, (match, attr, path) => {
      if (!path || path === '/') {
        return `${attr}="/"`;
      }

      // Проверяем, не является ли это ссылкой на файл
      const hasExtension = /\.[a-z0-9]{2,4}$/i.test(path.split('?')[0] || '');
      if (hasExtension) {
        return match;
      }

      const normalizedPath = path.endsWith('/') ? path : `${path}/`;
      return `${attr}="${normalizedPath}"`;
    });
  }

  /**
   * Удаляет security атрибуты из HTML
   */
  private cleanupSecurityAttributes(html: string): string {
    let result = html;

    // Удаляем integrity="..."
    result = result.replace(/\s+integrity\s*=\s*["'][^"']*["']/gi, '');

    // Удаляем crossorigin="..."
    result = result.replace(/\s+crossorigin\s*=\s*["'][^"']*["']/gi, '');

    // Удаляем пустой crossorigin
    result = result.replace(/\s+crossorigin(?=\s|>|\/)/gi, '');

    // Удаляем nonce="..."
    result = result.replace(/\s+nonce\s*=\s*["'][^"']*["']/gi, '');

    return result;
  }

  /**
   * Извлекает домен из URL
   */
  private extractDomain(pageUrl?: string): string | null {
    if (!pageUrl) return null;
    try {
      return new URL(pageUrl).hostname;
    } catch {
      return null;
    }
  }
}
