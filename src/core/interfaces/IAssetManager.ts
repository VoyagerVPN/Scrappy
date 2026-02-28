/**
 * Интерфейс управления ассетами
 * 
 * Контракт для скачивания, регистрации и управления файлами ассетов.
 */

import type { AssetEntry } from '../types/asset.types';

/**
 * Опции для batch скачивания
 */
export interface BatchDownloadOptions {
  /** Максимальное количество параллельных запросов */
  concurrency?: number;
  /** Callback для прогресса */
  onProgress?: (completed: number, total: number) => void;
}

export interface IAssetManager {
  /**
   * Регистрирует ассет и возвращает локальный путь
   * Гарантирует: один URL → один download → один localPath
   */
  register(url: string): Promise<string>;

  /**
   * Скачивает несколько ассетов параллельно с лимитом конкурентности
   * @returns Map URL → локальный путь
   */
  downloadBatch(urls: string[], options?: BatchDownloadOptions): Promise<Map<string, string>>;

  /**
   * Скачивает ассет и возвращает информацию о нём
   */
  download(url: string): Promise<AssetEntry>;

  /**
   * Резолвит локальный путь для URL без скачивания
   */
  resolveLocalPath(url: string): string;

  /**
   * Проверяет, зарегистрирован ли ассет
   */
  has(url: string): boolean;

  /**
   * Возвращает статистику дедупликации
   */
  getDedupStats?(): { uniqueAssets: number; duplicatesSkipped: number };
}
