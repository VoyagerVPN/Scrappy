/**
 * Реестр ассетов
 *
 * Дедупликация через Promise-pattern (без async-lock).
 * Content-based дедупликация через fingerprint (basename:size).
 *
 * После рефакторинга (SOLID):
 * - AssetRegistration — только регистрация и хранение
 * - AssetContentProcessor — анализ CSS/JS контента (делегирован)
 * - AssetSkipPatterns — skip patterns (делегирован)
 *
 * Согласно RAILS.MD раздел 5.4 и kim6.md.
 */

import type { AssetEntry, AssetDownloadResult } from '@core/types/asset.types';
import type { AssetPathOptions } from '@core/types/output.types';
import type { ILogger } from '@core/interfaces/ILogger';
import type { IOutputWriter } from '@core/interfaces/IOutputWriter';
import type { DownloadOptions } from './AssetDownloader';
import { AssetDeduplicator } from './AssetDeduplicator';
import { CssAnalyzer } from './CssAnalyzer';
import type { AssetUrlRegistry } from './AssetUrlRegistry';
import { AssetContentProcessor } from './AssetContentProcessor';
import { isGracefulSkipUrl } from './AssetSkipPatterns';

/**
 * Тип функции скачивания (с поддержкой options для canonical CDN)
 */
export type AssetDownloaderFunction = (url: string, options?: DownloadOptions) => Promise<AssetDownloadResult>;

/**
 * Тип функции резолвинга пути (с поддержкой options)
 * Используется в AssetManager для resolveLocalPath()
 */
export type AssetPathResolverFunction = (url: string, options?: AssetPathOptions) => string;

/**
 * Реестр ассетов с race-condition-safe дизайном и content-based дедупликацией
 *
 * SOLID: Single Responsibility Principle
 * Отвечает только за:
 * - Регистрацию ассетов (register)
 * - Хранение entries
 * - Дедупликацию через fingerprint
 * - Синхронизацию с AssetUrlRegistry
 *
 * Делегирует:
 * - Анализ контента → AssetContentProcessor
 * - Skip patterns → AssetSkipPatterns
 */
export class AssetRegistry {
  // url → Promise<localPath> (не просто localPath!)
  private readonly pending = new Map<string, Promise<string>>();

  // url → AssetEntry (после скачивания)
  private readonly entries = new Map<string, AssetEntry>();

  // Content-based дедупликатор
  private readonly deduplicator = new AssetDeduplicator();

  // Обработчик контента (CSS/JS)
  private readonly contentProcessor: AssetContentProcessor;

  // Статистика дедупликации
  private duplicatesSkipped = 0;

  constructor(
    private readonly downloader: AssetDownloaderFunction,
    private readonly outputWriter: IOutputWriter,
    private readonly logger: ILogger,
    private readonly baseUrl: string,
    cssAnalyzer: CssAnalyzer,
    private readonly assetUrlRegistry?: AssetUrlRegistry,
  ) {
    // Создаём обработчик контента
    this.contentProcessor = new AssetContentProcessor(
      cssAnalyzer,
      logger,
      baseUrl,
      (url) => this.register(url), // Рекурсивная регистрация
    );
  }

  /**
   * Регистрирует ассет и возвращает Promise с локальным путём
   * Гарантирует: один URL → один download → один localPath
   */
  register(url: string): Promise<string> {
    // Синхронная проверка — если Promise уже есть, возвращаем тот же
    const existing = this.pending.get(url);
    if (existing) {
      this.logger.info('Asset already registered', { url });
      return existing;
    }

    // Создаём Promise и сохраняем СИНХРОННО (до await!)
    const promise = this.processAsset(url);
    this.pending.set(url, promise);

    return promise;
  }

  /**
   * Возвращает локальный путь для URL
   */
  get(url: string): string | undefined {
    const entry = this.entries.get(url);
    return entry?.localPath;
  }

  /**
   * Проверяет наличие ассета
   */
  has(url: string): boolean {
    return this.pending.has(url) || this.entries.has(url);
  }

  /**
   * Возвращает все записи
   */
  getAll(): AssetEntry[] {
    return Array.from(this.entries.values());
  }

  /**
   * Возвращает количество зарегистрированных ассетов
   */
  get size(): number {
    return this.entries.size;
  }

  /**
   * Возвращает статистику дедупликации
   */
  getDedupStats(): { uniqueAssets: number; duplicatesSkipped: number } {
    return {
      uniqueAssets: this.deduplicator.size,
      duplicatesSkipped: this.duplicatesSkipped,
    };
  }

  /**
   * Обрабатывает ассет: скачивает, проверяет дубликаты, сохраняет
   *
   * ВАЖНО: localPath резолвится ПОСЛЕ скачивания, когда известен contentType.
   * Это позволяет добавлять расширения (.js) для файлов без них (globe.gl → globe.gl.js)
   */
  private async processAsset(url: string): Promise<string> {
    this.logger.info('Downloading asset', { url });

    // 1. Скачиваем через downloader - он резолвит localPath с учётом contentType
    const downloadOptions: DownloadOptions = { baseUrl: this.baseUrl };
    const result = await this.downloader(url, downloadOptions);

    // 2. Обрабатываем результат
    if (result.success) {
      // Используем localPath из результата - он содержит правильное расширение
      const localPath = result.entry.localPath;
      const size = result.entry.size;

      // Анализ контента для извлечения вложенных ресурсов (делегировано)
      await this.contentProcessor.processContent(result, url);

      // 3. Проверяем дедупликацию по fingerprint (basename:size)
      const dedupResult = this.deduplicator.check(url, size, localPath);

      if (dedupResult.isDuplicate) {
        // Дубликат - не сохраняем, возвращаем существующий путь
        this.duplicatesSkipped++;
        this.logger.info('Duplicate asset skipped', {
          url,
          size,
          fingerprint: dedupResult.fingerprint,
          existingPath: dedupResult.localPath,
        });

        // Сохраняем entry с существующим путём
        const entryWithLocalPath = {
          ...result.entry,
          localPath: dedupResult.localPath,
        };
        this.entries.set(url, entryWithLocalPath);

        // Синхронизируем с AssetUrlRegistry
        this.registerInUrlRegistry(url, url, dedupResult.localPath, size, true);

        return dedupResult.localPath;
      }

      // 4. Уникальный файл - сохраняем на диск
      this.entries.set(url, result.entry);

      // Синхронизируем с AssetUrlRegistry для Rewriter'ов
      this.registerInUrlRegistry(url, url, localPath, size, true);

      if (result.buffer) {
        await this.outputWriter.writeAsset(localPath, result.buffer);
        this.logger.info('Asset downloaded and saved', {
          url,
          localPath,
          size,
          fingerprint: dedupResult.fingerprint,
        });
      } else {
        this.logger.warn('Asset downloaded but no buffer', { url, localPath });
      }

      return localPath;
    } else {
      // Graceful skip для известных проблемных паттернов (делегировано)
      if (isGracefulSkipUrl(url, result.error?.message)) {
        this.logger.info('Skipping known problematic asset', {
          url,
          reason: result.error?.message,
        });
        return '';
      }

      this.logger.warn('Asset download failed', {
        url,
        error: result.error?.message,
      });

      // Выбрасываем ошибку, чтобы Promise был rejected
      throw result.error ?? new Error(`Failed to download: ${url}`);
    }
  }

  /**
   * Регистрирует маппинг в AssetUrlRegistry для Rewriter'ов
   *
   * Двухфазный lifecycle (Approach C):
   * - Если entry уже pre-registered — обновляем через markDownloaded()
   * - Если entry не был pre-registered — полная регистрация (CDP/ResourceInterceptor)
   */
  private registerInUrlRegistry(
    absoluteUrl: string,
    originalValue: string,
    localPath: string,
    size?: number,
    downloaded?: boolean
  ): void {
    if (!this.assetUrlRegistry) return;

    // Проверяем: был ли pre-registered через AssetExtractor?
    const existingLocalPath = this.assetUrlRegistry.getLocalPath(absoluteUrl);

    if (existingLocalPath !== undefined && downloaded === true && size !== undefined) {
      // Был pre-registered — обновляем только статус скачивания
      // Это сохраняет originalValue для HTML rewriting
      this.assetUrlRegistry.markDownloaded(absoluteUrl, size);

      // Если путь изменился (Content-Type добавил .js), обновляем
      if (localPath !== existingLocalPath) {
        this.assetUrlRegistry.updateLocalPath(absoluteUrl, localPath);
      }
    } else if (existingLocalPath !== undefined) {
      // Запись есть, но downloaded !== true - всё равно обновляем!
      // Это может произойти если markDownloaded не был вызван ранее
      if (downloaded === true && size !== undefined) {
        this.assetUrlRegistry.markDownloaded(absoluteUrl, size);
      }
    } else {
      // Не был pre-registered — полная регистрация
      // Это происходит для ресурсов из ResourceInterceptor/CDP/CssAnalyzer
      const entry: import('./AssetUrlRegistry').AssetUrlEntry = {
        absoluteUrl,
        originalValue,
        localPath,
      };
      if (size !== undefined) entry.size = size;
      if (downloaded !== undefined) entry.downloaded = downloaded;

      this.assetUrlRegistry.register(entry);
    }
  }
}

// Re-export из CapturedAssetSaver для обратной совместимости
export { saveCapturedAsset, CapturedAssetSaver, type CapturedAssetType, type ISaveCapturedAssetOptions } from './CapturedAssetSaver';

