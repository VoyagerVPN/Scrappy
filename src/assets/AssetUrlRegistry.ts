/**
 * Asset URL Registry
 * 
 * Маппинг между оригинальными URL и локальными путями.
 * Согласно kimi4.md - хранит оба представления URL для корректного rewriting.
 * 
 * HTTrack/Wget approach:
 * - Ключ: абсолютный URL (нормализованный)
 * - Значение: локальный путь
 * 
 * При rewriting ищем как абсолютный, так и относительный варианты.
 * 
 * URL Normalization:
 * - URL с разными query params мэтчатся на один ресурс
 * - /image.jpg?v=1 и /image.jpg?v=2 → один localPath
 * 
 * ВАЖНО: Все конвертации путей в WebPath выполняются через UnifiedPathService.
 * Это гарантирует консистентность путей во всём проекте.
 */

import { UnifiedPathService } from '@core/utils/UnifiedPathService';
import { AssetHtmlRewriter, type UrlPathResolver } from './AssetHtmlRewriter';

/**
 * Запись в registry
 */
export interface AssetUrlEntry {
  /** Абсолютный URL (https://site.com/css/style.css?v=1) */
  absoluteUrl: string;
  /** Оригинальное значение в HTML (./css/style.css или /css/style.css) */
  originalValue: string;
  /** Локальный путь (assets/same-origin/css/style.css) */
  localPath: string;
  /** Размер файла в байтах (0 если не скачан) */
  size?: number;
  /** Флаг успешного скачивания */
  downloaded?: boolean;
}

/**
 * Registry для маппинга URL → локальные пути
 * 
 * SOLID:
 * - SRP: Только маппинг URL и storage
 * - OCP: HTML rewriting вынесен в AssetHtmlRewriter
 */
export class AssetUrlRegistry implements UrlPathResolver {
  // absoluteUrl → entry
  private readonly byAbsoluteUrl = new Map<string, AssetUrlEntry>();
  
  // originalValue → entry (для быстрого поиска при rewriting)
  private readonly byOriginalValue = new Map<string, AssetUrlEntry>();
  
  // localPath → entry (для дедупликации)
  private readonly byLocalPath = new Map<string, AssetUrlEntry>();
  
  // normalizedUrl → entries (для matching URL с разными query params)
  private readonly byNormalizedUrl = new Map<string, AssetUrlEntry[]>();

  // HTML rewriter (lazy initialization)
  private htmlRewriter: AssetHtmlRewriter | null = null;

  /**
   * Регистрирует ассет с обоими представлениями URL
   * 
   * ВНИМАНИЕ: Этот метод перезаписывает entry!
   * Если запись уже существует с downloaded=true, сохраняем этот статус.
   */
  register(entry: AssetUrlEntry): void {
    // Проверяем существующую запись
    const existing = this.byAbsoluteUrl.get(entry.absoluteUrl);
    
    // Если уже есть downloaded=true, а новая запись без downloaded=true — сохраняем статус
    if (existing && existing.downloaded === true && entry.downloaded !== true) {
      entry = { 
        ...entry, 
        downloaded: true, 
        size: existing.size ?? 0 
      };
    }
    
    // Сохраняем по абсолютному URL
    this.byAbsoluteUrl.set(entry.absoluteUrl, entry);
    
    // Сохраняем по оригинальному значению (если отличается)
    if (entry.originalValue !== entry.absoluteUrl) {
      this.byOriginalValue.set(entry.originalValue, entry);
    }
    
    // Сохраняем по локальному пути
    this.byLocalPath.set(entry.localPath, entry);
    
    // Сохраняем по normalized URL (без query params)
    const normalized = this.normalizeUrl(entry.absoluteUrl);
    if (!this.byNormalizedUrl.has(normalized)) {
      this.byNormalizedUrl.set(normalized, []);
    }
    this.byNormalizedUrl.get(normalized)!.push(entry);
  }

  /**
   * Регистрирует ассет ПЕРЕД скачиванием (pre-registration)
   * 
   * Часть двухфазного lifecycle (Approach C):
   * 1. Pre-registration: localPath известен, downloaded: false
   * 2. Post-download: markDownloaded() устанавливает downloaded: true
   */
  preRegister(entry: { absoluteUrl: string; originalValue: string; localPath: string }): void {
    const existing = this.byAbsoluteUrl.get(entry.absoluteUrl);
    
    // КРИТИЧЕСКИ ВАЖНО: Если запись уже есть, НЕ перезаписываем!
    if (existing) {
      if (entry.originalValue !== existing.originalValue) {
        existing.originalValue = entry.originalValue;
        this.byOriginalValue.set(entry.originalValue, existing);
      }
      return;
    }
    
    const fullEntry: AssetUrlEntry = {
      ...entry,
      downloaded: false,
      size: 0,
    };
    
    this.register(fullEntry);
  }

  /**
   * Помечает ассет как успешно скачанный (post-download update)
   */
  markDownloaded(absoluteUrl: string, size: number): boolean {
    const entry = this.byAbsoluteUrl.get(absoluteUrl);
    
    if (!entry) {
      const minimalEntry: AssetUrlEntry = {
        absoluteUrl,
        originalValue: absoluteUrl,
        localPath: '',
        downloaded: true,
        size,
      };
      this.register(minimalEntry);
      return false;
    }
    
    entry.downloaded = true;
    entry.size = size;
    
    return true;
  }

  /**
   * Обновляет localPath после резолвинга (если изменился)
   */
  updateLocalPath(absoluteUrl: string, newLocalPath: string): void {
    const entry = this.byAbsoluteUrl.get(absoluteUrl);
    
    if (!entry) {
      return;
    }
    
    this.byLocalPath.delete(entry.localPath);
    entry.localPath = newLocalPath;
    this.byLocalPath.set(newLocalPath, entry);
  }

  /**
   * Находит локальный путь по URL (абсолютному или оригинальному)
   */
  getLocalPath(url: string): string | undefined {
    const byAbsolute = this.byAbsoluteUrl.get(url);
    if (byAbsolute) {
      return UnifiedPathService.toWebPath(byAbsolute.localPath);
    }
    
    const byOriginal = this.byOriginalValue.get(url);
    if (byOriginal) {
      return UnifiedPathService.toWebPath(byOriginal.localPath);
    }
    
    const normalized = this.normalizeUrl(url);
    const candidates = this.byNormalizedUrl.get(normalized);
    if (candidates && candidates.length > 0) {
      return UnifiedPathService.toWebPath(candidates[0]!.localPath);
    }
    
    return undefined;
  }

  /**
   * Проверяет наличие URL в registry
   */
  has(url: string): boolean {
    if (this.byAbsoluteUrl.has(url) || this.byOriginalValue.has(url)) {
      return true;
    }
    
    const normalized = this.normalizeUrl(url);
    return this.byNormalizedUrl.has(normalized);
  }

  /**
   * Проверяет, был ли уже зарегистрирован локальный путь
   */
  hasLocalPath(localPath: string): boolean {
    return this.byLocalPath.has(localPath);
  }

  /**
   * Возвращает все записи
   */
  getAll(): AssetUrlEntry[] {
    return Array.from(this.byAbsoluteUrl.values());
  }

  /**
   * Возвращает итератор всех записей (для UrlPathResolver)
   */
  getAllEntries(): IterableIterator<AssetUrlEntry> {
    return this.byAbsoluteUrl.values();
  }

  /**
   * Возвращает только успешно скачанные записи
   */
  getDownloaded(): AssetUrlEntry[] {
    return this.getAll().filter(entry => 
      entry.downloaded === true && (entry.size ?? 0) > 0
    );
  }

  /**
   * Возвращает количество записей
   */
  get size(): number {
    return this.byAbsoluteUrl.size;
  }

  /**
   * Возвращает количество успешно скачанных записей
   */
  get downloadedCount(): number {
    return this.getDownloaded().length;
  }

  /**
   * Переписывает URL в HTML строке (делегирует AssetHtmlRewriter)
   */
  rewriteHtml(html: string, pageUrl?: string): string {
    if (!this.htmlRewriter) {
      this.htmlRewriter = new AssetHtmlRewriter(this);
    }
    return this.htmlRewriter.rewriteHtml(html, pageUrl);
  }

  /**
   * Нормализует URL для matching
   */
  private normalizeUrl(url: string): string {
    try {
      const urlObj = new URL(url, 'https://dummy.local');
      return `${urlObj.origin}${urlObj.pathname}`;
    } catch {
      const queryIndex = url.indexOf('?');
      if (queryIndex !== -1) {
        return url.substring(0, queryIndex);
      }
      return url;
    }
  }
}
