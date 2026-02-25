/**
 * Конвертер CSS стилей в JavaScript объекты
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Отвечает только за парсинг CSS в JS объекты
 *
 * Используется для:
 * - Inline styles → style prop
 * - CSS custom properties → CSS variables
 */

import type { ILogger } from '@core/interfaces';

/**
 * Результат конвертации стилей
 */
export interface StyleConversionResult {
  /** JavaScript объект со стилями */
  object: Record<string, string>;
  /** CSS custom properties (если есть) */
  cssVariables: Record<string, string>;
  /** Были ли преобразования */
  wasConverted: boolean;
}

/**
 * Конвертер CSS стилей в JavaScript объекты
 */
export class StyleToObjectConverter {
  /**
   * CSS свойства, которые являются custom properties
   */
  private static readonly CSS_VAR_PATTERN = /^--/;

  constructor(_logger: ILogger) {
    // Logger reserved for future use (debugging, metrics)
  }

  /**
   * Конвертирует CSS строку в JavaScript объект
   *
   * @param cssString - CSS строка (напр. "color: red; font-size: 14px")
   * @returns Объект со стилями
   */
  convert(cssString: string): StyleConversionResult {
    const object: Record<string, string> = {};
    const cssVariables: Record<string, string> = {};
    let wasConverted = false;

    if (!cssString || cssString.trim() === '') {
      return { object, cssVariables, wasConverted };
    }

    // Разбиваем на декларации
    const declarations = this.splitDeclarations(cssString);

    for (const declaration of declarations) {
      const parsed = this.parseDeclaration(declaration);
      if (!parsed) continue;

      const { property, value } = parsed;

      // CSS custom properties (--var-name)
      if (StyleToObjectConverter.CSS_VAR_PATTERN.test(property)) {
        cssVariables[property] = value;
        wasConverted = true;
        continue;
      }

      // kebab-case → camelCase
      const camelProperty = this.toCamelCase(property);
      object[camelProperty] = value;
      wasConverted = true;
    }

    return { object, cssVariables, wasConverted };
  }

  /**
   * Конвертирует CSS объект в inline строку
   *
   * @param obj - Объект стилей
   * @returns CSS строка
   */
  toCssString(obj: Record<string, string>): string {
    return Object.entries(obj)
      .map(([key, value]) => {
        const kebabKey = this.toKebabCase(key);
        return `${kebabKey}: ${value}`;
      })
      .join('; ');
  }

  /**
   * Генерирует React style prop строку
   *
   * @param obj - Объект стилей
   * @returns Строка для style prop
   */
  toReactStyleString(obj: Record<string, string>): string {
    const entries = Object.entries(obj);
    if (entries.length === 0) return '{}';

    const content = entries
      .map(([key, value]) => `${key}: '${this.escapeQuotes(value)}'`)
      .join(', ');

    return `{ ${content} }`;
  }

  /**
   * Разбивает CSS строку на отдельные декларации
   */
  private splitDeclarations(cssString: string): string[] {
    const result: string[] = [];
    let current = '';
    let parenCount = 0;

    for (let i = 0; i < cssString.length; i++) {
      const char = cssString[i];

      if (char === '(') parenCount++;
      else if (char === ')') parenCount--;
      else if (char === ';' && parenCount === 0) {
        const trimmed = current.trim();
        if (trimmed) result.push(trimmed);
        current = '';
        continue;
      }

      current += char;
    }

    // Последняя декларация без точки с запятой
    const trimmed = current.trim();
    if (trimmed) result.push(trimmed);

    return result;
  }

  /**
   * Парсит одну CSS декларацию
   */
  private parseDeclaration(declaration: string): { property: string; value: string } | null {
    const colonIndex = declaration.indexOf(':');
    if (colonIndex === -1) return null;

    const property = declaration.substring(0, colonIndex).trim();
    const value = declaration.substring(colonIndex + 1).trim();

    if (!property || !value) return null;

    return { property, value };
  }

  /**
   * kebab-case → camelCase
   */
  private toCamelCase(str: string): string {
    return str.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
  }

  /**
   * camelCase → kebab-case
   */
  private toKebabCase(str: string): string {
    return str.replace(/([A-Z])/g, '-$1').toLowerCase();
  }

  /**
   * Экранирует кавычки в строке
   */
  private escapeQuotes(str: string): string {
    return str.replace(/'/g, "\\'").replace(/"/g, '\\"');
  }
}
