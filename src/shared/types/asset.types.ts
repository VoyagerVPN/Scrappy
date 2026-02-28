/**
 * Типы ассетов
 */

/**
 * Категория ассета
 */
export type AssetCategory =
  | 'css'
  | 'js'
  | 'images'
  | 'fonts'
  | 'media'
  | 'other';

/**
 * Запись об ассете
 */
export interface AssetEntry {
  /** Оригинальный URL */
  originalUrl: string;
  /** Локальный путь */
  localPath: string;
  /** Content-Type */
  contentType: string;
  /** Размер в байтах */
  size: number;
  /** Флаг скачивания */
  downloaded: boolean;
}

/**
 * Результат скачивания ассета
 */
export interface AssetDownloadResult {
  /** Успешность скачивания */
  success: boolean;
  /** Запись об ассете */
  entry: AssetEntry;
  /** Бинарные данные (при успешном скачивании) */
  buffer?: Buffer;
  /** Ошибка (если есть) */
  error?: Error;
}
