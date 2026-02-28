/**
 * LinkExtractor — извлечение ссылок из HTML
 *
 * Pattern: Strategy (GoF) — унифицированный интерфейс для разных парсеров
 * Principle: Single Responsibility (SOLID) — только извлечение ссылок
 *
 * Поддержка:
 * - Cheerio (статический HTML)
 * - Playwright Page (SPA)
 */

import type * as Cheerio from 'cheerio';
import type { Page } from 'playwright';

/**
 * Результат извлечения ссылок
 */
export interface LinkExtractionResult {
  /** Все найденные ссылки */
  all: string[];
  /** Внутренние ссылки (тот же домен) */
  internal: string[];
  /** Внешние ссылки */
  external: string[];
}

/**
 * LinkExtractor — извлекает и фильтрует ссылки из HTML
 */
export class LinkExtractor {
  /**
   * Извлекает ссылки из Cheerio-парсированного HTML
   */
  static extractFromCheerio($: Cheerio.CheerioAPI, baseUrl: string): string[] {
    const links: string[] = [];

    $('a[href]').each((_, element) => {
      const href = $(element).attr('href');
      if (href && this.isValidHref(href)) {
        try {
          const absoluteUrl = new URL(href, baseUrl).href;
          links.push(absoluteUrl);
        } catch {
          // Игнорируем невалидные URL
        }
      }
    });

    return [...new Set(links)];
  }

  /**
   * Извлекает ссылки из Playwright Page (runtime DOM)
   */
  static async extractFromPage(page: Page, baseUrl: string): Promise<string[]> {
    const links = await page.evaluate((base) => {
      const result: string[] = [];

      document.querySelectorAll('a[href]').forEach((el) => {
        const href = el.getAttribute('href');
        if (href && !href.startsWith('#') && !href.startsWith('javascript:') && !href.startsWith('mailto:')) {
          try {
            const absolute = new URL(href, base).href;
            result.push(absolute);
          } catch {
            // Игнорируем невалидные URL
          }
        }
      });

      return result;
    }, baseUrl);

    return [...new Set(links)];
  }

  /**
   * Разделяет ссылки на внутренние и внешние
   */
  static categorizeLinks(links: string[], baseUrl: string): LinkExtractionResult {
    const baseOrigin = this.extractOrigin(baseUrl);

    const internal: string[] = [];
    const external: string[] = [];

    for (const link of links) {
      const linkOrigin = this.extractOrigin(link);
      if (linkOrigin === baseOrigin) {
        internal.push(link);
      } else {
        external.push(link);
      }
    }

    return {
      all: links,
      internal,
      external,
    };
  }

  /**
   * Проверяет валидность href атрибута
   */
  private static isValidHref(href: string): boolean {
    return (
      !href.startsWith('#') &&
      !href.startsWith('javascript:') &&
      !href.startsWith('mailto:') &&
      !href.startsWith('tel:') &&
      !href.startsWith('data:')
    );
  }

  /**
   * Извлекает origin из URL
   */
  private static extractOrigin(url: string): string {
    try {
      return new URL(url).origin;
    } catch {
      return '';
    }
  }
}
