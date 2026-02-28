/**
 * AssetDeduplicationService
 *
 * Domain service для content-based дедупликации ассетов.
 * Использует AssetFingerprint value object.
 *
 * SOLID:
 * - SRP: Только дедупликация по fingerprint
 * - DIP: Зависит от абстракции (AssetFingerprint)
 */

import type { Asset } from '../entities/Asset';
import { AssetFingerprint } from '../value-objects/AssetFingerprint';

/**
 * Результат проверки дедупликации
 */
export interface DeduplicationResult {
  /** Является ли дубликатом */
  readonly isDuplicate: boolean;
  /** Локальный путь (существующий или новый) */
  readonly localPath: string;
  /** Fingerprint файла */
  readonly fingerprint: AssetFingerprint;
  /** Путь к оригинальному файлу (для дубликатов) */
  readonly originalPath?: string;
}

/**
 * Статистика дедупликации
 */
export interface DeduplicationStats {
  /** Количество уникальных fingerprint'ов */
  readonly totalFingerprints: number;
  /** Количество найденных дубликатов */
  readonly duplicatesFound: number;
  /** Количество пропущенных скачиваний */
  readonly downloadsSkipped: number;
  /** Экономия места в байтах */
  readonly bytesSaved: number;
}

/**
 * AssetDeduplicationService
 *
 * Domain service для дедупликации ассетов по fingerprint.
 * Fingerprint = basename:size (99% точность для CDN ассетов).
 */
export class AssetDeduplicationService {
  // fingerprint → localPath
  private readonly fingerprints = new Map<string, string>();

  // fingerprint → size (для статистики)
  private readonly fingerprintSizes = new Map<string, number>();

  // Счётчики статистики
  private duplicatesFound = 0;
  private downloadsSkipped = 0;
  private bytesSaved = 0;

  /**
   * Проверяет ассет на дубликат
   *
   * @param asset - Ассет для проверки
   * @param proposedLocalPath - Предлагаемый локальный путь
   * @returns Результат проверки
   */
  check(asset: Asset, proposedLocalPath: string): DeduplicationResult {
    const fingerprint = this.createFingerprint(asset);
    const fingerprintValue = fingerprint.value;

    // Проверяем существующий fingerprint
    const existingPath = this.fingerprints.get(fingerprintValue);

    if (existingPath) {
      this.duplicatesFound++;
      this.downloadsSkipped++;
      this.bytesSaved += asset.size;

      return {
        isDuplicate: true,
        localPath: existingPath,
        fingerprint,
        originalPath: existingPath,
      };
    }

    // Регистрируем новый fingerprint
    this.fingerprints.set(fingerprintValue, proposedLocalPath);
    this.fingerprintSizes.set(fingerprintValue, asset.size);

    return {
      isDuplicate: false,
      localPath: proposedLocalPath,
      fingerprint,
    };
  }

  /**
   * Регистрирует fingerprint без проверки
   */
  register(asset: Asset, localPath: string): void {
    const fingerprint = this.createFingerprint(asset);
    this.fingerprints.set(fingerprint.value, localPath);
    this.fingerprintSizes.set(fingerprint.value, asset.size);
  }

  /**
   * Проверяет наличие fingerprint
   */
  has(fingerprint: AssetFingerprint): boolean {
    return this.fingerprints.has(fingerprint.value);
  }

  /**
   * Возвращает путь по fingerprint
   */
  getPath(fingerprint: AssetFingerprint): string | undefined {
    return this.fingerprints.get(fingerprint.value);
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
  getStats(): DeduplicationStats {
    return {
      totalFingerprints: this.fingerprints.size,
      duplicatesFound: this.duplicatesFound,
      downloadsSkipped: this.downloadsSkipped,
      bytesSaved: this.bytesSaved,
    };
  }

  /**
   * Сбрасывает статистику (для новых проектов)
   */
  reset(): void {
    this.fingerprints.clear();
    this.fingerprintSizes.clear();
    this.duplicatesFound = 0;
    this.downloadsSkipped = 0;
    this.bytesSaved = 0;
  }

  /**
   * Создаёт fingerprint для ассета
   */
  private createFingerprint(asset: Asset): AssetFingerprint {
    // Если у ассета уже есть fingerprint - используем его
    if (asset.fingerprint) {
      return asset.fingerprint;
    }

    // Иначе создаём из basename и size
    const basename = asset.filename;
    return AssetFingerprint.fromBasenameAndSize(basename, asset.size);
  }
}
