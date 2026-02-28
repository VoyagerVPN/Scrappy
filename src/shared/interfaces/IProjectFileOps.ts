/**
 * Интерфейс файловых операций над проектами
 *
 * SOLID: Interface Segregation Principle (ISP)
 * Минимальный интерфейс для файловых операций
 */

import type { ProjectBundle } from '../types/generation.types';

/**
 * Файловые операции над проектами
 */
export interface IProjectFileOps {
  /**
   * Записывает бандл проекта в файловую систему
   */
  writeBundle(outputPath: string, bundle: ProjectBundle): Promise<void>;

  /**
   * Копирует все папки с ассетами (assets/, _external/, external/)
   * P0.2: Расширено с copyExternalAssets для поддержки same-origin ассетов
   */
  copyAllAssets(sourcePath: string, targetPath: string): Promise<void>;

  /**
   * Удаляет директорию рекурсивно
   */
  deleteDirectory(path: string): Promise<boolean>;
}
