/**
 * Менеджер ассетов
 * 
 * Фасад для управления ассетами.
 * Координирует Registry, Downloader и PathResolver.
 */

import type { IAssetManager } from '@core/interfaces/IAssetManager';
import type { AssetEntry } from '@core/types/asset.types';
import type { ILogger } from '@core/interfaces/ILogger';
import type { AssetRegistry, AssetDownloaderFunction, AssetPathResolverFunction } from './AssetRegistry';

/**
 * Менеджер ассетов — фасад для всех операций с ассетами
 */
export class AssetManager implements IAssetManager {
  constructor(
    private readonly registry: AssetRegistry,
    private readonly downloader: AssetDownloaderFunction,
    private readonly pathResolver: AssetPathResolverFunction,
    private readonly logger: ILogger,
  ) {}

  /**
   * Регистрирует ассет и возвращает Promise с локальным путём
   * Делегирует registry.register()
   */
  register(url: string): Promise<string> {
    this.logger.info('Registering asset', { url });
    return this.registry.register(url);
  }

  /**
   * Скачивает ассет и возвращает информацию о нём
   * Непосредственно вызывает downloader
   */
  async download(url: string): Promise<AssetEntry> {
    this.logger.info('Downloading asset', { url });
    
    const result = await this.downloader(url);
    
    if (!result.success) {
      this.logger.error('Asset download failed', result.error);
      throw result.error ?? new Error(`Failed to download: ${url}`);
    }
    
    return result.entry;
  }

  /**
   * Резолвит локальный путь для URL без скачивания
   * Сначала проверяет registry, затем использует pathResolver
   */
  resolveLocalPath(url: string): string {
    // Сначала проверяем registry (если ассет уже зарегистрирован)
    const cachedPath = this.registry.get(url);
    if (cachedPath) {
      return cachedPath;
    }
    
    // Иначе используем pathResolver
    return this.pathResolver(url);
  }

  /**
   * Проверяет, зарегистрирован ли ассет
   * Делегирует registry.has()
   */
  has(url: string): boolean {
    return this.registry.has(url);
  }

  /**
   * Возвращает все зарегистрированные ассеты
   */
  getAll(): AssetEntry[] {
    return this.registry.getAll();
  }

  /**
   * Возвращает количество зарегистрированных ассетов
   */
  get size(): number {
    return this.registry.size;
  }

  /**
   * Возвращает статистику дедупликации
   */
  getDedupStats(): { uniqueAssets: number; duplicatesSkipped: number } {
    return this.registry.getDedupStats();
  }
}
