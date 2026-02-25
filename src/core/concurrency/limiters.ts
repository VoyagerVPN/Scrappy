/**
 * Concurrency Limiters
 *
 * Module-level singleton limiters для контроля параллельности.
 * Каждый limiter независим - это предотвращает deadlocks при nested calls.
 *
 * Instance pattern выбран вместо DI для:
 * - Простоты использования (прямой импорт)
 * - Гарантированного singleton поведения
 * - Отсутствия overhead на DI resolution
 *
 * Согласно исследованию best practices:
 * - Разные limiters для разных типов ресурсов
 * - Module-level для гарантии shared state
 */

import pLimit from 'p-limit';
import type { ConcurrencyConfig } from '@core/types/config.types';
import { DEFAULT_CONCURRENCY_CONFIG } from '@core/types/config.types';

/**
 * Limiter type definition
 */
export interface Limiters {
  assetDownload: ReturnType<typeof pLimit>;
  cssParse: ReturnType<typeof pLimit>;
  fileIo: ReturnType<typeof pLimit>;
}

/**
 * Создаёт limiters с заданной конфигурацией
 *
 * @param config - конфигурация конкурентности
 * @returns объект с limiter'ами
 */
export function createLimiters(config: ConcurrencyConfig = DEFAULT_CONCURRENCY_CONFIG): Limiters {
  return {
    assetDownload: pLimit(config.assetDownload),
    cssParse: pLimit(config.cssParse),
    fileIo: pLimit(config.fileIo),
  };
}

/**
 * Limiter для скачивания ассетов (HTTP requests)
 *
 * Значение 8 выбрано как баланс между:
 * - Пропускной способностью (parallel downloads)
 * - Защитой от rate limiting (не перегружаем сервер)
 * - Memory usage (ограничиваем количество Buffer'ов в памяти)
 */
export const ASSET_DOWNLOAD_LIMITER = pLimit(DEFAULT_CONCURRENCY_CONFIG.assetDownload);

/**
 * Limiter для CSS parsing (CPU-bound)
 *
 * Значение 4 выбрано так как:
 * - PostCSS parsing - CPU-intensive операция
 * - Меньше чем downloads, чтобы не блокировать event loop
 */
export const CSS_PARSE_LIMITER = pLimit(DEFAULT_CONCURRENCY_CONFIG.cssParse);

/**
 * Limiter для файловых операций (I/O bound)
 *
 * Значение 6 выбрано для:
 * - Параллельной записи файлов
 * - Избегания file descriptor exhaustion
 */
export const FILE_IO_LIMITER = pLimit(DEFAULT_CONCURRENCY_CONFIG.fileIo);

/**
 * Вспомогательная функция для очистки очереди limiters
 *
 * Вызывается при graceful shutdown или abort сигнале
 */
export function clearAllLimiters(): void {
  ASSET_DOWNLOAD_LIMITER.clearQueue();
  CSS_PARSE_LIMITER.clearQueue();
  FILE_IO_LIMITER.clearQueue();
}

/**
 * Метрики для мониторинга
 */
export function getLimitersStatus(): {
  assetDownload: { active: number; pending: number };
  cssParse: { active: number; pending: number };
  fileIo: { active: number; pending: number };
} {
  return {
    assetDownload: {
      active: ASSET_DOWNLOAD_LIMITER.activeCount,
      pending: ASSET_DOWNLOAD_LIMITER.pendingCount,
    },
    cssParse: {
      active: CSS_PARSE_LIMITER.activeCount,
      pending: CSS_PARSE_LIMITER.pendingCount,
    },
    fileIo: {
      active: FILE_IO_LIMITER.activeCount,
      pending: FILE_IO_LIMITER.pendingCount,
    },
  };
}
