/**
 * Интерфейс трансформатора HTML в JSX
 *
 * SOLID: Interface Segregation Principle (ISP)
 * Клиенты зависят только от методов, которые используют
 */

import type { TransformResult } from '../types/generation.types';

export interface IHtmlTransformer {
  /**
   * Трансформирует HTML в JSX
   *
   * @param html - Сырой HTML контент
   * @returns TransformResult с JSX и метаданными
   */
  transform(html: string): TransformResult;

  /**
   * Проверяет, нужна ли трансформация элементу
   *
   * @param html - HTML для проверки
   * @returns true если нужна трансформация
   */
  needsTransformation(html: string): boolean;
}
