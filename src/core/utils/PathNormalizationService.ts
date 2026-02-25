/**
 * Сервис нормализации путей
 *
 * Централизованная обработка всех путей в проекте.
 * Устраняет дублирование и обеспечивает консистентность между компонентами.
 *
 * Поддерживаемые типы путей:
 * - AbsolutePath: полный путь в файловой системе (D:\Project\assets\file.css)
 * - RelativePath: относительный путь от output директории (assets/css/file.css)
 * - UrlPath: URL-строка (https://site.com/assets/file.css)
 * - WebPath: путь для web (assets/file.css)
 */

import path from 'path';

/**
 * Типы путей
 */
export type AbsolutePath = string & { readonly __brand: 'AbsolutePath' };
export type RelativePath = string & { readonly __brand: 'RelativePath' };
export type UrlPath = string & { readonly __brand: 'UrlPath' };
export type WebPath = string & { readonly __brand: 'WebPath' };

/**
 * Опции нормализации
 */
export interface NormalizeOptions {
  /** Убрать query параметры */
  stripQuery?: boolean;
  /** Убрать hash */
  stripHash?: boolean;
  /** Добавить ведущий слэш */
  addLeadingSlash?: boolean;
  /** Убрать ведущий слэш */
  removeLeadingSlash?: boolean;
  /** Нормализовать для Windows */
  forWindows?: boolean;
}

/**
 * Сервис нормализации путей
 */
export class PathNormalizationService {
  /**
   * Нормализует путь для файловой системы
   * - Заменяет проблемные символы
   * - Нормализует слеши
   * - Ограничивает длину сегментов
   */
  static normalizeForFileSystem(inputPath: string): string {
    return inputPath
      // Заменяем проблемные символы на безопасные
      .replace(/[<>:"|?*]/g, '_')
      // Заменяем @ на _at_ (npm packages: package@1.0.0)
      .replace(/@/g, '_at_')
      // Нормализуем слеши
      .split(/[/\\]/)
      // Ограничиваем длину сегментов (Windows limit ~255)
      .map(segment => segment.length > 200 ? segment.slice(0, 200) : segment)
      // ВАЖНО: Всегда используем '/' вместо path.sep
      // Это обеспечивает консистентность путей для HTML/CSS/JS
      // Windows FS корректно обрабатывает оба разделителя
      .join('/');
  }

  /**
   * Нормализует путь для web (URL-style)
   * - Всегда forward slashes
   * - Без trailing slash
   */
  static normalizeForWeb(inputPath: string, options: NormalizeOptions = {}): WebPath {
    let normalized = inputPath
      .replace(/\\/g, '/')
      .replace(/\/+/g, '/');

    if (options.stripQuery && normalized.includes('?')) {
      const parts = normalized.split('?');
      normalized = parts[0] ?? normalized;
    }

    if (options.stripHash && normalized.includes('#')) {
      const parts = normalized.split('#');
      normalized = parts[0] ?? normalized;
    }

    if (options.addLeadingSlash && !normalized.startsWith('/')) {
      normalized = '/' + normalized;
    }

    if (options.removeLeadingSlash && normalized.startsWith('/')) {
      normalized = normalized.slice(1);
    }

    // Убираем trailing slash
    normalized = normalized.replace(/\/$/, '');

    return normalized as WebPath;
  }

  /**
   * Конвертирует относительный путь в абсолютный
   */
  static toAbsolute(relativePath: RelativePath, baseDir: string): AbsolutePath {
    const normalized = path.resolve(baseDir, relativePath);
    return normalized as AbsolutePath;
  }

  /**
   * Конвертирует абсолютный путь в относительный
   */
  static toRelative(absolutePath: AbsolutePath, baseDir: string): RelativePath {
    const normalized = path.relative(baseDir, absolutePath) || '.';
    return normalized as RelativePath;
  }

  /**
   * Вычисляет относительный путь от одного файла к другому
   * (для CSS url() rewriting)
   */
  static getRelativePath(fromPath: string, toPath: string): string {
    // Нормализуем пути
    const normalizedFrom = this.normalizeForWeb(fromPath);
    const normalizedTo = this.normalizeForWeb(toPath);

    // Получаем директорию "from"
    const fromDir = normalizedFrom.includes('/')
      ? normalizedFrom.substring(0, normalizedFrom.lastIndexOf('/'))
      : '';

    if (!fromDir) {
      return normalizedTo;
    }

    // Разбиваем на сегменты
    const fromSegments = fromDir.split('/').filter(Boolean);
    const toSegments = normalizedTo.split('/').filter(Boolean);

    // Находим общий префикс
    let commonLength = 0;
    while (
      commonLength < fromSegments.length &&
      commonLength < toSegments.length &&
      fromSegments[commonLength] === toSegments[commonLength]
    ) {
      commonLength++;
    }

    // Строим относительный путь
    const upCount = fromSegments.length - commonLength;
    const downSegments = toSegments.slice(commonLength);

    const result = [
      ...Array(upCount).fill('..'),
      ...downSegments
    ].join('/');

    return result || '.';
  }

  /**
   * Извлекает pathname из URL
   */
  static extractPathname(url: string): string {
    try {
      const urlObj = new URL(url);
      return urlObj.pathname;
    } catch {
      // Если не валидный URL — возвращаем как есть
      return url;
    }
  }

  /**
   * Проверяет, является ли путь абсолютным
   */
  static isAbsolute(inputPath: string): boolean {
    return path.isAbsolute(inputPath);
  }

  /**
   * Проверяет, является ли путь URL
   */
  static isUrl(inputPath: string): boolean {
    try {
      new URL(inputPath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Объединяет сегменты пути
   */
  static join(...segments: string[]): string {
    return path.posix.join(...segments);
  }

  /**
   * Получает директорию из пути
   */
  static dirname(inputPath: string): string {
    return path.dirname(inputPath);
  }

  /**
   * Получает имя файла из пути
   */
  static basename(inputPath: string, ext?: string): string {
    return path.basename(inputPath, ext);
  }

  /**
   * Получает расширение файла
   */
  static extname(inputPath: string): string {
    return path.extname(inputPath);
  }
}

/**
 * Type guard для проверки типа пути
 */
export function isAbsolutePath(value: string): value is AbsolutePath {
  return PathNormalizationService.isAbsolute(value);
}

export function isUrlPath(value: string): value is UrlPath {
  return PathNormalizationService.isUrl(value);
}

/**
 * Фабрика для создания типизированных путей
 */
export const PathFactory = {
  absolute(value: string, baseDir?: string): AbsolutePath {
    if (baseDir && !PathNormalizationService.isAbsolute(value)) {
      return PathNormalizationService.toAbsolute(value as RelativePath, baseDir);
    }
    return value as AbsolutePath;
  },

  relative(value: string): RelativePath {
    return value as RelativePath;
  },

  url(value: string): UrlPath {
    return value as UrlPath;
  },

  web(value: string): WebPath {
    return PathNormalizationService.normalizeForWeb(value);
  }
};
