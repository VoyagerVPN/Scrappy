/**
 * Asset Entity
 *
 * Domain entity, представляющий скачанный/скачиваемый файл.
 *
 * SOLID: Single Responsibility Principle
 * Инкапсулирует логику работы с ассетом.
 */

import type { Url } from '../value-objects/Url';
import type { FilePath } from '../value-objects/FilePath';
import type { AssetFingerprint } from '../value-objects/AssetFingerprint';
import type { AssetCategory } from '../../core/types/asset.types';

/**
 * Props для создания Asset
 */
export interface AssetProps {
  /** URL ассета */
  readonly url: Url;
  /** Локальный путь */
  readonly localPath: FilePath;
  /** Размер в байтах */
  readonly size: number;
  /** Content-Type */
  readonly contentType: string;
  /** Категория ассета */
  readonly category: AssetCategory;
  /** Скачан ли файл */
  readonly downloaded: boolean;
  /** Fingerprint для дедупликации */
  readonly fingerprint?: AssetFingerprint;
}

/**
 * Asset Entity
 *
 * Immutable entity для представления файла ассета.
 */
export class Asset {
  private readonly _props: AssetProps;

  constructor(props: AssetProps) {
    this._props = Object.freeze({ ...props });
  }

  /** URL ассета */
  get url(): Url {
    return this._props.url;
  }

  /** Локальный путь */
  get localPath(): FilePath {
    return this._props.localPath;
  }

  /** Размер в байтах */
  get size(): number {
    return this._props.size;
  }

  /** Content-Type */
  get contentType(): string {
    return this._props.contentType;
  }

  /** Категория ассета */
  get category(): AssetCategory {
    return this._props.category;
  }

  /** Скачан ли файл */
  get downloaded(): boolean {
    return this._props.downloaded;
  }

  /** Fingerprint для дедупликации */
  get fingerprint(): AssetFingerprint | undefined {
    return this._props.fingerprint;
  }

  /** Имя файла */
  get filename(): string {
    return this._props.localPath.basename;
  }

  /** Расширение файла (без точки) */
  get extension(): string {
    return this._props.localPath.extension;
  }

  /**
   * Создаёт копию с флагом downloaded = true
   */
  markAsDownloaded(): Asset {
    return new Asset({
      ...this._props,
      downloaded: true,
    });
  }

  /**
   * Создаёт копию с новым fingerprint
   */
  withFingerprint(fingerprint: AssetFingerprint): Asset {
    return new Asset({
      ...this._props,
      fingerprint,
    });
  }

  /**
   * Создаёт копию с новым размером
   */
  withSize(size: number): Asset {
    return new Asset({
      ...this._props,
      size,
    });
  }

  /**
   * Проверяет, является ли ассет CSS файлом
   */
  isCss(): boolean {
    return this._props.category === 'css';
  }

  /**
   * Проверяет, является ли ассет JavaScript файлом
   */
  isJs(): boolean {
    return this._props.category === 'js';
  }

  /**
   * Проверяет, является ли ассет изображением
   */
  isImage(): boolean {
    return this._props.category === 'images';
  }

  /**
   * Проверяет, является ли ассет шрифтом
   */
  isFont(): boolean {
    return this._props.category === 'fonts';
  }

  /**
   * Проверяет, является ли ассет медиа (видео/аудио)
   */
  isMedia(): boolean {
    return this._props.category === 'media';
  }

  /**
   * Сравнение на равенство по URL
   */
  equals(other: Asset): boolean {
    return this._props.url.equals(other.url);
  }

  /**
   * Сериализация в JSON
   */
  toJSON(): Record<string, unknown> {
    return {
      url: this._props.url.href,
      localPath: this._props.localPath.normalized,
      size: this._props.size,
      contentType: this._props.contentType,
      category: this._props.category,
      downloaded: this._props.downloaded,
      fingerprint: this._props.fingerprint?.value,
    };
  }
}
