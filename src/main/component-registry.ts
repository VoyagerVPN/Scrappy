/**
 * Component Registry - сканирование и отслеживание .tsx компонентов
 *
 * SOLID: Single Responsibility - только работа с файлами компонентов
 */

import { readdir, stat, readFile } from 'fs/promises';
import { join, relative, parse } from 'path';
import type { ILogger } from '@core/interfaces/ILogger';

export interface ComponentInfo {
  /** Имя компонента (PascalCase) */
  name: string;
  /** Относительный путь к файлу */
  path: string;
  /** Полный путь к файлу */
  fullPath: string;
  /** Размер файла в байтах */
  size: number;
  /** Время последней модификации */
  modifiedAt: Date;
  /** Экспортируемые имена из файла */
  exports: string[];
  /** Превью содержимого (первые N строк) */
  preview?: string;
}

export interface ComponentRegistryOptions {
  logger?: ILogger | undefined;
  /** Максимальное количество строк в preview */
  previewLines?: number;
}

/**
 * Registry для сканирования и кеширования информации о компонентах
 */
export class ComponentRegistry {
  private readonly logger: ILogger | undefined;
  private readonly previewLines: number;
  private cache: Map<string, ComponentInfo> = new Map();
  private lastScanTime: number = 0;

  constructor(options: ComponentRegistryOptions = {}) {
    this.logger = options.logger;
    this.previewLines = options.previewLines ?? 20;
  }

  /**
   * Сканирует директорию на наличие .tsx компонентов
   */
  async scanDirectory(rootDir: string): Promise<ComponentInfo[]> {
    this.logger?.info(`Scanning directory for components: ${rootDir}`);
    this.cache.clear();

    const components: ComponentInfo[] = [];

    try {
      await this.scanRecursive(rootDir, rootDir, components);
      this.lastScanTime = Date.now();
      this.logger?.info(`Found ${components.length} components`);
    } catch (error) {
      this.logger?.error('Failed to scan directory', error instanceof Error ? error : undefined);
    }

    return components;
  }

  /**
   * Рекурсивное сканирование директории
   */
  private async scanRecursive(
    currentDir: string,
    rootDir: string,
    components: ComponentInfo[],
  ): Promise<void> {
    const entries = await readdir(currentDir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name);

      if (entry.isDirectory()) {
        // Пропускаем node_modules и скрытые директории
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) {
          continue;
        }
        await this.scanRecursive(fullPath, rootDir, components);
      } else if (entry.isFile() && this.isTsxFile(entry.name)) {
        const info = await this.createComponentInfo(fullPath, rootDir);
        if (info) {
          components.push(info);
          this.cache.set(info.path, info);
        }
      }
    }
  }

  /**
   * Проверяет, является ли файл .tsx компонентом
   */
  private isTsxFile(filename: string): boolean {
    return filename.endsWith('.tsx') && !filename.endsWith('.d.ts');
  }

  /**
   * Создаёт информацию о компоненте
   */
  private async createComponentInfo(
    fullPath: string,
    rootDir: string,
  ): Promise<ComponentInfo | null> {
    try {
      const fileStat = await stat(fullPath);
      const relativePath = relative(rootDir, fullPath);
      const parsed = parse(fullPath);
      const name = this.toPascalCase(parsed.name);

      // Читаем содержимое для извлечения экспортов и превью
      const content = await readFile(fullPath, 'utf-8');
      const exports = this.extractExports(content);
      const preview = this.extractPreview(content);

      const info: ComponentInfo = {
        name,
        path: relativePath,
        fullPath,
        size: fileStat.size,
        modifiedAt: fileStat.mtime,
        exports,
        preview,
      };

      return info;
    } catch (error) {
      this.logger?.error(`Failed to create component info for ${fullPath}`, error instanceof Error ? error : undefined);
      return null;
    }
  }

  /**
   * Извлекает экспортируемые имена из содержимого файла
   */
  private extractExports(content: string): string[] {
    const exports: string[] = [];

    // export function/const/class Name
    const exportFunctionMatch = content.matchAll(/export\s+(?:function|const|class)\s+([A-Z][a-zA-Z0-9]*)/g);
    for (const match of exportFunctionMatch) {
      if (match[1]) exports.push(match[1]);
    }

    // export default function Name
    const exportDefaultMatch = content.match(/export\s+default\s+function\s+([A-Z][a-zA-Z0-9]*)/);
    if (exportDefaultMatch?.[1]) {
      exports.push(exportDefaultMatch[1]);
    }

    // export { Name1, Name2 }
    const exportObjectMatch = content.matchAll(/export\s+\{\s*([^}]+)\s*\}/g);
    for (const match of exportObjectMatch) {
      if (match[1]) {
        const names = match[1].split(',').map(n => n.trim().split(' as ')[0] ?? '').filter(Boolean);
        exports.push(...names.filter(n => n && /^[A-Z]/.test(n)));
      }
    }

    return [...new Set(exports)]; // Уникальные имена
  }

  /**
   * Извлекает превью содержимого
   */
  private extractPreview(content: string): string {
    const lines = content.split('\n').slice(0, this.previewLines);
    return lines.join('\n');
  }

  /**
   * Конвертирует имя файла в PascalCase
   */
  private toPascalCase(name: string): string {
    return name
      .split(/[-_]/)
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join('');
  }

  /**
   * Возвращает закешированную информацию о компоненте
   */
  getComponent(relativePath: string): ComponentInfo | undefined {
    return this.cache.get(relativePath);
  }

  /**
   * Возвращает все закешированные компоненты
   */
  getAllComponents(): ComponentInfo[] {
    return Array.from(this.cache.values());
  }

  /**
   * Возвращает время последнего сканирования
   */
  getLastScanTime(): number {
    return this.lastScanTime;
  }

  /**
   * Очищает кеш
   */
  clearCache(): void {
    this.cache.clear();
    this.lastScanTime = 0;
  }
}
