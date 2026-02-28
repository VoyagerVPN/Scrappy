/**
 * UnifiedPathService - Единая точка конвертации путей
 *
 * Фундаментальное решение проблемы резолвинга путей:
 * - Single Source of Truth: Registry хранит только RelativePath
 * - Single Conversion Point: этот сервис - единственное место конвертации
 * - Context-Aware: знает текущую страницу для корректного резолвинга
 *
 * Принципы:
 * 1. Всегда использовать абсолютные web-пути (с ведущим /)
 * 2. Работает на любой глубине вложенности страниц
 * 3. Branded types для type-safety
 */

import type { RelativePath, WebPath, AbsolutePath } from './PathNormalizationService';
import { PathNormalizationService } from './PathNormalizationService';

/**
 * Контекст для резолвинга путей
 */
export interface PathContext {
  /** Корневая директория вывода */
  readonly outputDir: AbsolutePath;
  /** Текущая страница (для вычисления относительных путей) */
  readonly currentPage: WebPath;
}

/**
 * Опции конвертации путей
 */
export interface PathConversionOptions {
  /** Использовать абсолютные пути от корня (рекомендуется) */
  readonly useAbsolutePaths?: boolean;
  /** Добавить ведущий слэш */
  readonly addLeadingSlash?: boolean;
}

/**
 * UnifiedPathService - единая точка конвертации путей
 *
 * ВАЖНО: Это ЕДИНСТВЕННЫЙ сервис, который должен конвертировать пути
 * из внутреннего формата (RelativePath) в web-формат (WebPath).
 *
 * Все остальные компоненты должны использовать этот сервис.
 */
export class UnifiedPathService {
  private static readonly DEFAULT_OPTIONS: PathConversionOptions = {
    useAbsolutePaths: true,
    addLeadingSlash: true,
  };

  /**
   * Конвертирует RelativePath в WebPath для использования в HTML/CSS
   *
   * Это ЕДИНСТВЕННЫЙ метод, который должен использоваться для конвертации
   * путей при записи в HTML, CSS, JS файлы.
   *
   * @param localPath - относительный путь от outputDir (из Registry)
   * @param _context - контекст (зарезервирован для будущих расширений)
   * @param options - опции конвертации
   * @returns WebPath для использования в href, src, url()
   *
   * @example
   * // Результат всегда начинается с / - работает на любой странице
   * toWebPath('_external/cdn.com/font.woff2')
   * // => '/_external/cdn.com/font.woff2'
   */
  static toWebPath(
    localPath: RelativePath | string,
    _context?: PathContext,
    options: PathConversionOptions = UnifiedPathService.DEFAULT_OPTIONS,
  ): WebPath {
    // Нормализуем к web-формату
    let normalized = PathNormalizationService.normalizeForWeb(localPath);

    // Если опция useAbsolutePaths (по умолчанию true) - добавляем ведущий /
    if (options.useAbsolutePaths !== false && !normalized.startsWith('/')) {
      normalized = `/${normalized}` as WebPath;
    }

    return normalized;
  }

  /**
   * Конвертирует RelativePath в путь для CSS url()
   *
   * Специфика CSS: пути в url() должны быть относительно CSS файла
   * или абсолютными от корня сайта.
   *
   * @param localPath - относительный путь от outputDir
   * @param cssPath - путь к CSS файлу (для вычисления относительного пути)
   * @returns WebPath для использования в url()
   *
   * @example
   * // CSS файл: _external/cdn.com/css/style.css
   * // Шрифт:    _external/cdn.com/font.woff2
   * toCssUrl('_external/cdn.com/font.woff2', '_external/cdn.com/css/style.css')
   * // => '/_external/cdn.com/font.woff2' (абсолютный) или '../font.woff2' (относительный)
   */
  static toCssUrl(
    localPath: RelativePath | string,
    cssPath?: RelativePath | string,
    options: PathConversionOptions = UnifiedPathService.DEFAULT_OPTIONS,
  ): WebPath {
    // По умолчанию используем абсолютные пути - они надёжнее
    if (options.useAbsolutePaths !== false) {
      return UnifiedPathService.toWebPath(localPath, undefined, options);
    }

    // Если нужен относительный путь от CSS файла
    if (cssPath) {
      const relativePath = PathNormalizationService.getRelativePath(cssPath, localPath);
      return relativePath as WebPath;
    }

    // Fallback на абсолютный
    return UnifiedPathService.toWebPath(localPath, undefined, options);
  }

  /**
   * Конвертирует массив RelativePath в WebPath
   */
  static toWebPaths(
    localPaths: readonly (RelativePath | string)[],
    context?: PathContext,
    options?: PathConversionOptions,
  ): WebPath[] {
    return localPaths.map(path => UnifiedPathService.toWebPath(path, context, options));
  }

  /**
   * Проверяет, является ли путь абсолютным web-путём
   */
  static isAbsoluteWebPath(path: string): boolean {
    return path.startsWith('/');
  }

  /**
   * Нормализует путь для хранения в Registry
   *
   * ВАЖНО: Registry должен хранить пути в RelativePath формате
   * (относительно outputDir, без ведущего /)
   */
  static normalizeForStorage(path: string): RelativePath {
    // Убираем ведущий / если есть
    let normalized = path.replace(/^\/+/, '');
    // Нормализуем слеши
    normalized = normalized.replace(/\\/g, '/');
    return normalized as RelativePath;
  }

  /**
   * Вычисляет относительный путь между двумя файлами
   *
   * @param from - исходный файл (например, CSS файл)
   * @param to - целевой файл (например, шрифт)
   * @returns относительный путь (например, '../fonts/font.woff2')
   */
  static getRelativePathBetween(
    from: RelativePath | string,
    to: RelativePath | string,
  ): WebPath {
    return PathNormalizationService.getRelativePath(from, to) as WebPath;
  }
}

/**
 * Хелпер для быстрого доступа
 */
export const toWebPath = UnifiedPathService.toWebPath;
export const toCssUrl = UnifiedPathService.toCssUrl;
