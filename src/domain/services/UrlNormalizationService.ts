/**
 * UrlNormalizationService
 *
 * Domain service для нормализации и резолвинга URL.
 * Использует Url value object.
 *
 * SOLID:
 * - SRP: Только нормализация и резолвинг URL
 * - DIP: Зависит от абстракции (Url value object)
 */

import { Url } from '../value-objects/Url';

/**
 * Опции нормализации URL
 */
export interface UrlNormalizeOptions {
  /** Убрать query параметры */
  readonly stripQuery?: boolean;
  /** Убрать hash */
  readonly stripHash?: boolean;
  /** Убрать trailing slash */
  readonly stripTrailingSlash?: boolean;
  /** Нормализовать хост в lowercase */
  readonly lowercaseHost?: boolean;
}

/**
 * Результат резолвинга URL
 */
export interface UrlResolveResult {
  /** Резолвленный URL */
  readonly url: Url;
  /** Является ли URL внешним (другой домен) */
  readonly isExternal: boolean;
  /** Является ли URL валидным HTTP(S) */
  readonly isValidHttp: boolean;
}

/**
 * UrlNormalizationService
 *
 * Domain service для работы с URL.
 */
export class UrlNormalizationService {
  private readonly originDomain: string;

  constructor(baseUrl: string | Url) {
    const url = baseUrl instanceof Url ? baseUrl : new Url(baseUrl);
    this.originDomain = url.hostname;
  }

  /**
   * Нормализует URL
   *
   * @param url - URL для нормализации
   * @param options - Опции нормализации
   * @returns Нормализованный URL
   */
  normalize(url: string | Url, options: UrlNormalizeOptions = {}): Url {
    const urlObj = typeof url === 'string' ? Url.tryParse(url) : url;

    if (!urlObj) {
      throw new Error(`Invalid URL: ${url}`);
    }

    let normalized = urlObj;

    // Убираем query параметры
    if (options.stripQuery && normalized.search) {
      const withoutQuery = normalized.href.split('?')[0];
      if (withoutQuery) {
        normalized = new Url(withoutQuery);
      }
    }

    // Убираем hash
    if (options.stripHash && normalized.href.includes('#')) {
      const withoutHash = normalized.href.split('#')[0];
      if (withoutHash) {
        normalized = new Url(withoutHash);
      }
    }

    return normalized;
  }

  /**
   * Резолвит относительный URL относительно базового
   *
   * @param base - Базовый URL
   * @param relative - Относительный путь
   * @returns Результат резолвинга
   */
  resolve(base: Url, relative: string): UrlResolveResult {
    // Если уже абсолютный URL
    if (Url.isValid(relative)) {
      const absoluteUrl = new Url(relative);
      return {
        url: absoluteUrl,
        isExternal: !this.isSameDomain(absoluteUrl),
        isValidHttp: this.isValidHttp(absoluteUrl),
      };
    }

    // Резолвим относительный путь
    const resolved = base.resolve(relative);

    return {
      url: resolved,
      isExternal: !this.isSameDomain(resolved),
      isValidHttp: this.isValidHttp(resolved),
    };
  }

  /**
   * Проверяет, является ли URL того же домена
   */
  isSameDomain(url: Url): boolean {
    return url.hostname === this.originDomain;
  }

  /**
   * Проверяет, является ли URL поддоменом
   */
  isSubdomain(url: Url): boolean {
    const hostname = url.hostname;

    // Проверяем, заканчивается ли hostname на originDomain
    if (hostname === this.originDomain) {
      return false; // Тот же домен, не поддомен
    }

    return hostname.endsWith(`.${this.originDomain}`);
  }

  /**
   * Проверяет, является ли URL валидным HTTP(S)
   */
  isValidHttp(url: Url): boolean {
    const protocol = url.protocol.toLowerCase();
    return protocol === 'http:' || protocol === 'https:';
  }

  /**
   * Проверяет, совпадает ли origin
   */
  isSameOrigin(url1: Url, url2: Url): boolean {
    return url1.isSameOrigin(url2);
  }

  /**
   * Извлекает путь из URL
   */
  extractPath(url: Url): string {
    return url.pathname;
  }

  /**
   * Проверяет, является ли строка валидным URL
   */
  static isValidUrl(value: string): boolean {
    return Url.isValid(value);
  }

  /**
   * Парсит URL без исключений
   */
  static tryParse(value: string): Url | null {
    return Url.tryParse(value);
  }

  /**
   * Создаёт URL из строки
   */
  static create(value: string): Url {
    return new Url(value);
  }
}
