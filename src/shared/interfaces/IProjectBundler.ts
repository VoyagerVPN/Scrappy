/**
 * Интерфейс бандлера проекта
 *
 * SOLID: Interface Segregation Principle (ISP)
 * Только методы для создания бандла
 */

import type {
  ComponentDefinition,
  DesignTokens,
  ProjectBundle,
  GenerationOptions,
} from '../types/generation.types';

export interface IProjectBundler {
  /**
   * Создаёт бандл проекта из компонентов
   *
   * @param components - Список определений компонентов
   * @param tokens - Дизайн-токены
   * @param options - Опции генерации
   * @returns Полный бандл проекта
   */
  bundle(
    components: ComponentDefinition[],
    tokens: DesignTokens,
    options: GenerationOptions
  ): ProjectBundle;
}
