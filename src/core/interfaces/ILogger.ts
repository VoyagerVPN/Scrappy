/**
 * Интерфейс логирования
 * 
 * Контракт для централизованного логирования во всех слоях приложения.
 * Поддержка подписки на события логов без monkey patching.
 */

/**
 * Событие логирования
 */
export interface LogEvent {
  timestamp: Date;
  level: 'info' | 'warn' | 'error' | 'progress' | 'debug' | 'performance';
  message: string;
  meta?: Record<string, unknown>;
  error?: Error;
}

/**
 * Интерфейс логгера с поддержкой событий
 */
export interface ILogger {
  /**
   * Подписка на события логирования
   */
  on(event: 'log', listener: (event: LogEvent) => void): this;
  
  /**
   * Отписка от событий логирования
   */
  off(event: 'log', listener: (event: LogEvent) => void): this;

  /**
   * Информационное сообщение
   */
  info(message: string, meta?: Record<string, unknown>): void;

  /**
   * Предупреждение
   */
  warn(message: string, meta?: Record<string, unknown>): void;

  /**
   * Ошибка
   */
  error(message: string, error?: Error): void;

  /**
   * Прогресс выполнения
   */
  progress(current: number, total: number, message: string): void;

  /**
   * Отладочное сообщение
   */
  debug?(message: string, meta?: Record<string, unknown>): void;

  /**
   * Метрики производительности (пишет в performance.log)
   */
  performance?(message: string, meta?: Record<string, unknown>): void;
}
