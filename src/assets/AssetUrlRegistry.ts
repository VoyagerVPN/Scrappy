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
 */

import { escapeRegex } from '@core/utils/regex';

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
 * - SRP: Только маппинг URL
 * - OCP: Можно расширить для CSS url() rewriting
 */
export class AssetUrlRegistry {
  // absoluteUrl → entry
  private readonly byAbsoluteUrl = new Map<string, AssetUrlEntry>();
  
  // originalValue → entry (для быстрого поиска при rewriting)
  private readonly byOriginalValue = new Map<string, AssetUrlEntry>();
  
  // localPath → entry (для дедупликации)
  private readonly byLocalPath = new Map<string, AssetUrlEntry>();
  
  // normalizedUrl → entries (для matching URL с разными query params)
  private readonly byNormalizedUrl = new Map<string, AssetUrlEntry[]>();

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
   * 
   * ВАЖНО: Если запись уже существует, НЕ перезаписываем!
   * Это предотвращает потерю downloaded: true при повторном вызове.
   */
  preRegister(entry: { absoluteUrl: string; originalValue: string; localPath: string }): void {
    const existing = this.byAbsoluteUrl.get(entry.absoluteUrl);
    
    // КРИТИЧЕСКИ ВАЖНО: Если запись уже есть, НЕ перезаписываем!
    // Это предотвращает потерю downloaded: true при повторном preRegister
    if (existing) {
      // Обновляем только originalValue если отличается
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
    
    // Используем существующий register для консистентности
    this.register(fullEntry);
  }

  /**
   * Помечает ассет как успешно скачанный (post-download update)
   * 
   * ОБНОВЛЯЕТ только downloaded и size, НЕ перезаписывает entry целиком.
   * Это сохраняет originalValue для HTML rewriting.
   * 
   * @returns true если entry была найдена и обновлена, false если создана новая minimal entry
   */
  markDownloaded(absoluteUrl: string, size: number): boolean {
    const entry = this.byAbsoluteUrl.get(absoluteUrl);
    
    if (!entry) {
      // Entry не был pre-registered — создаём minimal entry
      // Это происходит для ресурсов из ResourceInterceptor/CDP
      const minimalEntry: AssetUrlEntry = {
        absoluteUrl,
        originalValue: absoluteUrl,
        localPath: '', // Unknown, но downloaded
        downloaded: true,
        size,
      };
      this.register(minimalEntry);
      return false;
    }
    
    // Обновляем in-place, сохраняя originalValue и localPath
    entry.downloaded = true;
    entry.size = size;
    
    return true;
  }

  /**
   * Обновляет localPath после резолвинга (если изменился)
   * 
   * Используется когда Content-Type добавляет расширение (.js) к пути.
   */
  updateLocalPath(absoluteUrl: string, newLocalPath: string): void {
    const entry = this.byAbsoluteUrl.get(absoluteUrl);
    
    if (!entry) {
      return;
    }
    
    // Удаляем старый индекс по localPath
    this.byLocalPath.delete(entry.localPath);
    
    // Обновляем путь
    entry.localPath = newLocalPath;
    
    // Добавляем новый индекс
    this.byLocalPath.set(newLocalPath, entry);
  }

  /**
   * Находит локальный путь по URL (абсолютному или оригинальному)
   * 
   * Поиск в порядке приоритета:
   * 1. Exact match по absoluteUrl
   * 2. Exact match по originalValue
   * 3. Match по normalized URL (без query params)
   * 
   * ВАЖНО: Всегда возвращает путь с forward slashes (/) для HTML/CSS/JS.
   */
  getLocalPath(url: string): string | undefined {
    // Сначала ищем по абсолютному URL (exact match)
    const byAbsolute = this.byAbsoluteUrl.get(url);
    if (byAbsolute) {
      // Safeguard: нормализуем к web-формату
      return this.toWebPath(byAbsolute.localPath);
    }
    
    // Затем по оригинальному значению
    const byOriginal = this.byOriginalValue.get(url);
    if (byOriginal) {
      return this.toWebPath(byOriginal.localPath);
    }
    
    // Затем по normalized URL (для query param variants)
    const normalized = this.normalizeUrl(url);
    const candidates = this.byNormalizedUrl.get(normalized);
    if (candidates && candidates.length > 0) {
      // Возвращаем первый match (все указывают на один и тот же ресурс)
      return this.toWebPath(candidates[0]!.localPath);
    }
    
    return undefined;
  }

  /**
   * Проверяет наличие URL в registry
   */
  has(url: string): boolean {
    // Exact match
    if (this.byAbsoluteUrl.has(url) || this.byOriginalValue.has(url)) {
      return true;
    }
    
    // Normalized match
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
   * Возвращает только успешно скачанные записи
   * 
   * Используется для генерации manifest, чтобы избежать phantom entries.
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
   * Переписывает URL в HTML строке
   * 
   * Заменяет все вхождения оригинальных URL на локальные пути.
   * Работает с href, src, srcset атрибутами и inline styles.
   * 
   * Поддерживает URL с query params:
   * - /image.jpg?v=1 → localPath
   * - /image.jpg?v=2 → тот же localPath
   * 
   * Удаляет security атрибуты (integrity, crossorigin, nonce) — они ломают
   * локальные ресурсы, так как хеши не совпадают после модификации.
   */
  rewriteHtml(html: string, pageUrl?: string): string {
    let result = html;
    
    for (const entry of this.byAbsoluteUrl.values()) {
      // Заменяем оригинальное значение в кавычках
      const escapedOriginal = escapeRegex(entry.originalValue);
      const escapedAbsolute = escapeRegex(entry.absoluteUrl);
      
      // Двойные кавычки
      result = result.replace(
        new RegExp(`"${escapedOriginal}"`, 'g'),
        `"${this.toWebPath(entry.localPath)}"`,
      );
      result = result.replace(
        new RegExp(`"${escapedAbsolute}"`, 'g'),
        `"${this.toWebPath(entry.localPath)}"`,
      );
      
      // Одинарные кавычки
      result = result.replace(
        new RegExp(`'${escapedOriginal}'`, 'g'),
        `'${this.toWebPath(entry.localPath)}'`,
      );
      result = result.replace(
        new RegExp(`'${escapedAbsolute}'`, 'g'),
        `'${this.toWebPath(entry.localPath)}'`,
      );
    }
    
    // Обработка URL с query params которые не были напрямую зарегистрированы
    // Паттерн: любой URL с query params пробуем найти через normalized matching
    result = this.rewriteQueryParamsUrls(result);
    
    // Обработка inline styles: style="background: url(/assets/bg.jpg)"
    if (pageUrl) {
      result = this.rewriteInlineStyles(result, pageUrl);
    }
    
    // Удаляем security атрибуты для локальных ресурсов
    result = this.cleanupSecurityAttributes(result);
    
    return result;
  }
  
  /**
   * Удаляет security атрибуты из HTML
   * 
   * Эти атрибуты предназначены для CDN ресурсов и ломают локальные файлы:
   * - integrity: проверяет хеш, который изменяется при модификации CSS/JS
   * - crossorigin: требует CORS headers, которых нет у локальных файлов
   * - nonce: одноразовый токен CSP, неактуален для офлайн-копии
   * 
   * Затрагивает: <link>, <script>, и другие элементы с этими атрибутами
   */
  private cleanupSecurityAttributes(html: string): string {
    let result = html;
    
    // Удаляем integrity="..." (sha256, sha384, sha512)
    result = result.replace(/\s+integrity\s*=\s*["'][^"']*["']/gi, '');
    
    // Удаляем crossorigin="..." (anonymous, use-credentials)
    result = result.replace(/\s+crossorigin\s*=\s*["'][^"']*["']/gi, '');
    
    // Удаляем пустой crossorigin (без значения)
    result = result.replace(/\s+crossorigin(?=\s|>|\/)/gi, '');
    
    // Удаляем nonce="..." (CSP токены)
    result = result.replace(/\s+nonce\s*=\s*["'][^"']*["']/gi, '');
    
    return result;
  }

  /**
   * Переписывает URL с query params через normalized matching
   * 
   * Примеры:
   * - <img src="/image.jpg?v=2"> → <img src="assets/.../image.jpg">
   * - <link href="/style.css?version=123"> → <link href="assets/.../style.css">
   */
  private rewriteQueryParamsUrls(html: string): string {
    // Ищем URL с query params в атрибутах src/href
    return html.replace(
      /(?:(?:src|href)=["'])([^"'\s]+\?[^"'\s]+)(?:["'])/gi,
      (match, urlWithPath: string) => {
        const localPath = this.getLocalPath(urlWithPath);
        if (localPath) {
          // Определяем тип кавычек
          const quote = match.includes('"') ? '"' : "'";
          const attr = match.toLowerCase().includes('src=') ? 'src' : 'href';
          return `${attr}=${quote}${localPath}${quote}`;
        }
        return match;
      }
    );
  }

  /**
   * Переписывает url() в inline styles
   */
  private rewriteInlineStyles(html: string, pageUrl: string): string {
    return html.replace(
      /style="([^"]*)"/gi,
      (_match: string, styleContent: string) => {
        const rewritten = styleContent.replace(
          /url\(\s*["']?([^"')]+?)["']?\s*\)/gi,
          (urlMatch: string, urlPath: string) => {
            // Пропускаем data: URLs
            if (urlPath.startsWith('data:')) return urlMatch;
            
            try {
              const absolute = new URL(urlPath, pageUrl).href;
              const local = this.getLocalPath(absolute);
              return local ? `url("${local}")` : urlMatch;
            } catch {
              return urlMatch;
            }
          }
        );
        return `style="${rewritten}"`;
      }
    );
  }

  /**
   * Нормализует URL для matching
   * 
   * Удаляет query params и hash:
   * - https://cdn.com/image.jpg?v=1 → https://cdn.com/image.jpg
   * - /style.css?version=123 → /style.css
   */
  private normalizeUrl(url: string): string {
    try {
      const urlObj = new URL(url, 'https://dummy.local');
      return `${urlObj.origin}${urlObj.pathname}`;
    } catch {
      // Если URL не парсится, возвращаем как есть
      const queryIndex = url.indexOf('?');
      if (queryIndex !== -1) {
        return url.substring(0, queryIndex);
      }
      return url;
    }
  }
  
  /**
   * Нормализует путь к web-формату
   * 
   * ВАЖНО: Гарантирует, что все пути в HTML/CSS/JS используют forward slashes.
   * Это safeguard на случай если путь был создан с обратными слешами.
   */
  private toWebPath(localPath: string): string {
    return localPath.replace(/\\/g, '/');
  }
}
