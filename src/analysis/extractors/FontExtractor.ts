/**
 * Извлечение шрифтов из HTML и CSS
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Только извлечение информации о шрифтах
 */

import type { IFontExtractor } from '../interfaces';
import type { FontTokens } from '../types';

export class FontExtractor implements IFontExtractor {
  extract(html: string, css: string): FontTokens {
    const headings = this.extractHeadingFont(html, css);
    const body = this.extractBodyFont(html, css);
    
    const result: FontTokens = {};
    if (headings) result.headings = headings;
    if (body) result.body = body;
    
    return result;
  }

  private extractHeadingFont(html: string, css: string): string | undefined {
    const headingMatch = css.match(
      /h[1-6]\s*\{[^}]*font-family\s*:\s*([^;]+)/i
    );
    if (headingMatch && headingMatch[1]) {
      return this.cleanFontFamily(headingMatch[1]);
    }

    const varMatch = css.match(
      /--(?:heading|headline|title)-font[^:]*:\s*([^;]+)/i
    );
    if (varMatch && varMatch[1]) {
      return this.cleanFontFamily(varMatch[1]);
    }

    return this.extractGoogleFont(html, 'heading');
  }

  private extractBodyFont(html: string, css: string): string | undefined {
    const bodyMatch = css.match(
      /body\s*\{[^}]*font-family\s*:\s*([^;]+)/i
    );
    if (bodyMatch && bodyMatch[1]) {
      return this.cleanFontFamily(bodyMatch[1]);
    }

    const rootMatch = css.match(
      /:root\s*\{[^}]*font-family\s*:\s*([^;]+)/i
    );
    if (rootMatch && rootMatch[1]) {
      return this.cleanFontFamily(rootMatch[1]);
    }

    const varMatch = css.match(
      /--(?:body|text|main|default)-font[^:]*:\s*([^;]+)/i
    );
    if (varMatch && varMatch[1]) {
      return this.cleanFontFamily(varMatch[1]);
    }

    return this.extractGoogleFont(html, 'body');
  }

  private cleanFontFamily(value: string): string {
    const noQuotes = value.replace(/["']/g, '');
    const parts = noQuotes.split(',');
    const first = parts[0];
    if (!first) return '';
    return first
      .trim()
      .replace(/!important/i, '')
      .trim();
  }

  private extractGoogleFont(html: string, type: 'heading' | 'body'): string | undefined {
    const linkMatches = html.matchAll(
      /<link[^>]*href=["']([^"']*fonts\.googleapis\.com[^"']*)["']/gi
    );

    const fonts: string[] = [];
    for (const match of linkMatches) {
      const url = match[1];
      if (!url) continue;
      const familyMatch = url.match(/family=([^:&]+)/);
      if (familyMatch && familyMatch[1]) {
        fonts.push(decodeURIComponent(familyMatch[1].replace(/\+/g, ' ')));
      }
    }

    if (fonts.length === 0) return undefined;

    if (type === 'heading' && fonts.length > 1) {
      const displayFont = fonts.find(f => 
        /display|serif|condensed/i.test(f)
      );
      return displayFont ?? fonts[1];
    }

    return fonts[0];
  }
}
