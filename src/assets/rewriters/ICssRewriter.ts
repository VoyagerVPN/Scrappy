/**
 * ICssRewriter — интерфейс для переписывания CSS
 *
 * Pattern: Strategy (GoF)
 * Принцип: Interface Segregation (SOLID)
 *
 * Реализации:
 * - LightningCssRewriter: высокоскоростной Rust-based парсер
 * - PostCssRewriter: JavaScript-based парсер (fallback)
 */

import type { AssetUrlRegistry } from '../AssetUrlRegistry';
import type { ILogger } from '@core/interfaces/ILogger';

/**
 * Результат переписывания CSS
 */
export interface CssRewriteResult {
  /** Переписанный CSS */
  css: string;
  /** Количество переписанных URL */
  urlsRewritten: number;
  /** URL которые не удалось найти в registry */
  urlsNotFound: string[];
  /** Имя использованного реврайтера */
  rewriterName: string;
  /** Время обработки (ms) */
  processingTime?: number;
}

/**
 * Опции для переписывания CSS
 */
export interface CssRewriteOptions {
  /** Базовый URL оригинального CSS файла */
  baseUrl: string;
  /** Путь к CSS файлу относительно outputDir */
  cssPath: string;
  /** Минифицировать результат */
  minify?: boolean;
  /** Удалять source map комментарии */
  removeSourceMaps?: boolean;
}

/**
 * Интерфейс для переписывания CSS
 *
 * SOLID: Single Responsibility — только переписывание CSS
 */
export interface ICssRewriter {
  /** Имя реврайтера (для логирования) */
  readonly name: string;

  /**
   * Переписывает CSS контент
   *
   * @param cssContent - исходный CSS
   * @param options - опции переписывания
   * @returns результат с переписанным CSS и статистикой
   */
  rewrite(cssContent: string, options: CssRewriteOptions): Promise<CssRewriteResult>;

  /**
   * Синхронное переписывание inline стилей
   *
   * Используется для style="" атрибутов в HTML.
   *
   * @param styleContent - содержимое style атрибута
   * @param baseUrl - базовый URL для резолвинга
   * @returns переписанный стиль
   */
  rewriteInlineStyle(styleContent: string, baseUrl: string): string;

  /**
   * Проверяет доступность реврайтера
   *
   * @returns true если реврайтер может быть использован
   */
  isAvailable?(): Promise<boolean>;
}

/**
 * Фабрика для создания CSS реврайтеров
 */
export interface ICssRewriterFactory {
  /**
   * Создаёт реврайтер по типу
   *
   * @param type - тип реврайтера ('lightning' | 'postcss' | 'auto')
   * @returns экземпляр реврайтера
   */
  create(type?: CssRewriterType): Promise<ICssRewriter>;
}

/**
 * Тип CSS реврайтера
 */
export type CssRewriterType = 'lightning' | 'postcss' | 'auto';

/**
 * Зависимости для создания реврайтера
 */
export interface CssRewriterDependencies {
  registry: AssetUrlRegistry;
  logger: ILogger;
  outputDir: string;
}

/**
 * Кастомная ошибка для CSS реврайтинга
 *
 * Содержит дополнительный контекст (cssPath) для диагностики
 */
export class CssRewriteError extends Error {
  readonly cssPath: string;

  constructor(message: string, cssPath: string, cause?: unknown) {
    super(message);
    this.name = 'CssRewriteError';
    this.cssPath = cssPath;
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}
