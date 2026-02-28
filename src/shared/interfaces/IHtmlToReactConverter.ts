/**
 * Интерфейс конвертера HTML в React
 *
 * SOLID: Interface Segregation Principle (ISP)
 * Минимальный интерфейс для конвертации HTML
 */

import type { ComponentDefinition } from '../types/generation.types';

/**
 * Конвертер HTML в React компоненты
 */
export interface IHtmlToReactConverter {
  /**
   * Конвертирует HTML файл в набор React компонентов
   *
   * @param htmlPath - путь к HTML файлу
   * @param projectPath - путь к корню проекта
   * @param maxLines - максимальное количество строк в компоненте
   * @returns массив определений компонентов
   */
  convert(htmlPath: string, projectPath: string, maxLines: number): Promise<ComponentDefinition[]>;
}
