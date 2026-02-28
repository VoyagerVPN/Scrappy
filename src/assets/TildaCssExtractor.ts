/**
 * Tilda CSS Extractor
 * 
 * Извлекает inline CSS стили как fallback для Tilda-сайтов.
 * Tilda генерирует динамические CSS файлы, которые часто возвращают 404.
 * 
 * Решение: извлечь критичные стили из <style> тегов в HTML.
 */

import type { ILogger } from '@core/interfaces/ILogger';

/**
 * Результат извлечения CSS
 */
export interface ExtractedCss {
  /** Извлечённые CSS правила */
  rules: string[];
  /** Общий размер в байтах */
  totalSize: number;
  /** Источники (селекторы) */
  sources: string[];
}

/**
 * Tilda CSS Extractor
 */
export class TildaCssExtractor {
  constructor(private readonly logger: ILogger) {}

  /**
   * Извлекает inline CSS из HTML
   * 
   * @param html - HTML контент страницы
   * @returns извлечённые CSS правила
   */
  extractInlineCss(html: string): ExtractedCss {
    const rules: string[] = [];
    const sources: string[] = [];
    let totalSize = 0;

    // Паттерн 1: <style> теги
    const styleRegex = /<style[^>]*>([\s\S]*?)<\/style>/gi;
    let match;
    
    while ((match = styleRegex.exec(html)) !== null) {
      const cssContent = match[1]?.trim();
      if (cssContent && cssContent.length > 10) {
        rules.push(cssContent);
        totalSize += cssContent.length;
        
        // Извлекаем селекторы для статистики
        const selectors = this.extractSelectors(cssContent);
        sources.push(...selectors);
      }
    }

    // Паттерн 2: style атрибуты (inline styles)
    const inlineStyleRegex = /style="([^"]+)"/gi;
    let inlineCount = 0;
    
    while ((match = inlineStyleRegex.exec(html)) !== null) {
      const styleContent = match[1]?.trim();
      if (styleContent && styleContent.length > 5) {
        inlineCount++;
        totalSize += styleContent.length;
      }
    }

    if (rules.length > 0) {
      this.logger.info('Tilda CSS extracted from HTML', {
        styleBlocks: rules.length,
        inlineStyles: inlineCount,
        totalSize,
        uniqueSelectors: new Set(sources).size
      });
    }

    return {
      rules,
      totalSize,
      sources: [...new Set(sources)] // Уникальные селекторы
    };
  }

  /**
   * Извлекает CSS селекторы из содержимого
   */
  private extractSelectors(cssContent: string): string[] {
    const selectors: string[] = [];
    
    // Паттерн для селекторов: .class, #id, element { ... }
    const selectorRegex = /([.#]?[a-zA-Z_-][a-zA-Z0-9_-]*)\s*\{/g;
    let match;
    
    while ((match = selectorRegex.exec(cssContent)) !== null) {
      if (match[1]) {
        selectors.push(match[1]);
      }
    }
    
    return selectors;
  }

  /**
   * Генерирует CSS файл из извлечённых правил
   */
  generateCssFile(extracted: ExtractedCss, _filename: string): string {
    const header = `/* 
 * Generated Tilda CSS Fallback
 * Source: inline styles extracted from HTML
 * Size: ${extracted.totalSize} bytes
 * Selectors: ${extracted.sources.length}
 */

`;
    
    return header + extracted.rules.join('\n\n');
  }

  /**
   * Проверяет, является ли HTML страницей Tilda
   */
  static isTildaSite(html: string): boolean {
    return html.includes('tilda') ||
           html.includes('tilda.ws') ||
           html.includes('tildacdn.com') ||
           html.includes('static.tildacdn.com');
  }

  /**
   * Извлекает критичные шрифты из CSS
   */
  extractFontDeclarations(cssContent: string): string[] {
    const fonts: string[] = [];
    const fontFaceRegex = /@font-face\s*\{[\s\S]*?\}/gi;
    let match;
    
    while ((match = fontFaceRegex.exec(cssContent)) !== null) {
      if (match[0]) {
        fonts.push(match[0]);
      }
    }
    
    return fonts;
  }
}

/**
 * Создаёт TildaCssExtractor
 */
export function createTildaCssExtractor(logger: ILogger): TildaCssExtractor {
  return new TildaCssExtractor(logger);
}
