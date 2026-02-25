/**
 * Manifest Generator
 * 
 * Генерирует manifest.json с URL mappings для offline просмотра.
 * Часть hybrid directory structure (_system/manifest.json).
 * 
 * Формат manifest:
 * {
 *   "version": "1.0",
 *   "timestamp": 1234567890,
 *   "baseUrl": "https://example.com",
 *   "mappings": {
 *     "https://example.com/assets/logo.png": "assets/logo.png",
 *     "https://cdn.com/lib.js": "_external/cdn.com/lib.js"
 *   }
 * }
 */

import type { ILogger } from '@core/interfaces/ILogger';
import type { AssetUrlEntry } from '@assets/AssetUrlRegistry';
import { promises as fs } from 'fs';
import path from 'path';

/**
 * Структура manifest файла
 */
export interface Manifest {
  version: string;
  timestamp: number;
  baseUrl: string;
  totalPages: number;
  totalAssets: number;
  mappings: ManifestMappings;
}

/**
 * URL mappings
 */
export interface ManifestMappings {
  /** original URL → local path */
  [originalUrl: string]: string;
}

/**
 * Опции генератора
 */
export interface ManifestGeneratorOptions {
  /** Версия формата manifest */
  version?: string;
  /** Базовый URL сайта */
  baseUrl: string;
  /** Директория вывода */
  outputDir: string;
}

/**
 * Генератор manifest.json
 */
export class ManifestGenerator {
  private readonly version: string;
  
  constructor(
    private readonly options: ManifestGeneratorOptions,
    private readonly logger: ILogger,
  ) {
    this.version = options.version ?? '1.0';
  }

  /**
   * Генерирует и сохраняет manifest.json
   */
  async generate(
    assetEntries: AssetUrlEntry[],
    pageCount: number,
  ): Promise<string> {
    const manifest: Manifest = {
      version: this.version,
      timestamp: Date.now(),
      baseUrl: this.options.baseUrl,
      totalPages: pageCount,
      totalAssets: assetEntries.length,
      mappings: {},
    };
    
    // Строим mappings
    for (const entry of assetEntries) {
      manifest.mappings[entry.absoluteUrl] = entry.localPath;
      
      // Также добавляем originalValue если отличается
      if (entry.originalValue !== entry.absoluteUrl) {
        manifest.mappings[entry.originalValue] = entry.localPath;
      }
    }
    
    // Определяем путь к manifest
    const manifestPath = path.join(
      this.options.outputDir,
      '_system',
      'manifest.json'
    );
    
    // Создаём директорию если не существует
    await fs.mkdir(path.dirname(manifestPath), { recursive: true });
    
    // Записываем manifest
    await fs.writeFile(
      manifestPath,
      JSON.stringify(manifest, null, 2),
      'utf8'
    );
    
    this.logger.info('Manifest generated', {
      path: manifestPath,
      mappings: Object.keys(manifest.mappings).length,
      pages: pageCount,
      assets: assetEntries.length,
    });
    
    return manifestPath;
  }

  /**
   * Загружает существующий manifest
   */
  async load(): Promise<Manifest | null> {
    const manifestPath = path.join(
      this.options.outputDir,
      '_system',
      'manifest.json'
    );
    
    try {
      const content = await fs.readFile(manifestPath, 'utf8');
      return JSON.parse(content) as Manifest;
    } catch {
      return null;
    }
  }

  /**
   * Находит локальный путь по URL в manifest
   */
  findLocalPath(manifest: Manifest, url: string): string | null {
    return manifest.mappings[url] ?? null;
  }
}
