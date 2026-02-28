/**
 * ProjectFileOps — файловые операции над проектами
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Отвечает ТОЛЬКО за файловые операции (запись, копирование).
 *
 * Функции:
 * - Запись бандла проекта в файловую систему
 * - Копирование _external папки с ассетами
 */

import { readdir, readFile, writeFile, mkdir, rm } from 'fs/promises';
import { join, dirname } from 'path';
import { existsSync } from 'fs';
import type { ILogger } from '@core/interfaces/ILogger';
import type { IProjectFileOps } from '@shared/interfaces/IProjectFileOps';
import type { ProjectBundle } from '@generation/types';

/**
 * Файловые операции над проектами
 */
export class ProjectFileOps implements IProjectFileOps {
  constructor(private readonly logger: ILogger | undefined) {}

  /**
   * Записывает бандл проекта в файловую систему
   */
  async writeBundle(outputPath: string, bundle: ProjectBundle): Promise<void> {
    for (const [filePath, content] of bundle.files) {
      const fullPath = join(outputPath, filePath);
      const dir = dirname(fullPath);

      // Создаём директорию если не существует
      if (!existsSync(dir)) {
        await mkdir(dir, { recursive: true });
      }

      await writeFile(fullPath, content, 'utf-8');
    }

    this.logger?.info('Bundle written', {
      outputPath,
      filesCount: bundle.files.size,
      components: bundle.manifest.components.length,
    });
  }

  /**
   * P0.2: Копирует все папки с ассетами в React проект
   * (assets/, _external/, external/)
   */
  async copyAllAssets(sourcePath: string, targetPath: string): Promise<void> {
    const ASSET_DIRS = ['assets', '_external', 'external'];

    for (const dir of ASSET_DIRS) {
      await this.copyDirIfExists(
        join(sourcePath, dir),
        join(targetPath, dir)
      );
    }
  }

  /**
   * Копирует директорию если она существует
   */
  private async copyDirIfExists(src: string, dest: string): Promise<void> {
    if (!existsSync(src)) {
      return;
    }

    try {
    await mkdir(dest, { recursive: true });
    const entries = await readdir(src, { withFileTypes: true });

    for (const entry of entries) {
      const srcPath = join(src, entry.name);
      const destPath = join(dest, entry.name);

      if (entry.isDirectory()) {
        await this.copyDirIfExists(srcPath, destPath);
      } else {
        const content = await readFile(srcPath);
        await writeFile(destPath, content);
      }
    }

    this.logger?.info('Assets directory copied', { src, dest });
  } catch (error) {
    this.logger?.warn('Failed to copy assets directory', {
      src,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

  /**
   * Удаляет директорию рекурсивно
   */
  async deleteDirectory(path: string): Promise<boolean> {
    if (!existsSync(path)) {
      return false;
    }

    try {
      await rm(path, { recursive: true, force: true });
      this.logger?.info('Directory deleted', { path });
      return true;
    } catch (error) {
      this.logger?.error('Failed to delete directory', error instanceof Error ? error : undefined);
      return false;
    }
  }
}
