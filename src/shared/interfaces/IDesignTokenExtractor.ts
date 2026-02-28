/**
 * Интерфейс экстрактора дизайн-токенов
 *
 * SOLID: Interface Segregation Principle (ISP)
 * Минимальный интерфейс для извлечения дизайн-токенов
 */

import type { DesignTokens } from '../types/analysis.types';

/**
 * Экстрактор дизайн-токенов из проекта
 */
export interface IDesignTokenExtractor {
  /**
   * Извлекает дизайн-токены из проекта
   *
   * @param projectPath - путь к корню проекта
   * @returns дизайн-токены (цвета, шрифты, etc.)
   */
  extract(projectPath: string): Promise<DesignTokens>;
}
