/**
 * Менеджер ассетов
 * 
 * Фасад для управления ассетами.
 * Координирует Registry, Downloader и PathResolver.
 * 
 * Performance:
 * - Параллельное скачивание с лимитом конкурентности
 * - Batching для оптимизации сетевых запросов
 */

import type { IAssetManager } from '@core/interfaces/IAssetManager';
import type { AssetEntry } from '@core/types/asset.types';
import type { ILogger } from '@core/interfaces/ILogger';
import type { AssetRegistry, AssetDownloaderFunction, AssetPathResolverFunction } from './AssetRegistry';

/**
 * Опции для batch скачивания
 */
interface BatchDownloadOptions {
  /** Максимальное количество параллельных запросов */
  concurrency?: number;
  /** Callback для прогресса */
  onProgress?: (completed: number, total: number) => void;
}

/**
 * Менеджер ассетов — фасад для всех операций с ассетами
 */
export class AssetManager implements IAssetManager {
  /** Лимит параллельных скачиваний */
  private readonly maxConcurrency: number = 10;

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
   * Скачивает несколько ассетов параллельно с лимитом конкурентности
   * 
   * @param urls - список URL для скачивания
   * @param options - опции включая лимит параллельности
   * @returns Map URL → локальный путь
   */
  async downloadBatch(
    urls: string[], 
    options?: BatchDownloadOptions
  ): Promise<Map<string, string>> {
    const concurrency = options?.concurrency ?? this.maxConcurrency;
    const results = new Map<string, string>();
    let completed = 0;
    
    this.logger.info('Starting batch download', { 
      count: urls.length, 
      concurrency 
    });
    
    // Разбиваем на батчи
    for (let i = 0; i < urls.length; i += concurrency) {
      const batch = urls.slice(i, i + concurrency);
      
      // Скачиваем параллельно
      const batchResults = await Promise.allSettled(
        batch.map(async url => {
          try {
            const localPath = await this.registry.register(url);
            return { url, localPath, success: true };
          } catch (error) {
            return { url, localPath: undefined, success: false, error };
          }
        })
      );
      
      // Собираем результаты
      for (const result of batchResults) {
        if (result.status === 'fulfilled' && result.value.success) {
          results.set(result.value.url, result.value.localPath!);
        }
        completed++;
        
        if (options?.onProgress) {
          options.onProgress(completed, urls.length);
        }
      }
    }
    
    this.logger.info('Batch download completed', { 
      total: urls.length, 
      successful: results.size 
    });
    
    return results;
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
