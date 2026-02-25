/**
 * Логирование
 * 
 * Централизованный логгер для всего приложения.
 * Наследует EventEmitter для подписки на события без monkey patching.
 * 
 * Логи сохраняются в {outputDir}/logs/:
 * - main.log — все сообщения
 * - errors.log — только warn и error
 * - performance.log — метрики производительности
 */

import { EventEmitter } from 'events';
import * as fs from 'fs';
import * as path from 'path';
import type { ILogger, LogEvent } from '@core/interfaces/ILogger';

/**
 * Имена файлов логов
 */
const MAIN_LOG_FILENAME = 'main.log';
const ERROR_LOG_FILENAME = 'errors.log';
const PERFORMANCE_LOG_FILENAME = 'performance.log';
const LOGS_DIRNAME = 'logs';

/**
 * Реализация логгера с EventEmitter и сохранением в файлы
 */
export class Logger extends EventEmitter implements ILogger {
  private readonly logsDir: string;
  private readonly mainLogPath: string;
  private readonly errorLogPath: string;
  private readonly performanceLogPath: string;
  private initialized: boolean = false;

  constructor(outputDir?: string) {
    super();
    
    if (outputDir) {
      this.logsDir = path.join(outputDir, LOGS_DIRNAME);
      this.mainLogPath = path.join(this.logsDir, MAIN_LOG_FILENAME);
      this.errorLogPath = path.join(this.logsDir, ERROR_LOG_FILENAME);
      this.performanceLogPath = path.join(this.logsDir, PERFORMANCE_LOG_FILENAME);
      this.ensureLogsDirectory();
    } else {
      this.logsDir = '';
      this.mainLogPath = '';
      this.errorLogPath = '';
      this.performanceLogPath = '';
    }
  }

  /**
   * Создаёт директорию для логов и инициализирует файлы
   */
  private ensureLogsDirectory(): void {
    if (this.initialized || !this.logsDir) return;
    
    try {
      if (!fs.existsSync(this.logsDir)) {
        fs.mkdirSync(this.logsDir, { recursive: true });
      }
      
      const header = `=== Srappy Log Started ${new Date().toISOString()} ===\n`;
      
      if (!fs.existsSync(this.mainLogPath)) {
        fs.writeFileSync(this.mainLogPath, header, 'utf-8');
      }
      
      if (!fs.existsSync(this.errorLogPath)) {
        fs.writeFileSync(this.errorLogPath, header, 'utf-8');
      }

      if (!fs.existsSync(this.performanceLogPath)) {
        fs.writeFileSync(this.performanceLogPath, header, 'utf-8');
      }
      
      this.initialized = true;
    } catch (error) {
      console.error('Failed to create logs directory:', error);
    }
  }

  /**
   * Записывает строку в лог-файл
   */
  private writeToMainLog(content: string): void {
    if (!this.mainLogPath) return;
    
    try {
      this.ensureLogsDirectory();
      fs.appendFileSync(this.mainLogPath, content, 'utf-8');
    } catch {
      // Игнорируем ошибки записи
    }
  }

  /**
   * Записывает строку в файл ошибок
   */
  private writeToErrorLog(content: string): void {
    if (!this.errorLogPath) return;
    
    try {
      this.ensureLogsDirectory();
      fs.appendFileSync(this.errorLogPath, content, 'utf-8');
    } catch {
      // Игнорируем ошибки записи
    }
  }

  /**
   * Записывает строку в файл производительности
   */
  private writeToPerformanceLog(content: string): void {
    if (!this.performanceLogPath) return;
    
    try {
      this.ensureLogsDirectory();
      fs.appendFileSync(this.performanceLogPath, content, 'utf-8');
    } catch {
      // Игнорируем ошибки записи
    }
  }

  /**
   * Эмитит событие логирования и записывает в файлы
   */
  private emitLogEvent(event: LogEvent): void {
    // Эмитим событие для внешних подписчиков
    this.emit('log', event);
    
    // Форматируем строку для файла
    const metaStr = event.meta ? ` ${JSON.stringify(event.meta)}` : '';
    const errorStr = event.error ? `: ${event.error.message}` : '';
    const stackTrace = event.error?.stack ? `\nStack: ${event.error.stack}` : '';
    
    const logLine = `[${event.timestamp.toISOString()}] [${event.level.toUpperCase()}] ${event.message}${errorStr}${metaStr}${stackTrace}\n`;
    
    // Пишем в основной лог
    this.writeToMainLog(logLine);
    
    // Пишем в error log для warn/error
    if (event.level === 'warn' || event.level === 'error') {
      this.writeToErrorLog(logLine);
    }

    // Пишем в performance log для performance уровня
    if (event.level === 'performance') {
      this.writeToPerformanceLog(logLine);
    }
  }

  info(message: string, meta?: Record<string, unknown>): void {
    const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
    console.log(`\x1b[34m[INFO]\x1b[0m ${message}${metaStr}`);
    
    this.emitLogEvent({
      timestamp: new Date(),
      level: 'info',
      message,
      meta,
    } as LogEvent);
  }

  warn(message: string, meta?: Record<string, unknown>): void {
    const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
    console.log(`\x1b[33m[WARN]\x1b[0m ${message}${metaStr}`);
    
    this.emitLogEvent({
      timestamp: new Date(),
      level: 'warn',
      message,
      meta,
    } as LogEvent);
  }

  error(message: string, error?: Error): void {
    const errorStr = error ? `: ${error.message}` : '';
    console.log(`\x1b[31m[ERROR]\x1b[0m ${message}${errorStr}`);
    
    this.emitLogEvent({
      timestamp: new Date(),
      level: 'error',
      message,
      error,
    } as LogEvent);
  }

  progress(current: number, total: number, message: string): void {
    const percent = Math.round((current / total) * 100);
    console.log(`\x1b[36m[${current}/${total} ${percent}%]\x1b[0m ${message}`);
    
    this.emitLogEvent({
      timestamp: new Date(),
      level: 'progress',
      message,
      meta: { current, total, percent },
    } as LogEvent);
  }

  /**
   * Логирование метрик производительности
   * Пишет ТОЛЬКО в performance.log (не в main.log)
   */
  performance(message: string, meta?: Record<string, unknown>): void {
    const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
    const logLine = `[${new Date().toISOString()}] [PERF] ${message}${metaStr}\n`;
    
    this.writeToPerformanceLog(logLine);
    
    // Также эмитим событие для возможных подписчиков
    this.emit('log', {
      timestamp: new Date(),
      level: 'performance',
      message,
      meta,
    } as LogEvent);
  }

  debug(message: string, meta?: Record<string, unknown>): void {
    // Debug не пишем в файлы, только в консоль при разработке
    if (process.env['NODE_ENV'] !== 'production') {
      const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
      console.log(`\x1b[90m[DEBUG]\x1b[0m ${message}${metaStr}`);
    }
  }
}
