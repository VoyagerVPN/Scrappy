/**
 * Интерфейс сканера проектов
 *
 * SOLID: Interface Segregation Principle (ISP)
 * Минимальный интерфейс для сканирования проектов
 */

import type { ScrapedProject } from '../types/project.types';

/**
 * Сканер заскрапленных проектов
 */
export interface IProjectScanner {
  /**
   * Возвращает список всех заскрапленных проектов
   */
  listProjects(): Promise<ScrapedProject[]>;

  /**
   * Получает информацию о конкретном проекте
   */
  getProjectInfo(projectPath: string): Promise<ScrapedProject | null>;
}
