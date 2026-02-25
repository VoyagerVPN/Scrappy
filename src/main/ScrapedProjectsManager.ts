/**
 * ScrapedProjectsManager - менеджер заскрапленных проектов
 *
 * SOLID: Single Responsibility - управление проектами (list, delete, convert)
 *
 * Функции:
 * - Сканирование папки scraped на наличие проектов
 * - Получение информации о проекте (manifest, размер, файлы)
 * - Конвертация HTML → React компоненты (в отдельную папку -react)
 * - Удаление проекта
 *
 * ВАЖНО: React компоненты сохраняются в отдельную папку {projectId}-react
 * Оригинальная статика НЕ изменяется!
 */

import { readdir, stat, readFile, writeFile, rm, mkdir } from 'fs/promises';
import { join, resolve, basename, dirname } from 'path';
import { existsSync } from 'fs';
import type { ILogger } from '@core/interfaces/ILogger';
import { HtmlToJsxConverter, ProjectBundler, HtmlSanitizer } from '@generation/index';
import { SvgToJsxTransformer } from '@generation/transformers/SvgToJsxTransformer';
import type { ComponentDefinition, GenerationOptions, DesignTokens } from '@generation/types';
import { BrandingExtractor, CssTokenExtractor } from '@analysis/index';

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
 * Информация о заскрапленном проекте
 */
export interface ScrapedProject {
  /** Имя проекта (имя папки) */
  id: string;
  /** Полный путь к папке */
  path: string;
  /** Дата создания */
  createdAt: Date;
  /** Размер в байтах */
  size: number;
  /** Количество HTML страниц */
  pagesCount: number;
  /** Количество assets */
  assetsCount: number;
  /** Есть ли сгенерированные React компоненты */
  hasReactComponents: boolean;
  /** Количество React компонентов */
  componentsCount: number;
  /** Базовый URL оригинального сайта */
  baseUrl: string | null;
  /** Путь к React версии (если есть) */
  reactPath: string | null;
}

/**
 * Результат конвертации в React
 */
export interface ConversionResult {
  success: boolean;
  componentsCount: number;
  outputPath: string;
  error?: string;
}

/**
 * Опции конвертации
 */
export interface ConversionOptions {
  /** Использовать Tailwind CSS */
  useTailwind?: boolean;
  /** Имя проекта (по умолчанию - имя папки) */
  projectName?: string;
  /** Перезаписать существующие компоненты */
  overwrite?: boolean;
  /** Максимальное количество строк в одном компоненте */
  maxComponentLines?: number;
}

/**
 * Максимальное количество строк в компоненте по умолчанию
 */
const DEFAULT_MAX_COMPONENT_LINES = 500;

/**
 * Менеджер заскрапленных проектов
 */
export class ScrapedProjectsManager {
  private readonly scrapedDir: string;
  private readonly logger: ILogger | undefined;
  private readonly htmlConverter: HtmlToJsxConverter;
  private readonly svgTransformer: SvgToJsxTransformer;
  private readonly projectBundler: ProjectBundler;
  private readonly htmlSanitizer: HtmlSanitizer;
  private readonly brandingExtractor: BrandingExtractor;
  private readonly cssTokenExtractor: CssTokenExtractor;

  constructor(scrapedDir: string, logger?: ILogger) {
    this.scrapedDir = resolve(scrapedDir);
    this.logger = logger;
    // Создаём converter, bundler, extractor и sanitizer с fallback logger
    const safeLogger = logger ?? createFallbackLogger();
    this.htmlConverter = new HtmlToJsxConverter(safeLogger);
    this.svgTransformer = new SvgToJsxTransformer(safeLogger);
    this.projectBundler = new ProjectBundler(safeLogger);
    this.htmlSanitizer = new HtmlSanitizer(safeLogger);
    this.brandingExtractor = new BrandingExtractor(safeLogger);
    this.cssTokenExtractor = new CssTokenExtractor(safeLogger);
    
    // Инициализируем sanitizer асинхронно
    this.htmlSanitizer.initialize().catch(err => {
      this.logger?.error('Failed to initialize HtmlSanitizer', err instanceof Error ? err : new Error(String(err)));
    });
  }

  /**
   * Возвращает путь к React версии проекта
   * Формат: {projectId}-react (рядом с оригинальной папкой)
   */
  private getReactProjectPath(projectId: string): string {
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

      // 1. Сканируем HTML файлы (только корневые index.html и страницы в подпапках)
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

      for (const htmlFile of htmlFiles) {
        const pageComponents = await this.convertHtmlToComponents(
          htmlFile,
          projectPath,
          options.maxComponentLines ?? DEFAULT_MAX_COMPONENT_LINES,
        );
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
      const tokens = await this.extractDesignTokens(projectPath);

      // 4. Создаём бандл проекта
      const genOptions: GenerationOptions = {
        projectName: options.projectName ?? projectId,
        useTailwind: options.useTailwind ?? true,
        useTypeScript: true,
        reactVersion: '^18.2.0',
      };

      const bundle = this.projectBundler.bundle(allComponents, tokens, genOptions);

      // 5. Записываем файлы в ОТДЕЛЬНУЮ папку -react
      await this.writeBundle(reactPath, bundle);

      // 6. Копируем _external папку с ассетами
      await this.copyExternalAssets(projectPath, reactPath);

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
      if (!existsSync(path)) continue;

      try {
        await rm(path, { recursive: true, force: true });
        this.logger?.info('Deleted', { path, reactOnly });
        deleted = true;
      } catch (error) {
        this.logger?.error('Failed to delete', error instanceof Error ? error : undefined);
      }
    }

    return deleted;
  }

  // ============================================================================
  // Private Helpers
  // ============================================================================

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
   * Находит ОСНОВНЫЕ HTML файлы в проекте
   * (корневой index.html и index.html в подпапках языковых версий)
   */
  private async findMainHtmlFiles(projectPath: string): Promise<string[]> {
    const files: string[] = [];

    // Проверяем корневой index.html
    const rootIndex = join(projectPath, 'index.html');
    if (existsSync(rootIndex)) {
      files.push(rootIndex);
    }

    // Сканируем подпапки первого уровня для языковых версий (ru/, en/, etc.)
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

  /**
   * Конвертирует HTML файл в НЕСКОЛЬКО React компонентов
   *
   * ВАЖНО: Использует section-based splitting вместо regex-based detection,
   * так как regex не работает корректно с вложенными структурами.
   */
  private async convertHtmlToComponents(
    htmlPath: string,
    projectPath: string,
    maxLines: number,
  ): Promise<ComponentDefinition[]> {
    try {
      const htmlContent = await readFile(htmlPath, 'utf-8');

      // Извлекаем только body контент (без head)
      const bodyMatch = htmlContent.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      const bodyContent = bodyMatch?.[1] ?? htmlContent;

      // Генерируем имя страницы из пути
      const relativePath = htmlPath.replace(projectPath, '').replace(/\\/g, '/');
      const pagePrefix = this.pathToPrefix(relativePath);

      // Всегда используем section-based splitting
      // (regex-based detection не работает с вложенными структурами)
      this.logger?.info('Using section-based splitting', { htmlPath });

      return this.splitIntoSections(bodyContent ?? htmlContent, pagePrefix, maxLines);
    } catch (error) {
      this.logger?.error(
        `Failed to convert ${htmlPath}`,
        error instanceof Error ? error : undefined,
      );
      return [];
    }
  }

  /**
   * Валидирует HTML на базовую целостность
   * Проверяет баланс открывающих/закрывающих тегов
   */
  private validateHtml(html: string): boolean {
    // Проверка на оборванные атрибуты (классическая проблема regex)
    const classOpens = (html.match(/class="/gi) || []).length;
    const classCloses = (html.match(/class="[^"]*"/gi) || []).length;
    if (classOpens !== classCloses) {
      return false;
    }

    // Проверка баланса основных тегов
    const tagPairs = ['div', 'section', 'header', 'footer', 'main', 'nav', 'aside', 'article'];
    for (const tag of tagPairs) {
      const openRegex = new RegExp(`<${tag}[^>]*>`, 'gi');
      const closeRegex = new RegExp(`</${tag}>`, 'gi');
      const opens = (html.match(openRegex) || []).length;
      const closes = (html.match(closeRegex) || []).length;
      
      // Для div - строгая проверка (разница не более 1)
      // Для остальных - допустима небольшая разница
      const maxDiff = tag === 'div' ? 1 : 2;
      if (Math.abs(opens - closes) > maxDiff) {
        return false;
      }
    }

    return true;
  }

  /**
   * Разбивает HTML на секции по тегам section, header, footer, main, aside
   *
   * ВАЖНО: Разбиение происходит на уровне HTML, ДО конвертации в JSX!
   * Это гарантирует сохранение структуры и валидность компонентов.
   */
  private splitIntoSections(
    html: string,
    pagePrefix: string,
    maxLines: number,
  ): ComponentDefinition[] {
    const components: ComponentDefinition[] = [];

    // Теги для разбивки
    const sectionTags = ['header', 'section', 'footer', 'main', 'aside', 'nav'];

    // Находим все секции
    const sections: { tag: string; html: string; index: number }[] = [];

    for (const tag of sectionTags) {
      const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'gi');
      let match: RegExpExecArray | null;

      while ((match = regex.exec(html)) !== null) {
        if (match[0]) {
          sections.push({
            tag,
            html: match[0],
            index: match.index,
          });
        }
      }
    }

    // Сортируем по позиции в документе
    sections.sort((a, b) => a.index - b.index);

    // Убираем дубликаты (вложенные секции)
    const uniqueSections = this.removeNestedSections(sections);

    // Конвертируем каждую секцию
    for (let i = 0; i < uniqueSections.length; i++) {
      const section = uniqueSections[i];
      if (!section) continue;

      const componentName = `${pagePrefix}${this.capitalize(section.tag)}${i + 1}`;

      // Сначала проверяем размер HTML (примерная оценка: ~80 символов на строку JSX)
      const estimatedJsxLines = Math.ceil(section.html.length / 80);

      if (estimatedJsxLines > maxLines) {
        // Секция большая - пробуем разбить на подсекции ДО конвертации
        const subComponents = this.splitLargeHtmlSection(
          section.html,
          componentName,
          maxLines,
        );
        components.push(...subComponents);
      } else {
        // Конвертируем всю секцию целиком
        const component = this.convertHtmlToComponent(section.html, componentName);
        if (component) {
          components.push(component);
        }
      }
    }

    // Если секций не найдено - создаём один Main компонент
    if (components.length === 0) {
      const componentName = `${pagePrefix}Main`;
      const component = this.convertHtmlToComponent(html, componentName);
      if (component) {
        components.push(component);
      }
    }

    return components;
  }

  /**
   * Конвертирует HTML в ComponentDefinition (без разбиения)
   * 
   * ВАЖНО: HTML санитизируется ПЕРЕД трансформацией для защиты от XSS
   */
  private convertHtmlToComponent(
    html: string,
    componentName: string,
  ): ComponentDefinition | null {
    // P0: Санитизация HTML для защиты от XSS атак
    let sanitizedHtml = html;
    if (this.htmlSanitizer.isInitialized()) {
      const sanitizationResult = this.htmlSanitizer.sanitize(html);
      sanitizedHtml = sanitizationResult.html;
      
      if (sanitizationResult.wasSanitized) {
        this.logger?.warn(`HTML sanitized for ${componentName}`, {
          removedAttributes: sanitizationResult.removedAttributes
        });
      }
    } else {
      this.logger?.warn('HtmlSanitizer not initialized, skipping sanitization (potential XSS risk)');
    }
    
    const transformResult = this.htmlConverter.transform(sanitizedHtml);
    const jsxWithSvg = this.svgTransformer.transform(transformResult.jsx);

    // Валидация JSX - проверяем что все теги закрыты
    if (!this.validateJsx(jsxWithSvg)) {
      this.logger?.warn(`Generated JSX may be invalid for ${componentName}, skipping`);
      return null;
    }

    // Дополнительная проверка: баланс <> и </>
    const fragmentOpens = (jsxWithSvg.match(/<>/g) || []).length;
    const fragmentCloses = (jsxWithSvg.match(/<\/>/g) || []).length;
    if (fragmentOpens !== fragmentCloses) {
      this.logger?.warn(`Unbalanced fragments in ${componentName}, skipping`);
      return null;
    }

    const jsx = this.wrapInComponent(componentName, jsxWithSvg);

    return {
      name: componentName,
      jsx,
      imports: [{ source: 'react', specifiers: ['React'], isDefault: true }],
      props: [],
      hooks: [],
      path: `src/components/${componentName}.tsx`,
    };
  }

  /**
   * Валидирует JSX на базовые ошибки
   */
  private validateJsx(jsx: string): boolean {
    // Проверка на оборванные className (самая частая проблема)
    const classNameMatches = jsx.match(/className="[^"]*"/g) || [];
    const classNameOpens = jsx.match(/className="/g) || [];
    if (classNameOpens.length !== classNameMatches.length) {
      return false;
    }

    // Проверка баланса основных тегов в JSX - СТРОГАЯ!
    // Разница должна быть = 0 (точное совпадение)
    const tagPairs = ['div', 'section', 'header', 'footer', 'main', 'nav', 'aside', 'article', 'span', 'p', 'a', 'ul', 'ol', 'li'];
    for (const tag of tagPairs) {
      // Открывающие: <div или <div>
      const openRegex = new RegExp(`<${tag}(?:\\s[^>]*)?>`, 'gi');
      // Закрывающие: </div>
      const closeRegex = new RegExp(`</${tag}>`, 'gi');
      const opens = (jsx.match(openRegex) || []).length;
      const closes = (jsx.match(closeRegex) || []).length;
      
      // СТРОГАЯ проверка: opens ДОЛЖНО равняться closes
      if (opens !== closes) {
        return false;
      }
    }

    return true;
  }

  /**
   * Удаляет вложенные секции (оставляет только верхний уровень)
   */
  private removeNestedSections(
    sections: { tag: string; html: string; index: number }[],
  ): { tag: string; html: string; index: number }[] {
    const result: { tag: string; html: string; index: number }[] = [];

    for (const section of sections) {
      const endIndex = section.index + section.html.length;
      
      // Проверяем, не вложена ли эта секция в другую
      const isNested = result.some(existing => {
        const existingEnd = existing.index + existing.html.length;
        return section.index > existing.index && endIndex < existingEnd;
      });

      if (!isNested) {
        // Удаляем секции, которые вложены в текущую
        const toRemove: number[] = [];
        for (let i = 0; i < result.length; i++) {
          const existing = result[i];
          if (!existing) continue;
          
          const existingEnd = existing.index + existing.html.length;
          if (existing.index > section.index && existingEnd < endIndex) {
            toRemove.push(i);
          }
        }
        // Удаляем с конца чтобы не сбить индексы
        for (let i = toRemove.length - 1; i >= 0; i--) {
          const idx = toRemove[i];
          if (idx !== undefined) {
            result.splice(idx, 1);
          }
        }
        
        result.push(section);
      }
    }

    return result;
  }

  /**
   * Разбивает большую HTML секцию на части по div с классами-контейнерами
   *
   * ВАЖНО: Работает с HTML, НЕ с JSX! Разбиение ДО конвертации.
   * Если не удаётся разбить - возвращает один компонент целиком
   * (лучше большой, чем сломанный).
   */
  private splitLargeHtmlSection(
    html: string,
    baseName: string,
    _maxLines: number, // Зарезервировано для будущей валидации размера
  ): ComponentDefinition[] {
    const components: ComponentDefinition[] = [];

    // Ищем div с классами-контейнерами для разбиения
    // ВАЖНО: [\s\S]*? находит ПЕРВЫЙ </div>, что может быть неправильно!
    // Поэтому добавляем валидацию HTML после извлечения.
    const containerPattern = /<div[^>]*class="[^"]*(?:container|wrapper|section|block|row|col|grid)[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;

    const matches: { html: string; index: number }[] = [];
    let match: RegExpExecArray | null;

    while ((match = containerPattern.exec(html)) !== null) {
      if (match[0]) {
        // Валидируем HTML ПЕРЕД добавлением
        if (this.validateHtml(match[0])) {
          matches.push({
            html: match[0],
            index: match.index,
          });
        } else {
          this.logger?.warn(`Invalid container HTML found at index ${match.index}, skipping`);
        }
      }
    }

    // Если нашли контейнеры - разбиваем по ним
    if (matches.length > 0) {
      matches.sort((a, b) => a.index - b.index);

      for (let i = 0; i < matches.length; i++) {
        const containerMatch = matches[i];
        if (!containerMatch) continue;

        const componentName = `${baseName}Part${i + 1}`;
        const component = this.convertHtmlToComponent(containerMatch.html, componentName);
        if (component) {
          components.push(component);
        }
      }
    }

    // Если не удалось разбить - создаём один компонент ЦЕЛИКОМ
    // (не обрезаем! лучше большой, чем сломанный)
    if (components.length === 0) {
      const component = this.convertHtmlToComponent(html, baseName);
      if (component) {
        components.push(component);
      }
    }

    return components;
  }

  /**
   * Преобразует путь файла в префикс для имени компонента
   */
  private pathToPrefix(relativePath: string): string {
    // /ru/index.html -> Ru
    // /index.html -> Main
    const parts = relativePath
      .split('/')
      .filter(p => p && p !== 'index.html' && !p.endsWith('.html'))
      .map(p => p.replace(/[^a-zA-Z0-9]/g, ''));

    const prefix = parts.length > 0 ? parts.map(this.capitalize).join('') : 'Main';
    return prefix;
  }

  /**
   * Делает первую букву заглавной
   */
  private capitalize(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  /**
   * Оборачивает JSX в функциональный компонент
   */
  private wrapInComponent(name: string, jsx: string): string {
    return `export function ${name}() {
  return (
    <>
${jsx.split('\n').map(line => '      ' + line).join('\n')}
    </>
  );
}`;
  }

  /**
   * Извлекает дизайн-токены из проекта
   * 
   * ИНТЕГРИРОВАННЫЙ ПОДХОД: использует BrandingExtractor + CssTokenExtractor
   * вместо упрощённого regex-based extraction.
   */
  private async extractDesignTokens(projectPath: string): Promise<DesignTokens> {
    // Читаем HTML и CSS для анализа
    let htmlContent = '';
    let cssContent = '';
    let baseUrl = '';
    
    try {
      // Находим главный index.html
      const indexPath = join(projectPath, 'index.html');
      if (existsSync(indexPath)) {
        htmlContent = await readFile(indexPath, 'utf-8');
      }
      
      // Собираем весь CSS из найденных файлов
      const cssFiles = await this.findCssFiles(projectPath);
      const cssParts: string[] = [];
      for (const cssFile of cssFiles.slice(0, 10)) { // Ограничиваем 10 файлами
        try {
          const content = await readFile(cssFile, 'utf-8');
          cssParts.push(content);
        } catch {
          // Игнорируем ошибки чтения
        }
      }
      cssContent = cssParts.join('\n');
      
      // Извлекаем baseUrl из manifest
      const manifestPath = join(projectPath, '_system', 'manifest.json');
      if (existsSync(manifestPath)) {
        try {
          const manifestContent = await readFile(manifestPath, 'utf-8');
          const manifest = JSON.parse(manifestContent);
          baseUrl = manifest.baseUrl ?? '';
        } catch {
          // Игнорируем ошибки
        }
      }
    } catch (error) {
      this.logger?.warn('Failed to read project files for token extraction', {
        error: error instanceof Error ? error.message : String(error)
      });
    }
    
    // Используем BrandingExtractor для извлечения брендинга
    const brandingTokens = this.brandingExtractor.extract(htmlContent, cssContent, baseUrl);
    
    // Используем CssTokenExtractor для извлечения CSS переменных
    const cssTokens = this.cssTokenExtractor.extract(cssContent);
    
    // Объединяем результаты с приоритетом CssTokenExtractor для цветов
    const tokens: DesignTokens = {
      colors: {
        // Приоритет: CSS переменные > BrandingExtractor > defaults
        primary: cssTokens.colors['--color-primary'] 
          || cssTokens.colors['--primary']
          || brandingTokens.colors.primary 
          || '#3b82f6',
        secondary: cssTokens.colors['--color-secondary'] 
          || cssTokens.colors['--secondary']
          || brandingTokens.colors.secondary 
          || '#64748b',
        accent: cssTokens.colors['--color-accent'] 
          || cssTokens.colors['--accent']
          || brandingTokens.colors.accent 
          || '#8b5cf6',
        background: cssTokens.colors['--color-background'] 
          || cssTokens.colors['--background']
          || cssTokens.colors['--bg']
          || brandingTokens.colors.background 
          || '#ffffff',
        text: cssTokens.colors['--color-text'] 
          || cssTokens.colors['--text']
          || cssTokens.colors['--foreground']
          || brandingTokens.colors.text 
          || '#1e293b',
      },
      fonts: {
        headings: brandingTokens.fonts.headings 
          || cssTokens.fonts['--font-heading']
          || cssTokens.fonts['--font-headings']
          || 'system-ui, sans-serif',
        body: brandingTokens.fonts.body 
          || cssTokens.fonts['--font-body']
          || 'system-ui, sans-serif',
      },
      colorScheme: brandingTokens.colorScheme,
    };
    
    this.logger?.info('Design tokens extracted', {
      hasPrimary: !!tokens.colors.primary,
      hasFonts: Object.keys(tokens.fonts).length,
      cssVarsCount: Object.keys(cssTokens.colors).length,
    });
    
    return tokens;
  }

  /**
   * Находит CSS файлы в проекте
   */
  private async findCssFiles(projectPath: string): Promise<string[]> {
    const files: string[] = [];

    const scan = async (currentDir: string): Promise<void> => {
      try {
        const entries = await readdir(currentDir, { withFileTypes: true });

        for (const entry of entries) {
          const fullPath = join(currentDir, entry.name);

          if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules') {
            await scan(fullPath);
          } else if (entry.isFile() && entry.name.endsWith('.css')) {
            files.push(fullPath);
          }
        }
      } catch {
        // Игнорируем ошибки
      }
    };

    await scan(projectPath);
    return files;
  }

  /**
   * Копирует папку _external с ассетами в React проект
   */
  private async copyExternalAssets(sourcePath: string, targetPath: string): Promise<void> {
    const sourceExternal = join(sourcePath, '_external');
    const targetExternal = join(targetPath, '_external');

    if (!existsSync(sourceExternal)) {
      return;
    }

    const copyDir = async (src: string, dest: string): Promise<void> => {
      await mkdir(dest, { recursive: true });
      const entries = await readdir(src, { withFileTypes: true });

      for (const entry of entries) {
        const srcPath = join(src, entry.name);
        const destPath = join(dest, entry.name);

        if (entry.isDirectory()) {
          await copyDir(srcPath, destPath);
        } else {
          const content = await readFile(srcPath);
          await writeFile(destPath, content);
        }
      }
    };

    try {
      await copyDir(sourceExternal, targetExternal);
      this.logger?.info('External assets copied', { targetExternal });
    } catch (error) {
      this.logger?.warn('Failed to copy external assets', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Записывает бандл в файловую систему
   */
  private async writeBundle(
    outputPath: string,
    bundle: { manifest: { components: string[] }; files: Map<string, string> },
  ): Promise<void> {
    for (const [filePath, content] of bundle.files) {
      const fullPath = join(outputPath, filePath);
      const dir = dirname(fullPath);

      // Создаём директорию если не существует
      if (!existsSync(dir)) {
        await mkdir(dir, { recursive: true });
      }

      await writeFile(fullPath, content, 'utf-8');
    }
  }
}
