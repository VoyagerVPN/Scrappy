/**
 * ScrapedProjectsManager — менеджер заскрапленных проектов (ФАСАД)
 *
 * SOLID: Dependency Inversion Principle (DIP)
 * Координирует работу специализированных модулей через интерфейсы.
 *
 * После рефакторинга (ADR-004):
 * - ProjectScanner — сканирование и метаданные
 * - HtmlToReactConverter — конвертация HTML → React
 * - DesignTokenExtractor — извлечение дизайн-токенов
 * - ProjectFileOps — файловые операции
 *
 * Публичный API сохранён для обратной совместимости.
 */

import { readdir, readFile as fsReadFile } from 'fs/promises';
import { join, resolve } from 'path';
import { existsSync } from 'fs';
import type { ILogger } from '@core/interfaces/ILogger';
import { ProjectBundler } from '@generation/bundlers/ProjectBundler';
import type { ComponentDefinition, GenerationOptions } from '@generation/types';
import { AssetUrlRegistry } from '@assets/AssetUrlRegistry';

import type {
  IProjectScanner,
  IHtmlToReactConverter,
  IDesignTokenExtractor,
  IProjectFileOps,
} from '@shared/interfaces';

import type { ScrapedProject, ConversionResult, ConversionOptions } from '@shared/types/project.types';

/**
 * Создаёт fallback logger если основной не передан
 */
function createFallbackLogger(): ILogger {
  const self = {
    info: (msg: string, meta?: Record<string, unknown>) => console.log('[INFO] ' + msg, meta ?? ''),
    warn: (msg: string, meta?: Record<string, unknown>) => console.log('[WARN] ' + msg, meta ?? ''),
    error: (msg: string, err?: Error) => console.log('[ERROR] ' + msg, err?.message ?? ''),
    progress: () => self,
    on: () => self,
    off: () => self,
  };
  return self as ILogger;
}

/**
 * Максимальное количество строк в компоненте по умолчанию
 */
const DEFAULT_MAX_COMPONENT_LINES = 500;

/**
 * Менеджер заскрапленных проектов — ФАСАД
 *
 * Координирует работу специализированных модулей.
 * Делегирует операции соответствующим сервисам.
 */
export class ScrapedProjectsManager {
  private readonly scrapedDir: string;
  private readonly logger: ILogger | undefined;
  private readonly projectBundler: ProjectBundler;

  // Специализированные сервисы (DI)
  private readonly scanner: IProjectScanner;
  private readonly tokenExtractor: IDesignTokenExtractor;
  private readonly fileOps: IProjectFileOps;

  constructor(
    scrapedDir: string,
    logger?: ILogger,
    scanner?: IProjectScanner,
    _converter?: IHtmlToReactConverter,
    tokenExtractor?: IDesignTokenExtractor,
    fileOps?: IProjectFileOps,
  ) {
    this.scrapedDir = resolve(scrapedDir);
    this.logger = logger;
    const safeLogger = logger ?? createFallbackLogger();

    // DI: принимаем извне или создаём дефолтные реализации
    this.scanner = scanner ?? this.createDefaultScanner(safeLogger);
    // _converter игнорируется — конвертер создаётся динамически с AssetUrlRegistry
    this.tokenExtractor = tokenExtractor ?? this.createDefaultTokenExtractor(safeLogger);
    this.fileOps = fileOps ?? this.createDefaultFileOps(safeLogger);

    this.projectBundler = new ProjectBundler(safeLogger);
  }

  /**
   * Возвращает список всех заскрапленных проектов
   */
  async listProjects(): Promise<ScrapedProject[]> {
    return this.scanner.listProjects();
  }

  /**
   * Получает информацию о конкретном проекте
   */
  async getProjectInfo(projectPath: string): Promise<ScrapedProject | null> {
    return this.scanner.getProjectInfo(projectPath);
  }

  /**
   * Конвертирует HTML проект в React компоненты
   *
   * ВАЖНО: React компоненты сохраняются в отдельную папку {projectId}-react
   * Оригинальная статика НЕ изменяется!
   */
  async convertToReact(
    projectId: string,
    options: ConversionOptions = {},
  ): Promise<ConversionResult> {
    const projectPath = join(this.scrapedDir, projectId);

    if (!existsSync(projectPath)) {
      return {
        success: false,
        componentsCount: 0,
        outputPath: '',
        error: `Project "${projectId}" not found`,
      };
    }

    // Путь к React версии (отдельная папка)
    const reactPath = this.getReactProjectPath(projectId);

    // Проверяем наличие существующей React версии
    if (existsSync(reactPath) && !options.overwrite) {
      const componentsDir = join(reactPath, 'src', 'components');
      const existing = await this.countTsxFiles(componentsDir);
      if (existing > 0) {
        return {
          success: false,
          componentsCount: 0,
          outputPath: '',
          error: `React version already exists with ${existing} components. Use overwrite=true to replace.`,
        };
      }
    }

    try {
      this.logger?.info('Converting project to React', { projectId, options, reactPath });

      // P0.1: Создаём AssetUrlRegistry из manifest для URL rewriting
      const assetUrlRegistry = await this.createAssetUrlRegistryFromManifest(projectPath);

      // P0.1: Создаём конвертер с registry (если есть)
      const converterWithRegistry = await this.createConverterWithRegistry(
        this.logger ?? createFallbackLogger(),
        assetUrlRegistry,
      );

      // 1. Сканируем HTML файлы
      const htmlFiles = await this.findMainHtmlFiles(projectPath);

      if (htmlFiles.length === 0) {
        return {
          success: false,
          componentsCount: 0,
          outputPath: '',
          error: 'No HTML files found to convert',
        };
      }

      // 2. Конвертируем каждый HTML в набор компонентов
      const allComponents: ComponentDefinition[] = [];
      const maxLines = options.maxComponentLines ?? DEFAULT_MAX_COMPONENT_LINES;

      for (const htmlFile of htmlFiles) {
        // P0.1: Используем конвертер с registry
        const pageComponents = await converterWithRegistry.convert(htmlFile, projectPath, maxLines);
        allComponents.push(...pageComponents);
      }

      if (allComponents.length === 0) {
        return {
          success: false,
          componentsCount: 0,
          outputPath: '',
          error: 'Failed to convert any HTML files',
        };
      }

      // 3. Генерируем дизайн-токены
      const tokens = await this.tokenExtractor.extract(projectPath);

      // 4. Создаём бандл проекта
      const genOptions: GenerationOptions = {
        projectName: options.projectName ?? projectId,
        useTailwind: options.useTailwind ?? true,
        useTypeScript: true,
        reactVersion: '^18.2.0',
      };

      const bundle = this.projectBundler.bundle(allComponents, tokens, genOptions);

      // 5. Записываем файлы
      await this.fileOps.writeBundle(reactPath, bundle);

      // 6. Копиру все папки с ассетами (assets/, _external/, external/)
      // P0.2: Расширено с copyExternalAssets для поддержки same-origin ассетов
      await this.fileOps.copyAllAssets(projectPath, reactPath);

      this.logger?.info('Conversion completed', {
        projectId,
        componentsCount: allComponents.length,
        reactPath,
      });

      return {
        success: true,
        componentsCount: allComponents.length,
        outputPath: reactPath,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger?.error('Conversion failed', error instanceof Error ? error : undefined);

      return {
        success: false,
        componentsCount: 0,
        outputPath: '',
        error: errorMessage,
      };
    }
  }

  /**
   * Удаляет проект (только оригинал или только React версию)
   */
  async deleteProject(projectId: string, reactOnly: boolean = false): Promise<boolean> {
    const projectPath = join(this.scrapedDir, projectId);
    const reactPath = this.getReactProjectPath(projectId);

    const pathsToDelete = reactOnly ? [reactPath] : [projectPath, reactPath];

    let deleted = false;
    for (const path of pathsToDelete) {
      const result = await this.fileOps.deleteDirectory(path);
      if (result) {
        deleted = true;
      }
    }

    return deleted;
  }

  // ============================================================================
  // Private Helpers
  // ============================================================================

  /**
   * Возвращает путь к React версии проекта
   */
  private getReactProjectPath(projectId: string): string {
    return join(this.scrapedDir, `${projectId}-react`);
  }

  /**
   * Находит ОСНОВНЫЕ HTML файлы в проекте
   */
  private async findMainHtmlFiles(projectPath: string): Promise<string[]> {
    const files: string[] = [];

    // Проверяем корневой index.html
    const rootIndex = join(projectPath, 'index.html');
    if (existsSync(rootIndex)) {
      files.push(rootIndex);
    }

    // Сканируем подпапки первого уровня для языковых версий
    const entries = await readdir(projectPath, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('.') || entry.name === '_system' || entry.name === '_external') continue;

      const subIndex = join(projectPath, entry.name, 'index.html');
      if (existsSync(subIndex)) {
        files.push(subIndex);
      }
    }

    return files;
  }

  /**
   * Считает .tsx файлы в директории (рекурсивно)
   */
  private async countTsxFiles(dir: string): Promise<number> {
    if (!existsSync(dir)) {
      return 0;
    }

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

  // ============================================================================
  // Factory Methods (для DI)
  // ============================================================================

  /**
   * Создаёт дефолтный сканер проектов
   */
  private createDefaultScanner(logger: ILogger): IProjectScanner {
    // Ленивый импорт для избежания циклических зависимостей
    const { ProjectScanner } = require('./ProjectScanner');
    return new ProjectScanner(this.scrapedDir, logger);
  }

  /**
   * Создаёт дефолтный экстрактор дизайн-токенов
   */
  private createDefaultTokenExtractor(logger: ILogger): IDesignTokenExtractor {
    const { DesignTokenExtractor } = require('./DesignTokenExtractor');
    return new DesignTokenExtractor(logger);
  }

  /**
   * Создаёт дефолтный обработчик файловых операций
   */
  private createDefaultFileOps(logger: ILogger): IProjectFileOps {
    const { ProjectFileOps } = require('./ProjectFileOps');
    return new ProjectFileOps(logger);
  }

  /**
   * P0.1: Создаёт AssetUrlRegistry из manifest.json
   *
   * Загружает URL mappings из _system/manifest.json для последующего
   * переписывания URL в React компонентах.
   */
  private async createAssetUrlRegistryFromManifest(projectPath: string): Promise<AssetUrlRegistry | undefined> {
    const manifestPath = join(projectPath, '_system', 'manifest.json');

    if (!existsSync(manifestPath)) {
      this.logger?.warn('Manifest not found, URL rewriting will be skipped', { manifestPath });
      return undefined;
    }

    try {
      const manifestContent = await fsReadFile(manifestPath, 'utf-8');
      const manifest = JSON.parse(manifestContent) as { mappings?: Record<string, string> };

      if (!manifest.mappings || Object.keys(manifest.mappings).length === 0) {
        this.logger?.warn('Manifest has no mappings', { manifestPath });
        return undefined;
      }

      const registry = new AssetUrlRegistry();

      // Заполняем registry из mappings
      for (const [originalUrl, localPath] of Object.entries(manifest.mappings)) {
        registry.register({
          absoluteUrl: originalUrl,
          originalValue: originalUrl,
          localPath,
          downloaded: true,
          size: 0,
        });
      }

      this.logger?.info('AssetUrlRegistry created from manifest', {
        mappingsCount: registry.size,
        manifestPath,
      });

      return registry;
    } catch (error) {
      this.logger?.warn('Failed to load manifest for URL rewriting', {
        manifestPath,
        error: error instanceof Error ? error.message : String(error),
      });
      return undefined;
    }
  }

  /**
   * P0.1: Создаёт конвертер с AssetUrlRegistry
   */
  private async createConverterWithRegistry(
    logger: ILogger,
    assetUrlRegistry?: AssetUrlRegistry,
  ): Promise<IHtmlToReactConverter> {
    const { HtmlToReactConverter } = require('./HtmlToReactConverter');
    return new HtmlToReactConverter(logger, assetUrlRegistry);
  }
}

// Реэкспорт типов для обратной совместимости
export type { ScrapedProject, ConversionResult, ConversionOptions } from '@shared/types/project.types';
