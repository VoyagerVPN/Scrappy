/**
 * Интерфейс извлечения CSS токенов
 *
 * SOLID: Interface Segregation Principle (ISP)
 */

import type { CssTokens } from '../types/analysis.types';

export interface ICssTokenExtractor {
  /**
   * Извлекает CSS custom properties (переменные) из CSS контента
   *
   * @param cssContent - CSS содержимое для анализа
   * @returns CssTokens с извлечёнными переменными по категориям
   */
  extract(cssContent: string): CssTokens;

  /**
   * Извлекает CSS переменные по паттерну
   *
   * @param cssContent - CSS содержимое
   * @param pattern - Regex паттерн для имени переменной
   * @returns Record с переменными, соответствующими паттерну
   */
  extractByPattern(
    cssContent: string,
    pattern: RegExp
  ): Readonly<Record<string, string>>;
}
