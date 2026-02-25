/**
 * CSS Analyzer
 * 
 * Извлекает URL из CSS контента для последующего скачивания.
 * 
 * Использует PostCSS для AST-парсинга (надёжнее regex).
 * Поддерживает:
 * - @import url() - рекурсивная обработка
 * - @font-face src - извлечение шрифтов
 * - url() в declarations - background-image, cursor, etc
 * 
 * Согласно анализу kim6.md - аналогично подходу Monolith (cssparser crate).
 */

import postcss from 'postcss';
import valueParser from 'postcss-value-parser';
import type { ILogger } from '@core/interfaces/ILogger';
import { resolveUrl } from '@core/utils';

/**
 * Результат анализа CSS
 */
export interface CssAnalysisResult {
  /** Найденные URL ресурсов (шрифты, изображения) */
  assetUrls: string[];
  /** Найденные URL импортов */
  importUrls: string[];
}

/**
 * CSS Analyzer - извлекает URL из CSS контента
 * 
 * Используется при скачивании CSS для обнаружения вложенных ресурсов.
 */
export class CssAnalyzer {
  /** Защита от circular imports */
  private readonly analyzedUrls = new Set<string>();

  constructor(private readonly logger: ILogger) {}

  /**
   * Анализирует CSS контент и извлекает все URL
   */
  analyze(cssContent: string, cssBaseUrl: string): CssAnalysisResult {
    // Защита от circular imports
    if (this.analyzedUrls.has(cssBaseUrl)) {
      this.logger.warn('Circular CSS import detected', { url: cssBaseUrl });
      return { assetUrls: [], importUrls: [] };
    }
    this.analyzedUrls.add(cssBaseUrl);

    const result: CssAnalysisResult = {
      assetUrls: [],
      importUrls: [],
    };

    try {
      const root = postcss.parse(cssContent);

      // 1. Обработка @import
      root.walkAtRules('import', (rule) => {
        const urls = this.extractUrlsFromImport(rule.params, cssBaseUrl);
        result.importUrls.push(...urls);
      });

      // 2. Обработка @font-face
      root.walkAtRules('font-face', (rule) => {
        rule.walkDecls('src', (decl) => {
          const urls = this.extractUrlsFromFontSrc(decl.value, cssBaseUrl);
          result.assetUrls.push(...urls);
        });
      });

      // 3. Обработка url() в declarations
      root.walkDecls((decl) => {
        if (decl.value.includes('url(')) {
          const urls = this.extractUrlsFromValue(decl.value, cssBaseUrl);
          result.assetUrls.push(...urls);
        }
      });

    } catch (error) {
      this.logger.warn('CSS parse failed, using regex fallback', {
        url: cssBaseUrl,
        error: error instanceof Error ? error.message : String(error),
      });
      
      // Fallback на regex
      const fallbackResult = this.fallbackExtract(cssContent, cssBaseUrl);
      result.assetUrls.push(...fallbackResult.assetUrls);
      result.importUrls.push(...fallbackResult.importUrls);
    }

    return result;
  }

  /**
   * Сбрасывает кеш проанализированных URL (для нового crawling)
   */
  reset(): void {
    this.analyzedUrls.clear();
  }

  /**
   * Извлекает URL из @import params
   */
  private extractUrlsFromImport(params: string, baseUrl: string): string[] {
    const urls: string[] = [];
    const parsed = valueParser(params);

    parsed.walk((node) => {
      if (node.type === 'function' && node.value === 'url') {
        const urlNode = node.nodes?.[0];
        if (urlNode) {
          const url = resolveUrl(urlNode.value, baseUrl);
          if (url) urls.push(url);
        }
      } else if (node.type === 'string') {
        const url = resolveUrl(node.value, baseUrl);
        if (url) urls.push(url);
      }
    });

    return urls;
  }

  /**
   * Извлекает URL из @font-face src
   * Формат: url(font.woff2) format("woff2"), url(font.woff) format("woff")
   */
  private extractUrlsFromFontSrc(value: string, baseUrl: string): string[] {
    const urls: string[] = [];
    const parsed = valueParser(value);

    parsed.walk((node) => {
      if (node.type === 'function' && node.value === 'url') {
        const urlNode = node.nodes?.[0];
        if (urlNode) {
          const url = resolveUrl(urlNode.value, baseUrl);
          if (url) urls.push(url);
        }
      }
    });

    return urls;
  }

  /**
   * Извлекает URL из CSS value (background-image, etc)
   */
  private extractUrlsFromValue(value: string, baseUrl: string): string[] {
    const urls: string[] = [];
    const parsed = valueParser(value);

    parsed.walk((node) => {
      if (node.type === 'function' && node.value === 'url') {
        const urlNode = node.nodes?.[0];
        if (urlNode) {
          const url = resolveUrl(urlNode.value, baseUrl);
          if (url) urls.push(url);
        }
      }
    });

    return urls;
  }

  /**
   * Fallback извлечение через regex (для malformed CSS)
   */
  private fallbackExtract(cssContent: string, baseUrl: string): CssAnalysisResult {
    const result: CssAnalysisResult = {
      assetUrls: [],
      importUrls: [],
    };

    // Извлечение url()
    const urlRegex = /url\(\s*["']?([^"')]+?)["']?\s*\)/g;
    let match;
    while ((match = urlRegex.exec(cssContent)) !== null) {
      if (match[1]) {
        const url = resolveUrl(match[1], baseUrl);
        if (url && !url.endsWith('.css')) {
          result.assetUrls.push(url);
        }
      }
    }

    // Извлечение @import
    const importRegex = /@import\s+(?:url\()?["']([^"')]+)["']\)?/g;
    while ((match = importRegex.exec(cssContent)) !== null) {
      if (match[1]) {
        const url = resolveUrl(match[1], baseUrl);
        if (url) result.importUrls.push(url);
      }
    }

    return result;
  }
}
