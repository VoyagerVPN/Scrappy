/**
 * Извлекатель CSS токенов (custom properties)
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Только извлечение CSS переменных
 */

import type { ILogger } from '@core/interfaces/ILogger';
import type { ICssTokenExtractor } from './interfaces';
import type { CssTokens } from './types';
import postcss from 'postcss';

/**
 * Паттерны для категоризации CSS переменных
 */
const TOKEN_PATTERNS: Record<keyof CssTokens, RegExp> = {
  colors: /--(color|bg|text|primary|secondary|accent|border|foreground|background|surface)/i,
  spacing: /--(spacing|space|gap|pad|margin|p-|m-)/i,
  fonts: /--(font|text|type|family)/i,
  radii: /--(radius|border-radius|rounded|corner)/i,
  shadows: /--(shadow|elevation|drop-shadow)/i,
};

export class CssTokenExtractor implements ICssTokenExtractor {
  constructor(private readonly logger: ILogger) {}

  extract(cssContent: string): CssTokens {
    const tokens: CssTokens = {
      colors: {},
      spacing: {},
      fonts: {},
      radii: {},
      shadows: {},
    };

    try {
      const root = postcss.parse(cssContent);

      root.walkDecls((decl) => {
        if (decl.prop.startsWith('--')) {
          const varName = decl.prop;
          const value = decl.value.trim();

          if (!value || value === 'inherit' || value === 'initial') {
            return;
          }

          // Categorize by pattern
          for (const category of Object.keys(TOKEN_PATTERNS) as Array<keyof CssTokens>) {
            const pattern = TOKEN_PATTERNS[category];
            if (pattern.test(varName)) {
              tokens[category][varName] = value;
              break;
            }
          }
        }
      });

      this.logger.info('CSS tokens extracted', {
        colors: Object.keys(tokens.colors).length,
        spacing: Object.keys(tokens.spacing).length,
        fonts: Object.keys(tokens.fonts).length,
      });

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.warn('CSS token extraction failed, using regex fallback', { 
        error: errorMessage
      });
      
      return this.extractWithRegex(cssContent);
    }

    return tokens;
  }

  extractByPattern(cssContent: string, pattern: RegExp): Record<string, string> {
    const result: Record<string, string> = {};

    try {
      const root = postcss.parse(cssContent);

      root.walkDecls((decl) => {
        if (decl.prop.startsWith('--') && pattern.test(decl.prop)) {
          result[decl.prop] = decl.value.trim();
        }
      });
    } catch {
      const regex = new RegExp(`(--${pattern.source})\\s*:\\s*([^;]+)`, 'gi');
      let match;
      while ((match = regex.exec(cssContent)) !== null) {
        if (match[1] && match[2]) {
          result[match[1]] = match[2].trim();
        }
      }
    }

    return result;
  }

  private extractWithRegex(cssContent: string): CssTokens {
    const tokens: CssTokens = {
      colors: {},
      spacing: {},
      fonts: {},
      radii: {},
      shadows: {},
    };

    const varPattern = /(--[\w-]+)\s*:\s*([^;]+);/g;
    let match;

    while ((match = varPattern.exec(cssContent)) !== null) {
      const varName = match[1];
      const value = match[2];

      if (!varName || !value || value === 'inherit' || value === 'initial') {
        continue;
      }

      for (const category of Object.keys(TOKEN_PATTERNS) as Array<keyof CssTokens>) {
        const pattern = TOKEN_PATTERNS[category];
        if (pattern.test(varName)) {
          tokens[category][varName] = value.trim();
          break;
        }
      }
    }

    return tokens;
  }
}
