/**
 * Интерфейсы для извлечения брендинга
 *
 * SOLID: Interface Segregation Principle (ISP)
 * Разделённые интерфейсы для каждого типа экстрактора
 */

import type { DesignTokens, ColorTokens, FontTokens, LogoInfo } from '../types/analysis.types';

/**
 * Главный интерфейс извлечения брендинга
 */
export interface IBrandingExtractor {
  /**
   * Извлекает дизайн-токены из HTML и CSS
   *
   * @param html - HTML содержимое страницы
   * @param css - CSS содержимое (объединённое)
   * @param baseUrl - Базовый URL для разрешения путей
   * @returns DesignTokens с извлечёнными значениями
   */
  extract(html: string, css: string, baseUrl: string): DesignTokens;
}

/**
 * Интерфейс извлечения цветов (ISP)
 */
export interface IColorExtractor {
  /**
   * Извлекает цветовую палитру
   */
  extract(html: string, css: string): ColorTokens;
}

/**
 * Интерфейс извлечения шрифтов (ISP)
 */
export interface IFontExtractor {
  /**
   * Извлекает информацию о шрифтах
   */
  extract(html: string, css: string): FontTokens;
}

/**
 * Интерфейс извлечения логотипа (ISP)
 */
export interface ILogoExtractor {
  /**
   * Извлекает информацию о логотипе
   */
  extract(html: string, baseUrl: string): LogoInfo | undefined;
}

/**
 * Интерфейс извлечения названия бренда (ISP)
 */
export interface IBrandNameExtractor {
  /**
   * Извлекает название бренда
   */
  extract(html: string): string | undefined;
}
