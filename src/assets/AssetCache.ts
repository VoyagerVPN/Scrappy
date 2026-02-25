/**
 * Asset Cache
 *
 * Content-based кэширование для инкрементального краулинга.
 * Использует fingerprint (basename:size) вместо ETag для надёжности.
 *
 * Особенности:
 * - Проверка существования файла перед использованием кэша
 * - Инвалидация при изменении parent ресурса (опционально)
 * - Сохранение состояния между запусками
 */

import { promises as fs } from 'fs';
import path from 'path';
import type { ILogger } from '@core/interfaces/ILogger';

/**
 * Метаданные кэшированного ассета
 */
interface CacheEntry {
  /** URL оригинального ресурса */
  url: string;
  /** Fingerprint: basename:size */
  fingerprint: string;
  /** Локальный путь к файлу */
  localPath: string;
  /** Timestamp кэширования */
  timestamp: number;
  /** Размер файла в байтах */
  size: number;
}

/**
 * Структура файла кэша
 */
interface CacheFile {
  version: string;
  createdAt: number;
  updatedAt: number;
  entries: CacheEntry[];
}

/**
 * Asset Cache - content-based кэширование
 */
export class AssetCache {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly fingerprintIndex = new Map<string, string>(); // fingerprint -> url
  private readonly cacheFileName = '.srappy-cache.json';
  private loaded = false;

  constructor(private readonly logger: ILogger) {}

  /**
   * Загружает кэш из файла
   */
  async load(outputDir: string): Promise<void> {
    const cachePath = path.join(outputDir, this.cacheFileName);

    try {
      const content = await fs.readFile(cachePath, 'utf-8');
      const data: CacheFile = JSON.parse(content);

      if (data.version !== '1.0') {
        this.logger.warn('Cache version mismatch, ignoring cache', {
          expected: '1.0',
          actual: data.version,
        });
        return;
      }

      // Загружаем entries
      for (const entry of data.entries) {
        this.cache.set(entry.url, entry);
        this.fingerprintIndex.set(entry.fingerprint, entry.url);
      }

      this.loaded = true;
      this.logger.info('Asset cache loaded', {
        entries: this.cache.size,
        file: cachePath,
      });
    } catch (error) {
      // Файл не существует или повреждён - это нормально
      this.logger.info('No existing cache found, starting fresh');
      this.loaded = true;
    }
  }

  /**
   * Сохраняет кэш в файл
   */
  async save(outputDir: string): Promise<void> {
    const cachePath = path.join(outputDir, this.cacheFileName);

    const data: CacheFile = {
      version: '1.0',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      entries: Array.from(this.cache.values()),
    };

    await fs.mkdir(outputDir, { recursive: true });
    await fs.writeFile(cachePath, JSON.stringify(data, null, 2), 'utf-8');

    this.logger.info('Asset cache saved', {
      entries: this.cache.size,
      file: cachePath,
    });
  }

  /**
   * Проверяет наличие URL в кэше
   */
  has(url: string): boolean {
    return this.cache.has(url);
  }

  /**
   * Проверяет наличие по fingerprint
   */
  hasFingerprint(fingerprint: string): boolean {
    return this.fingerprintIndex.has(fingerprint);
  }

  /**
   * Возвращает локальный путь для URL
   */
  get(url: string): string | null {
    const entry = this.cache.get(url);
    return entry?.localPath ?? null;
  }

  /**
   * Возвращает локальный путь по fingerprint
   */
  getByFingerprint(fingerprint: string): string | null {
    const url = this.fingerprintIndex.get(fingerprint);
    if (!url) return null;
    return this.get(url);
  }

  /**
   * Добавляет запись в кэш
   */
  set(url: string, fingerprint: string, localPath: string, size: number): void {
    const entry: CacheEntry = {
      url,
      fingerprint,
      localPath,
      size,
      timestamp: Date.now(),
    };

    this.cache.set(url, entry);
    this.fingerprintIndex.set(fingerprint, url);
  }

  /**
   * Проверяет существование файла на диске
   */
  async verifyFile(localPath: string, outputDir: string): Promise<boolean> {
    const fullPath = path.join(outputDir, localPath);

    try {
      await fs.access(fullPath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Возвращает кэшированный путь если файл существует
   */
  async getCachedPath(url: string, outputDir: string): Promise<string | null> {
    const localPath = this.get(url);
    if (!localPath) return null;

    const exists = await this.verifyFile(localPath, outputDir);
    if (!exists) {
      // Файл удалён - инвалидируем кэш
      this.cache.delete(url);
      return null;
    }

    return localPath;
  }

  /**
   * Генерирует fingerprint для файла
   */
  static createFingerprint(basename: string, size: number): string {
    return `${basename}:${size}`;
  }

  /**
   * Возвращает статистику кэша
   */
  getStats(): {
    entries: number;
    fingerprints: number;
    loaded: boolean;
  } {
    return {
      entries: this.cache.size,
      fingerprints: this.fingerprintIndex.size,
      loaded: this.loaded,
    };
  }

  /**
   * Очищает кэш
   */
  clear(): void {
    this.cache.clear();
    this.fingerprintIndex.clear();
  }
}
