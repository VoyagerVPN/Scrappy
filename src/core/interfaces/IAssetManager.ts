/**
 * Интерфейс управления ассетами
 * 
 * Контракт для скачивания, регистрации и управления файлами ассетов.
 */

import type { AssetEntry } from '../types/asset.types';

export interface IAssetManager {
  /**
   * Регистрирует ассет и возвращает локальный путь
   * Гарантирует: один URL → один download → один localPath
   */
  register(url: string): Promise<string>;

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
