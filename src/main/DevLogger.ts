/**
 * Dev Logger
 *
 * SOLID: Single Responsibility Principle
 * Обёртка для development логирования с ILogger интерфейсом.
 * Позволяет использовать console.log через унифицированный интерфейс.
 */

import type { ILogger } from '@core/interfaces/ILogger';

/**
 * Опции для DevLogger
 */
export interface DevLoggerOptions {
  /** Префикс для всех сообщений */
  prefix: string;
  /** Включить debug логирование */
  enableDebug?: boolean;
  /** Включить timestamps */
  showTimestamp?: boolean;
}

/**
 * Создаёт development logger с префиксом
 *
 * @param options - опции конфигурации
 * @returns ILogger implementation
 */
export function createDevLogger(options: DevLoggerOptions | string): ILogger {
  const opts = typeof options === 'string' ? { prefix: options } : options;
  const { prefix, enableDebug = false, showTimestamp = false } = opts;

  const formatMessage = (level: string, message: string): string => {
    const timestamp = showTimestamp ? `[${new Date().toISOString()}] ` : '';
    return `${timestamp}[${prefix}] [${level}] ${message}`;
  };

  const self: ILogger = {
    info(message: string, meta?: Record<string, unknown>): void {
      const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
      console.log(`\x1b[34m${formatMessage('INFO', message)}\x1b[0m${metaStr}`);
    },

    warn(message: string, meta?: Record<string, unknown>): void {
      const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
      console.log(`\x1b[33m${formatMessage('WARN', message)}\x1b[0m${metaStr}`);
    },

    error(message: string, error?: Error): void {
      const errorStr = error ? `: ${error.message}` : '';
      console.log(`\x1b[31m${formatMessage('ERROR', message)}\x1b[0m${errorStr}`);
    },

    progress(_current: number, _total: number, _message: string): void {
      // Progress not implemented for dev logger
    },

    on(): ILogger {
      return self;
    },

    off(): ILogger {
      return self;
    },

    debug(message: string, meta?: Record<string, unknown>): void {
      if (!enableDebug) return;
      const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
      console.log(`\x1b[90m${formatMessage('DEBUG', message)}\x1b[0m${metaStr}`);
    },
  };

  return self;
}

/**
 * Глобальный dev logger для main process
 */
export const mainLogger = createDevLogger({
  prefix: 'Main',
  enableDebug: process.env['NODE_ENV'] !== 'production',
});
