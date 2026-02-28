/**
 * Интерфейс санитизатора HTML
 *
 * SOLID: Interface Segregation Principle (ISP)
 * Только методы для санитизации
 */

import type { SanitizationResult } from '../types/generation.types';

export interface ISanitizer {
  /**
   * Санитизирует HTML для безопасного рендеринга
   * Удаляет: script теги, inline handlers, javascript: URLs
   *
   * @param html - Сырой HTML для очистки
   * @returns Результат санитизации
   * @throws Error если санитизатор не инициализирован
   */
  sanitize(html: string): SanitizationResult;

  /**
   * Проверяет, содержит ли HTML опасный контент
   *
   * @param html - HTML для проверки
   * @returns true если найден опасный контент
   */
  hasDangerousContent(html: string): boolean;

  /**
   * Проверяет, инициализирован ли санитизатор
   *
   * @returns true если готов к работе
   */
  isInitialized(): boolean;
}
