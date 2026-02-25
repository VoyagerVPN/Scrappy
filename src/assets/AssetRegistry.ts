/**
 * Реестр ассетов
 * 
 * Дедупликация через Promise-pattern (без async-lock).
 * Content-based дедупликация через fingerprint (basename:size).
 * 
 * CSS Pipeline:
 * - При скачивании CSS анализирует контент через CssAnalyzer
 * - Извлекает url() из @font-face, declarations, @import
 * - Регистрирует найденные URL для скачивания (рекурсивно!)
 * - Синхронизирует маппинги с AssetUrlRegistry для CssRewriter
 * 
 * JS Pipeline:
 * - JsAnalyzer ОТКЛЮЧЕН - использум CDP Network Capture вместо эвристик
 * - Причина: JsAnalyzer генерирует "phantom URLs" на основе паттернов в коде
 * - CDP захватывает реальные сетевые запросы браузера
 * - НЕ переписывает URL - Service Worker делает rerouting
 * 
 * Согласно RAILS.MD раздел 5.4 и kim6.md.
 * 
 * ВАЖНО: JsRewriter отключен - Service Worker обрабатывает URL rerouting.
 * Причина: JsRewriter ломает JS код, заменяя пустые строки и другие паттерны.
 * 
 * Canonical CDN Support (ARCHITECTURE_CANONICAL_CDN.md):
 * - Передаёт baseUrl в downloader для корректного определения canonical CDN
 * - lusion.dev → lusion.co: ресурсы сохраняются в assets/ (не _external/)
 */

import type { AssetEntry } from '@core/types/asset.types';
import type { ILogger } from '@core/interfaces/ILogger';
import type { IOutputWriter } from '@core/interfaces/IOutputWriter';
import type { AssetDownloadResult } from '@core/types/asset.types';
import type { AssetPathOptions } from '@core/types/output.types';
import type { DownloadOptions } from './AssetDownloader';
import { AssetDeduplicator } from './AssetDeduplicator';
import { CssAnalyzer } from './CssAnalyzer';
import type { AssetUrlRegistry } from './AssetUrlRegistry';
import { ASSET_DOWNLOAD_LIMITER } from '@core/concurrency';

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
 */
export class AssetRegistry {
  // url → Promise<localPath> (не просто localPath!)
  private readonly pending = new Map<string, Promise<string>>();
  
  // url → AssetEntry (после скачивания)
  private readonly entries = new Map<string, AssetEntry>();
  
  // Content-based дедупликатор
  private readonly deduplicator = new AssetDeduplicator();
  
  // Статистика дедупликации
  private duplicatesSkipped = 0;

  constructor(
    private readonly downloader: AssetDownloaderFunction,
    private readonly outputWriter: IOutputWriter,
    private readonly logger: ILogger,
    private readonly baseUrl: string,  // Для определения same-origin и canonical CDN
    private readonly cssAnalyzer: CssAnalyzer,  // Для анализа CSS контента
    private readonly assetUrlRegistry?: AssetUrlRegistry,  // Для синхронизации с Rewriter'ами
    // JsAnalyzer отключен - использум CDP Network Capture вместо эвристик
    // pathResolver удалён - localPath приходит из downloader с учётом contentType
  ) {}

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
   * Обрабатывает ассет: скачивает, резолвит путь с content-type, проверяет дубликаты, сохраняет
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
      
      // Анализ CSS контента для извлечения вложенных ресурсов
      if (this.isCssContent(result.entry.contentType, url)) {
        await this.processCssContent(result, url);
      }
      
      // Анализ JS контента для извлечения вложенных ресурсов (WebGL/Three.js)
      // ВАЖНО: Анализируем только same-origin JS!
      // Внешние JS (player.js, analytics.js) могут содержать сотни URL,
      // что приводит к timeout и бесконечной рекурсии.
      if (this.isJsContent(result.entry.contentType, url) && this.isSameOrigin(url)) {
        await this.processJsContent(result, url);
      }
      
      // 3. Проверяем дедупликацию по fingerprint (basename:size)
      const dedupResult = this.deduplicator.check(url, size, localPath);
      
      if (dedupResult.isDuplicate) {
        // Дубликат - не сохраняем, возвращаем существующий путь
        this.duplicatesSkipped++;
        this.logger.info('Duplicate asset skipped', { 
          url, 
          size, 
          fingerprint: dedupResult.fingerprint,
          existingPath: dedupResult.localPath 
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
          fingerprint: dedupResult.fingerprint 
        });
      } else {
        this.logger.warn('Asset downloaded but no buffer', { url, localPath });
      }
      
      return localPath;
    } else {
      this.logger.warn('Asset download failed', { 
        url, 
        error: result.error?.message 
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
      // Это происходит для ресурсов из ResourceInterceptor/CDP/ CssAnalyzer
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

  /**
   * Определяет, является ли контент CSS по content-type или URL
   */
  private isCssContent(contentType: string, url: string): boolean {
    const normalizedContentType = contentType.toLowerCase();
    
    // Проверяем content-type
    if (normalizedContentType.includes('text/css')) {
      return true;
    }
    
    // Некоторые серверы отдают CSS с неправильным content-type
    // Проверяем расширение файла
    if (url.toLowerCase().endsWith('.css')) {
      return true;
    }
    
    return false;
  }

  /**
   * Определяет, является ли контент JavaScript по content-type или URL
   */
  private isJsContent(contentType: string, url: string): boolean {
    const normalizedContentType = contentType.toLowerCase();
    
    // Проверяем content-type
    if (normalizedContentType.includes('javascript') || 
        normalizedContentType.includes('application/x-javascript')) {
      return true;
    }
    
    // Проверяем расширение файла
    const lowerUrl = url.toLowerCase();
    if (lowerUrl.endsWith('.js') || lowerUrl.endsWith('.mjs')) {
      return true;
    }
    
    return false;
  }

  /**
   * Проверяет, является ли URL same-origin относительно baseUrl
   * 
   * Same-origin определяется по hostname:
   * - lusion.co → lusion.co (same)
   * - cdn.lusion.co → lusion.co (subdomain, depends on config)
   * - github.com → lusion.co (different, external)
   * 
   * @param url - URL для проверки
   * @returns true если URL same-origin
   */
  private isSameOrigin(url: string): boolean {
    try {
      const urlObj = new URL(url);
      const baseUrlObj = new URL(this.baseUrl);
      
      // Точное совпадение hostname
      if (urlObj.hostname === baseUrlObj.hostname) {
        return true;
      }
      
      // Сабдомен базового домена (cdn.lusion.co → lusion.co)
      if (urlObj.hostname.endsWith(`.${baseUrlObj.hostname}`)) {
        return true;
      }
      
      return false;
    } catch {
      return false;
    }
  }

  /**
   * Обрабатывает CSS контент - извлекает и регистрирует вложенные ресурсы
   * 
   * Это решает главную проблему Wget/HTTrack:
   * - Шрифты из @font-face теперь скачиваются
   * - @import обрабатываются рекурсивно
   * - url() из declarations извлекаются
   */
  private async processCssContent(
    result: AssetDownloadResult, 
    cssUrl: string
  ): Promise<void> {
    if (!result.buffer) return;

    const cssContent = result.buffer.toString('utf8');
    const analysis = this.cssAnalyzer.analyze(cssContent, cssUrl);

    this.logger.info('CSS analysis complete', {
      url: cssUrl,
      assetUrls: analysis.assetUrls.length,
      importUrls: analysis.importUrls.length,
    });

    // Регистрируем найденные ресурсы (шрифты, изображения)
    // Используем throttling для предотвращения rate limiting
    const assetPromises: Promise<string>[] = [];
    
    for (const assetUrl of analysis.assetUrls) {
      // Не блокируем скачивание основного CSS
      assetPromises.push(
        ASSET_DOWNLOAD_LIMITER(() => this.register(assetUrl).catch((error) => {
          this.logger.warn('Failed to register nested asset', { 
            assetUrl, 
            parentUrl: cssUrl,
            error: error instanceof Error ? error.message : String(error),
          });
          return ''; // Возвращаем пустую строку вместо ошибки
        }))
      );
    }

    // Регистрируем @import (рекурсивно!)
    for (const importUrl of analysis.importUrls) {
      assetPromises.push(
        ASSET_DOWNLOAD_LIMITER(() => this.register(importUrl).catch((error) => {
          this.logger.warn('Failed to register CSS import', { 
            importUrl, 
            parentUrl: cssUrl,
            error: error instanceof Error ? error.message : String(error),
          });
          return '';
        }))
      );
    }

    // Ждём завершения всех регистраций (но не падаем при ошибках)
    await Promise.all(assetPromises);
  }

  /**
   * Обрабатывает JS контент - извлекает ресурсы
   * 
   * ВАЖНО: JsAnalyzer отключён для same-origin JS!
   * Причина: генерирует "phantom URLs" на основе эвристик, которые не существуют на сервере.
   * 
   * CDP Network Capture уже захватывает все РЕАЛЬНЫЕ сетевые запросы браузера.
   * JsAnalyzer добавляет URLs на основе паттернов в коде, которые часто неверны:
   * - {fileName: "cross"} → /assets/models/cross.buf (не существует!)
   * - MODEL_PATH + "home/cross.buf" → /assets/models/home/cross.buf (не существует!)
   * 
   * Для external JS (player.js, analytics.js) анализ тоже отключён -
   * они содержат сотни URL, что приводит к timeout и false positives.
   * 
   * Решение: полагаемся только на CDP Network Capture для WebGL/Three.js ресурсов.
   * JsRewriter ОТКЛЮЧЕН - Service Worker делает URL rerouting
   */
  private async processJsContent(
    _result: AssetDownloadResult, 
    _jsUrl: string
  ): Promise<void> {
    // JsAnalyzer ОТКЛЮЧЕН - использум CDP Network Capture вместо эвристик
    // CDP захватывает реальные запросы браузера, включая WebGL модели и текстуры
    
    this.logger.info('JS content analysis skipped - using CDP Network Capture instead');
  }
}
