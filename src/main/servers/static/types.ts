/**
 * Static Handler Types
 *
 * SOLID: Interface Segregation - отдельные интерфейсы для конфигурации и результата
 * Позволяет легко заменить реализацию на sirv/serve-handler в будущем.
 */

import type { IncomingMessage, ServerResponse } from 'http';

/**
 * Опции для статического handler
 */
export interface StaticHandlerOptions {
  /** Режим разработки (включает логирование, отключает агрессивное кэширование) */
  dev?: boolean;
  /** Генерировать ETag */
  etag?: boolean;
  /** Генерировать Last-Modified */
  lastModified?: boolean;
  /** Поддержка Range запросов (для видео/аудио) */
  range?: boolean;
  /** Максимальный возраст кэша в секундах (0 = отключено) */
  maxAge?: number;
  /** Кастомные заголовки */
  setHeaders?: (res: ServerResponse, pathname: string, stat: FileStats) => void;
  /** Logger для вывода (опционально) */
  logger?: StaticHandlerLogger | undefined;
}

/**
 * Минимальный интерфейс logger для static handler
 */
export interface StaticHandlerLogger {
  debug?: (message: string, meta?: Record<string, unknown>) => void;
  info?: (message: string, meta?: Record<string, unknown>) => void;
  warn?: (message: string, meta?: Record<string, unknown>) => void;
  error?: (message: string, error?: Error) => void;
}

/**
 * Информация о файле для setHeaders callback
 */
export interface FileStats {
  size: number;
  mtime: Date;
  isFile: boolean;
  isDirectory: boolean;
}

/**
 * HTTP request handler function type
 */
export type HttpRequestHandler = (
  req: IncomingMessage,
  res: ServerResponse
) => void | Promise<void>;

/**
 * Интерфейс для фабрики static handlers
 *
 * SOLID: Dependency Inversion - потребители зависят от интерфейса, не реализации
 */
export interface IStaticHandlerFactory {
  /**
   * Создаёт handler для обслуживания статических файлов
   *
   * @param root - корневая директория для статических файлов
   * @param options - опции конфигурации
   * @returns HTTP request handler
   */
  create(root: string, options?: StaticHandlerOptions): HttpRequestHandler;
}
