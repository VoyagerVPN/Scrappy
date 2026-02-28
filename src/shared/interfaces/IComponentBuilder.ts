/**
 * Интерфейс билдера компонентов
 *
 * SOLID: Interface Segregation Principle (ISP)
 * Только методы для сборки компонентов
 */

import type {
  DetectedComponent,
  DesignTokens,
  ComponentDefinition,
  TransformResult,
} from '../types/generation.types';

export interface IComponentBuilder {
  /**
   * Собирает определение компонента из обнаруженного HTML
   *
   * @param detected - Обнаруженный компонент
   * @param tokens - Дизайн-токены
   * @param transformResult - Результат трансформации HTML
   * @returns Полное определение компонента
   */
  build(
    detected: DetectedComponent,
    tokens: DesignTokens,
    transformResult: TransformResult
  ): ComponentDefinition;
}
