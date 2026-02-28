/**
 * AssetExtractor — извлечение URL ассетов из HTML
 *
 * Pattern: Strategy (GoF) — унифицированный интерфейс для разных парсеров
 * Principle: Single Responsibility (SOLID) — только извлечение ассетов
 *
 * Поддержка:
 * - Cheerio (статический HTML)
 * - Playwright Page (SPA, runtime DOM)
 *
 * ВАЖНО: Возвращает оба представления URL для корректного HTML rewriting:
 * - originalValue: как в HTML ("/static/css/style.css")
 * - absoluteUrl: резолвленный ("https://site.com/static/css/style.css")
 */

import type * as Cheerio from 'cheerio';
import type { Page } from 'playwright';

/**
 * Извлечённый ассет с обоими представлениями URL
 */
export interface ExtractedAsset {
  /** Оригинальное значение в HTML (относительный или абсолютный путь) */
  originalValue: string;
  /** Резолвленный абсолютный URL */
  absoluteUrl: string;
}

/**
 * Категории ассетов
 */
export interface AssetCategories {
  /** CSS файлы */
  css: ExtractedAsset[];
  /** JavaScript файлы */
  js: ExtractedAsset[];
  /** Изображения */
  images: ExtractedAsset[];
  /** Шрифты */
  fonts: ExtractedAsset[];
  /** Preload/Prefetch ресурсы */
  preloads: ExtractedAsset[];
  /** Видео */
  videos: ExtractedAsset[];
}

/**
 * Результат извлечения ассетов
 */
export interface AssetExtractionResult extends AssetCategories {
  /** Все ассеты в одном массиве */
  all: ExtractedAsset[];
}

/**
 * AssetExtractor — извлекает URL ассетов из HTML
 */
export class AssetExtractor {
  /**
   * Извлекает ассеты из Cheerio-парсированного HTML
   */
  static extractFromCheerio($: Cheerio.CheerioAPI, baseUrl: string): AssetExtractionResult {
    const css: ExtractedAsset[] = [];
    const js: ExtractedAsset[] = [];
    const images: ExtractedAsset[] = [];
    const fonts: ExtractedAsset[] = [];
    const preloads: ExtractedAsset[] = [];
    const videos: ExtractedAsset[] = [];

    // CSS
    $('link[rel="stylesheet"]').each((_, element) => {
      const href = $(element).attr('href');
      if (href) {
        const asset = this.resolveAssetUrl(href, baseUrl);
        if (asset) css.push(asset);
      }
    });

    // JavaScript
    $('script[src]').each((_, element) => {
      const src = $(element).attr('src');
      if (src) {
        const asset = this.resolveAssetUrl(src, baseUrl);
        if (asset) js.push(asset);
      }
    });

    // Images (src)
    $('img[src]').each((_, element) => {
      const src = $(element).attr('src');
      if (src && !src.startsWith('data:')) {
        const asset = this.resolveAssetUrl(src, baseUrl);
        if (asset) images.push(asset);
      }
    });

    // Images (srcset)
    $('img[srcset]').each((_, element) => {
      const srcset = $(element).attr('srcset');
      if (srcset) {
        srcset.split(',').forEach((entry) => {
          const url = entry.trim().split(/\s+/)[0];
          if (url && !url.startsWith('data:')) {
            const asset = this.resolveAssetUrl(url, baseUrl);
            if (asset) images.push(asset);
          }
        });
      }
    });

    // Preload/Prefetch
    $('link[rel="preload"], link[rel="prefetch"]').each((_, element) => {
      const href = $(element).attr('href');
      if (href) {
        const asset = this.resolveAssetUrl(href, baseUrl);
        if (asset) preloads.push(asset);
      }
    });

    // Fonts
    $('link[as="font"]').each((_, element) => {
      const href = $(element).attr('href');
      if (href) {
        const asset = this.resolveAssetUrl(href, baseUrl);
        if (asset) fonts.push(asset);
      }
    });

    // Video sources
    $('video[src]').each((_, element) => {
      const src = $(element).attr('src');
      if (src) {
        const asset = this.resolveAssetUrl(src, baseUrl);
        if (asset) videos.push(asset);
      }
    });
    $('video source[src]').each((_, element) => {
      const src = $(element).attr('src');
      if (src) {
        const asset = this.resolveAssetUrl(src, baseUrl);
        if (asset) videos.push(asset);
      }
    });

    return this.buildResult(css, js, images, fonts, preloads, videos);
  }

  /**
   * Извлекает ассеты из Playwright Page (runtime DOM)
   */
  static async extractFromPage(page: Page, baseUrl: string): Promise<AssetExtractionResult> {
    const assets = await page.evaluate((base) => {
      const result = {
        css: [] as ExtractedAsset[],
        js: [] as ExtractedAsset[],
        images: [] as ExtractedAsset[],
        fonts: [] as ExtractedAsset[],
        preloads: [] as ExtractedAsset[],
        videos: [] as ExtractedAsset[],
      };

      // Helper для создания ExtractedAsset
      const createAsset = (originalValue: string): ExtractedAsset | null => {
        try {
          const absoluteUrl = new URL(originalValue, base).href;
          return { originalValue, absoluteUrl };
        } catch {
          return null;
        }
      };

      // CSS
      document.querySelectorAll('link[rel="stylesheet"]').forEach((el) => {
        const href = el.getAttribute('href');
        if (href) {
          const asset = createAsset(href);
          if (asset) result.css.push(asset);
        }
      });

      // JavaScript
      document.querySelectorAll('script[src]').forEach((el) => {
        const src = el.getAttribute('src');
        if (src) {
          const asset = createAsset(src);
          if (asset) result.js.push(asset);
        }
      });

      // Images (src)
      document.querySelectorAll('img[src]').forEach((el) => {
        const src = el.getAttribute('src');
        if (src && !src.startsWith('data:')) {
          const asset = createAsset(src);
          if (asset) result.images.push(asset);
        }
      });

      // Images (srcset)
      document.querySelectorAll('img[srcset]').forEach((el) => {
        const srcset = el.getAttribute('srcset');
        if (srcset) {
          srcset.split(',').forEach((entry) => {
            const url = entry.trim().split(/\s+/)[0];
            if (url && !url.startsWith('data:')) {
              const asset = createAsset(url);
              if (asset) result.images.push(asset);
            }
          });
        }
      });

      // Fonts and preloads
      document.querySelectorAll('link[as="font"], link[rel="preload"], link[rel="prefetch"]').forEach((el) => {
        const href = el.getAttribute('href');
        const rel = el.getAttribute('rel');
        const as = el.getAttribute('as');
        
        if (href) {
          const asset = createAsset(href);
          if (asset) {
            if (as === 'font') {
              result.fonts.push(asset);
            } else if (rel === 'preload' || rel === 'prefetch') {
              result.preloads.push(asset);
            }
          }
        }
      });

      // Video sources
      document.querySelectorAll('video[src]').forEach((el) => {
        const src = el.getAttribute('src');
        if (src) {
          const asset = createAsset(src);
          if (asset) result.videos.push(asset);
        }
      });
      document.querySelectorAll('video source[src]').forEach((el) => {
        const src = el.getAttribute('src');
        if (src) {
          const asset = createAsset(src);
          if (asset) result.videos.push(asset);
        }
      });

      return result;
    }, baseUrl);

    return this.buildResult(
      assets.css,
      assets.js,
      assets.images,
      assets.fonts,
      assets.preloads,
      assets.videos,
    );
  }

  /**
   * Разрешает оригинальный URL в объект с обоими представлениями
   */
  private static resolveAssetUrl(originalValue: string, baseUrl: string): ExtractedAsset | null {
    try {
      const absoluteUrl = new URL(originalValue, baseUrl).href;
      return { originalValue, absoluteUrl };
    } catch {
      return null;
    }
  }

  /**
   * Строит результат с дедупликацией по absoluteUrl
   */
  private static buildResult(
    css: ExtractedAsset[],
    js: ExtractedAsset[],
    images: ExtractedAsset[],
    fonts: ExtractedAsset[],
    preloads: ExtractedAsset[],
    videos: ExtractedAsset[],
  ): AssetExtractionResult {
    // Дедупликация по absoluteUrl, сохраняем первый originalValue
    const dedupe = (assets: ExtractedAsset[]): ExtractedAsset[] => {
      const seen = new Map<string, ExtractedAsset>();
      for (const asset of assets) {
        if (!seen.has(asset.absoluteUrl)) {
          seen.set(asset.absoluteUrl, asset);
        }
      }
      return Array.from(seen.values());
    };

    const dedupedCss = dedupe(css);
    const dedupedJs = dedupe(js);
    const dedupedImages = dedupe(images);
    const dedupedFonts = dedupe(fonts);
    const dedupedPreloads = dedupe(preloads);
    const dedupedVideos = dedupe(videos);

    const all = dedupe([
      ...dedupedCss,
      ...dedupedJs,
      ...dedupedImages,
      ...dedupedFonts,
      ...dedupedPreloads,
      ...dedupedVideos,
    ]);

    return {
      css: dedupedCss,
      js: dedupedJs,
      images: dedupedImages,
      fonts: dedupedFonts,
      preloads: dedupedPreloads,
      videos: dedupedVideos,
      all,
    };
  }
}
