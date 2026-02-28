/**
 * ProjectScanner — сканер заскрапленных проектов
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Отвечает ТОЛЬКО за сканирование директорий и получение метаданных.
 *
 * Функции:
 * - Сканирование папки scraped на наличие проектов
 * - Получение информации о проекте (manifest, размер, файлы)
 */

import { readdir, stat, readFile } from 'fs/promises';
import { join, resolve, basename } from 'path';
import { existsSync } from 'fs';
import type { ILogger } from '@core/interfaces/ILogger';
import type { IProjectScanner } from '@shared/interfaces/IProjectScanner';
import type { ScrapedProject } from '@shared/types/project.types';

/**
 * Сканер заскрапленных проектов
 */
export class ProjectScanner implements IProjectScanner {
  constructor(
    private readonly scrapedDir: string,
    private readonly logger: ILogger | undefined,
  ) {}

  /**
   * Возвращает путь к React версии проекта
   */
  getReactProjectPath(projectId: string): string {
    return join(this.scrapedDir, `${projectId}-react`);
  }

  /**
   * Возвращает список всех заскрапленных проектов
   */
  async listProjects(): Promise<ScrapedProject[]> {
    this.logger?.info('Scanning scraped projects...', { dir: this.scrapedDir });

    if (!existsSync(this.scrapedDir)) {
      this.logger?.warn('Scraped directory does not exist');
      return [];
    }

    const entries = await readdir(this.scrapedDir, { withFileTypes: true });
    const projects: ScrapedProject[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('.')) continue;
      // Пропускаем папки с React версиями
      if (entry.name.endsWith('-react')) continue;

      const projectPath = join(this.scrapedDir, entry.name);
      const projectInfo = await this.getProjectInfo(projectPath);

      if (projectInfo) {
        projects.push(projectInfo);
      }
    }

    // Сортируем по дате создания (новые первые)
    projects.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    this.logger?.info(`Found ${projects.length} scraped projects`);
    return projects;
  }

  /**
   * Получает информацию о конкретном проекте
   */
  async getProjectInfo(projectPath: string): Promise<ScrapedProject | null> {
    try {
      const resolvedPath = resolve(projectPath);
      const stats = await stat(resolvedPath);

      if (!stats.isDirectory()) {
        return null;
      }

      const id = basename(resolvedPath);
      const manifestPath = join(resolvedPath, '_system', 'manifest.json');

      let pagesCount = 0;
      let assetsCount = 0;
      let baseUrl: string | null = null;

      // Читаем manifest если есть
      if (existsSync(manifestPath)) {
        try {
          const manifestContent = await readFile(manifestPath, 'utf-8');
          const manifest = JSON.parse(manifestContent);
          pagesCount = manifest.totalPages ?? 0;
          assetsCount = manifest.totalAssets ?? 0;
          baseUrl = manifest.baseUrl ?? null;
        } catch {
          // Игнорируем ошибки парсинга manifest
        }
      }

      // Считаем HTML файлы если manifest нет
      if (pagesCount === 0) {
        pagesCount = await this.countHtmlFiles(resolvedPath);
      }

      // Проверяем наличие React версии в отдельной папке
      const reactPath = this.getReactProjectPath(id);
      const { hasComponents, count } = await this.checkReactComponents(reactPath);

      // Считаем размер директории
      const size = await this.calculateDirectorySize(resolvedPath);

      return {
        id,
        path: resolvedPath,
        createdAt: stats.birthtime,
        size,
        pagesCount,
        assetsCount,
        hasReactComponents: hasComponents,
        componentsCount: count,
        baseUrl,
        reactPath: hasComponents ? reactPath : null,
      };
    } catch (error) {
      this.logger?.error('Failed to get project info', error instanceof Error ? error : undefined);
      return null;
    }
  }

  /**
   * Считает HTML файлы в директории
   */
  private async countHtmlFiles(dir: string): Promise<number> {
    let count = 0;

    const scan = async (currentDir: string): Promise<void> => {
      const entries = await readdir(currentDir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = join(currentDir, entry.name);

        if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== '_system') {
          await scan(fullPath);
        } else if (entry.isFile() && entry.name.endsWith('.html')) {
          count++;
        }
      }
    };

    await scan(dir);
    return count;
  }

  /**
   * Проверяет наличие React компонентов
   */
  private async checkReactComponents(
    reactPath: string,
  ): Promise<{ hasComponents: boolean; count: number }> {
    if (!existsSync(reactPath)) {
      return { hasComponents: false, count: 0 };
    }

    const componentsDir = join(reactPath, 'src', 'components');
    if (!existsSync(componentsDir)) {
      return { hasComponents: false, count: 0 };
    }

    const count = await this.countTsxFiles(componentsDir);
    return { hasComponents: count > 0, count };
  }

  /**
   * Считает .tsx файлы в директории (рекурсивно)
   */
  private async countTsxFiles(dir: string): Promise<number> {
    let count = 0;

    const scan = async (currentDir: string): Promise<void> => {
      try {
        const entries = await readdir(currentDir, { withFileTypes: true });

        for (const entry of entries) {
          const fullPath = join(currentDir, entry.name);

          if (entry.isDirectory()) {
            await scan(fullPath);
          } else if (entry.isFile() && (entry.name.endsWith('.tsx') || entry.name.endsWith('.jsx'))) {
            count++;
          }
        }
      } catch {
        // Директория не существует или нет доступа
      }
    };

    await scan(dir);
    return count;
  }

  /**
   * Вычисляет размер директории
   */
  private async calculateDirectorySize(dir: string): Promise<number> {
    let size = 0;

    const scan = async (currentDir: string): Promise<void> => {
      const entries = await readdir(currentDir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = join(currentDir, entry.name);

        if (entry.isDirectory()) {
          await scan(fullPath);
        } else if (entry.isFile()) {
          const stats = await stat(fullPath);
          size += stats.size;
        }
      }
    };

    try {
      await scan(dir);
    } catch {
      // Игнорируем ошибки
    }

    return size;
  }
}
