/**
 * HtmlAnalyzer — утилита анализа HTML контента
 *
 * SOLID: Single Responsibility — только анализ HTML
 */

import type { PlatformPatterns, PatternMatchResult } from '../types';

/**
 * Анализатор HTML для детекции платформ
 */
export class HtmlAnalyzer {
  /**
   * Извлекает текстовый контент из HTML (без script, style, комментариев)
   */
  static extractTextContent(html: string): string {
    const text = html
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    return text;
  }

  /**
   * Проверяет HTML по паттернам платформы
   */
  static checkPatterns(html: string, platform: PlatformPatterns): PatternMatchResult {
    const indicators: string[] = [];
    let matchCount = 0;

    // Проверка HTML паттернов
    for (const pattern of platform.htmlPatterns) {
      if (pattern.test(html)) {
        matchCount++;
        indicators.push(`html:${pattern.source.slice(0, 20)}`);
      }
    }

    // Проверка DOM селекторов (упрощённая — по наличию атрибута в строке)
    for (const selector of platform.domSelectors ?? []) {
      const attrMatch = selector.match(/\[([^\]]+)\]/);
      const attrName = attrMatch?.[1];
      if (attrName && html.includes(attrName)) {
        matchCount++;
        indicators.push(`dom:${attrName}`);
      }
    }

    // Проверка window globals (упрощённая)
    for (const global of platform.windowGlobals ?? []) {
      if (html.includes(global)) {
        matchCount++;
        indicators.push(`window:${global}`);
      }
    }

    if (matchCount > 0) {
      const confidence = Math.min(0.95, 0.5 + matchCount * 0.15);
      return { detected: true, confidence, indicators, matchCount };
    }

    return { detected: false, confidence: 0, indicators: [], matchCount: 0 };
  }

  /**
   * Определяет тип контента по признакам в HTML
   */
  static detectContentType(html: string, minContentLength: number): 'spa' | 'static' | 'hybrid' {
    const textContent = this.extractTextContent(html);

    // Пустой контент — признак SPA с JS rendering
    if (textContent.length < minContentLength) {
      return 'spa';
    }

    // Признаки Islands Architecture (Astro)
    if (html.includes('astro-island') || html.includes('data-astro-source')) {
      return 'hybrid';
    }

    return 'static';
  }
}
