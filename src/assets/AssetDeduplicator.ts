/**
 * Asset Deduplicator
 * 
 * Content-based дедупликация ассетов по fingerprint.
 * Fingerprint = basename:size (без скачивания тела для проверки).
 * 
 * Согласно анализу kimi3.md:
 * - Filename + Size даёт 99% точность для CDN ассетов
 * - Не требует отдельных HEAD запросов (размер получаем при GET)
 */

import path from 'path';

/**
 * Результат проверки дедупликатора
 */
export interface DedupResult {
  /** Является ли дубликатом */
  isDuplicate: boolean;
  /** Локальный путь (существующий или новый) */
  localPath: string;
  /** Fingerprint файла */
  fingerprint: string;
}

/**
 * Дедупликатор ассетов по fingerprint
 * 
 * SOLID:
 * - SRP: Только дедупликация по fingerprint
 * - OCP: Можно расширить для content-based hashing
 */
export class AssetDeduplicator {
  // fingerprint → localPath
  private readonly fingerprints = new Map<string, string>();
  
  // basename → Set<fingerprint> (для статистики)
  private readonly basenameIndex = new Map<string, Set<string>>();

  /**
   * Генерирует fingerprint для URL и размера
   * 
   * @param url - URL ассета
   * @param size - размер файла в байтах
   * @returns fingerprint строка
   */
  generateFingerprint(url: string, size: number): string {
    const basename = this.extractBasename(url);
    return `${basename}:${size}`;
  }

  /**
   * Проверяет, является ли файл дубликатом
   * 
   * @param url - URL ассета
   * @param size - размер файла
   * @param localPath - предлагаемый локальный путь
   * @returns результат проверки
   */
  check(url: string, size: number, localPath: string): DedupResult {
    const fingerprint = this.generateFingerprint(url, size);
    const basename = this.extractBasename(url);
    
    // Проверяем существующий fingerprint
    const existingPath = this.fingerprints.get(fingerprint);
    
    if (existingPath) {
      return {
        isDuplicate: true,
        localPath: existingPath,
        fingerprint,
      };
    }
    
    // Регистрируем новый fingerprint
    this.fingerprints.set(fingerprint, localPath);
    
    // Обновляем индекс basename
    if (!this.basenameIndex.has(basename)) {
      this.basenameIndex.set(basename, new Set());
    }
    this.basenameIndex.get(basename)!.add(fingerprint);
    
    return {
      isDuplicate: false,
      localPath,
      fingerprint,
    };
  }

  /**
   * Извлекает basename из URL
   */
  private extractBasename(url: string): string {
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      return path.basename(pathname);
    } catch {
      // Fallback для некорректных URL
      const parts = url.split('/');
      return parts[parts.length - 1] || 'unknown';
    }
  }

  /**
   * Возвращает количество уникальных fingerprint'ов
   */
  get size(): number {
    return this.fingerprints.size;
  }

  /**
   * Возвращает статистику дедупликации
   */
  getStats(): { totalFingerprints: number; duplicatesByBasename: number } {
    let duplicatesByBasename = 0;
    
    for (const [, fingerprints] of this.basenameIndex) {
      if (fingerprints.size > 1) {
        duplicatesByBasename += fingerprints.size - 1;
      }
    }
    
    return {
      totalFingerprints: this.fingerprints.size,
      duplicatesByBasename,
    };
  }

  /**
   * Проверяет наличие fingerprint
   */
  has(fingerprint: string): boolean {
    return this.fingerprints.has(fingerprint);
  }

  /**
   * Возвращает путь по fingerprint
   */
  get(fingerprint: string): string | undefined {
    return this.fingerprints.get(fingerprint);
  }
}
