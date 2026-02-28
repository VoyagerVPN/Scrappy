/**
 * FilePath Value Object
 *
 * Immutable представление пути к файлу с методами для манипуляции.
 *
 * SOLID: Single Responsibility Principle
 * Инкапсулирует логику работы с путями файлов.
 */

import path from 'path';

/**
 * FilePath Value Object
 *
 * Immutable класс для работы с путями файлов.
 * Предоставляет методы для манипуляции и сравнения путей.
 */
export class FilePath {
  private readonly _normalized: string;
  private readonly _baseDir: string | undefined;

  constructor(filePath: string, baseDir?: string) {
    this._baseDir = baseDir;
    // Нормализуем путь (убираем дублирующиеся слеши, etc)
    this._normalized = this.normalize(filePath);
  }

  /**
   * Нормализованный путь
   */
  get normalized(): string {
    return this._normalized;
  }

  /**
   * Имя файла с расширением
   */
  get basename(): string {
    return path.basename(this._normalized);
  }

  /**
   * Имя файла без расширения
   */
  get name(): string {
    return path.parse(this._normalized).name;
  }

  /**
   * Расширение файла (с точкой)
   */
  get ext(): string {
    return path.extname(this._normalized);
  }

  /**
   * Расширение файла (без точки)
   */
  get extension(): string {
    const ext = this.ext;
    return ext.length > 0 ? ext.slice(1) : '';
  }

  /**
   * Директория файла
   */
  get dirname(): string {
    return path.dirname(this._normalized);
  }

  /**
   * Проверяет, является ли путь абсолютным
   */
  get isAbsolute(): boolean {
    return path.isAbsolute(this._normalized);
  }

  /**
   * Проверяет, является ли путь относительным
   */
  get isRelative(): boolean {
    return !this.isAbsolute;
  }

  /**
   * Изменяет расширение файла
   */
  withExtension(ext: string): FilePath {
    const newExt = ext.startsWith('.') ? ext : `.${ext}`;
    const newPath = this._normalized.replace(/\.[^.]+$/, newExt);
    return new FilePath(newPath, this._baseDir);
  }

  /**
   * Возвращает путь относительно базовой директории
   */
  relativeTo(baseDir?: string): string {
    const base = baseDir ?? this._baseDir;
    if (!base) {
      return this._normalized;
    }
    return path.relative(base, this._normalized);
  }

  /**
   * Присоединяет путь к текущему
   */
  join(...segments: string[]): FilePath {
    return new FilePath(path.join(this._normalized, ...segments), this._baseDir);
  }

  /**
   * Возвращает родительскую директорию
   */
  parent(): FilePath {
    const parent = path.dirname(this._normalized);
    return new FilePath(parent, this._baseDir);
  }

  /**
   * Проверяет, начинается ли путь с указанного префикса
   */
  startsWith(prefix: string): boolean {
    return this._normalized.startsWith(prefix);
  }

  /**
   * Проверяет, заканчивается ли путь указанным суффиксом
   */
  endsWith(suffix: string): boolean {
    return this._normalized.endsWith(suffix);
  }

  /**
   * Сравнение на равенство
   */
  equals(other: FilePath): boolean {
    return this._normalized === other._normalized;
  }

  /**
   * Строковое представление
   */
  toString(): string {
    return this._normalized;
  }

  /**
   * JSON представление
   */
  toJSON(): string {
    return this._normalized;
  }

  /**
   * Нормализует путь
   */
  private normalize(filePath: string): string {
    // Заменяем обратные слеши на прямые (для кроссплатформенности)
    let normalized = filePath.replace(/\\/g, '/');

    // Убираем дублирующиеся слеши (кроме :// в протоколе)
    normalized = normalized.replace(/([^:])\/+/g, '$1/');

    return normalized;
  }

  /**
   * Создаёт FilePath из сегментов
   */
  static join(...segments: string[]): FilePath {
    return new FilePath(path.join(...segments));
  }

  /**
   * Проверяет, имеет ли файл указанное расширение
   */
  static hasExtension(filePath: string, ext: string): boolean {
    const normalizedExt = ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
    return filePath.toLowerCase().endsWith(normalizedExt);
  }
}
