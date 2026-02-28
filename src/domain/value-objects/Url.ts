/**
 * Url Value Object
 *
 * Immutable представление URL с методами для нормализации и сравнения.
 *
 * SOLID: Single Responsibility Principle
 * Инкапсулирует логику работы с URL.
 */

/**
 * Url Value Object
 *
 * Immutable класс для работы с URL.
 * Предоставляет методы для нормализации, сравнения и резолвинга.
 */
export class Url {
  private readonly _url: URL;
  private readonly _normalized: string;

  constructor(url: string | URL) {
    this._url = typeof url === 'string' ? new URL(url) : url;
    this._normalized = this.normalize(this._url);
  }

  /**
   * Оригинальный URL объект
   */
  get raw(): URL {
    return this._url;
  }

  /**
   * Нормализованная строка URL
   */
  get normalized(): string {
    return this._normalized;
  }

  /**
   * Полный URL как строка
   */
  get href(): string {
    return this._url.href;
  }

  /**
   * Протокол (http, https)
   */
  get protocol(): string {
    return this._url.protocol;
  }

  /**
   * Хост (домен + порт)
   */
  get host(): string {
    return this._url.host;
  }

  /**
   * Домен без порта
   */
  get hostname(): string {
    return this._url.hostname;
  }

  /**
   * Путь
   */
  get pathname(): string {
    return this._url.pathname;
  }

  /**
   * Query string
   */
  get search(): string {
    return this._url.search;
  }

  /**
   * Проверяет, является ли URL абсолютным
   */
  get isAbsolute(): boolean {
    return this._url.protocol === 'http:' || this._url.protocol === 'https:';
  }

  /**
   * Проверяет, совпадает ли origin с другим URL
   */
  isSameOrigin(other: Url): boolean {
    return this.protocol === other.protocol && this.host === other.host;
  }

  /**
   * Резолвит относительный путь относительно этого URL
   */
  resolve(relativePath: string): Url {
    return new Url(new URL(relativePath, this._url));
  }

  /**
   * Сравнение на равенство
   */
  equals(other: Url): boolean {
    return this._normalized === other._normalized;
  }

  /**
   * Строковое представление
   */
  toString(): string {
    return this._url.href;
  }

  /**
   * JSON представление
   */
  toJSON(): string {
    return this._url.href;
  }

  /**
   * Нормализует URL для сравнения
   */
  private normalize(url: URL): string {
    // Убираем trailing slash из пути (кроме корня)
    let pathname = url.pathname;
    if (pathname.length > 1 && pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }

    // Нормализуем host в lowercase
    return `${url.protocol}//${url.host.toLowerCase()}${pathname}${url.search}${url.hash}`;
  }

  /**
   * Создаёт Url из строки (без исключений)
   */
  static tryParse(value: string): Url | null {
    try {
      return new Url(value);
    } catch {
      return null;
    }
  }

  /**
   * Проверяет, является ли строка валидным URL
   */
  static isValid(value: string): boolean {
    try {
      new URL(value);
      return true;
    } catch {
      return false;
    }
  }
}
