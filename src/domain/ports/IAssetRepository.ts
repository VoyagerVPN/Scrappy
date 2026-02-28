/**
 * IAssetRepository
 *
 * Port (интерфейс) для репозитория ассетов.
 * Определяет контракт для хранения и поиска ассетов.
 *
 * SOLID:
 * - ISP: Минимальный набор методов
 * - DIP: Абстракция для инфраструктурного слоя
 */

import type { Asset } from '../entities/Asset';
import type { Url } from '../value-objects/Url';
import type { AssetFingerprint } from '../value-objects/AssetFingerprint';

/**
 * IAssetRepository
 *
 * Интерфейс репозитория для работы с ассетами.
 * Реализации: FileAssetRepository, InMemoryAssetRepository (tests).
 */
export interface IAssetRepository {
  /**
   * Регистрирует новый ассет
   *
   * @param asset - Ассет для регистрации
   */
  register(asset: Asset): Promise<void>;

  /**
   * Находит ассет по URL
   *
   * @param url - URL ассета
   * @returns Ассет или undefined
   */
  findByUrl(url: Url): Promise<Asset | undefined>;

  /**
   * Находит ассет по fingerprint
   *
   * @param fingerprint - Fingerprint ассета
   * @returns Ассет или undefined
   */
  findByFingerprint(fingerprint: AssetFingerprint): Promise<Asset | undefined>;

  /**
   * Возвращает все скачанные ассеты
   *
   * @returns Массив скачанных ассетов
   */
  getDownloaded(): Promise<readonly Asset[]>;

  /**
   * Возвращает все зарегистрированные ассеты
   *
   * @returns Массив всех ассетов
   */
  getAll(): Promise<readonly Asset[]>;

  /**
   * Возвращает количество ассетов
   */
  count(): Promise<number>;

  /**
   * Обновляет ассет (полная замена)
   *
   * @param asset - Ассет с обновлёнными данными
   */
  update(asset: Asset): Promise<void>;

  /**
   * Проверяет наличие ассета по URL
   *
   * @param url - URL ассета
   */
  has(url: Url): Promise<boolean>;

  /**
   * Очищает репозиторий
   */
  clear(): Promise<void>;
}
