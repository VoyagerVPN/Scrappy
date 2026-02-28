/**
 * AssetFingerprint Value Object
 *
 * Content-based идентификатор для дедупликации ассетов.
 *
 * SOLID: Single Responsibility Principle
 * Инкапсулирует логику fingerprinting для дедупликации.
 */

import crypto from 'crypto';

/**
 * AssetFingerprint Value Object
 *
 * Идентификатор ассета на основе содержимого.
 * Используется для content-based дедупликации.
 */
export class AssetFingerprint {
  constructor(
    private readonly _basename: string,
    private readonly _size: number,
    private readonly _hash?: string,
  ) {}

  /**
   * Имя файла
   */
  get basename(): string {
    return this._basename;
  }

  /**
   * Размер файла в байтах
   */
  get size(): number {
    return this._size;
  }

  /**
   * Hash содержимого (опционально)
   */
  get hash(): string | undefined {
    return this._hash;
  }

  /**
   * Строковое представление fingerprint
   * Формат: basename:size или basename:size:hash
   */
  get value(): string {
    if (this._hash) {
      return `${this._basename}:${this._size}:${this._hash}`;
    }
    return `${this._basename}:${this._size}`;
  }

  /**
   * Сравнение на равенство (учитывает hash если есть)
   */
  equals(other: AssetFingerprint): boolean {
    // Если есть hash - сравниваем по hash
    if (this._hash && other._hash) {
      return this._hash === other._hash;
    }
    // Иначе сравниваем по basename + size
    return this._basename === other._basename && this._size === other._size;
  }

  /**
   * Сравнение на похожесть (только по basename + size)
   */
  isSimilar(other: AssetFingerprint): boolean {
    return this._basename === other._basename && this._size === other._size;
  }

  /**
   * Строковое представление
   */
  toString(): string {
    return this.value;
  }

  /**
   * JSON представление
   */
  toJSON(): string {
    return this.value;
  }

  /**
   * Создаёт fingerprint из basename и size (быстрый вариант)
   */
  static fromBasenameAndSize(basename: string, size: number): AssetFingerprint {
    return new AssetFingerprint(basename, size);
  }

  /**
   * Создаёт fingerprint из содержимого (точный вариант)
   */
  static fromContent(basename: string, content: Buffer): AssetFingerprint {
    const size = content.length;
    const hash = crypto
      .createHash('md5')
      .update(content)
      .digest('hex')
      .substring(0, 8);

    return new AssetFingerprint(basename, size, hash);
  }

  /**
   * Создаёт fingerprint из строки
   */
  static parse(value: string): AssetFingerprint | null {
    const parts = value.split(':');
    if (parts.length < 2) {
      return null;
    }

    const basename = parts[0];
    if (!basename || basename.length === 0) {
      return null;
    }

    const sizeStr = parts[1];
    if (!sizeStr) {
      return null;
    }

    const size = parseInt(sizeStr, 10);
    if (isNaN(size)) {
      return null;
    }

    const hash = parts.length > 2 && parts[2] ? parts[2] : undefined;
    return new AssetFingerprint(basename, size, hash);
  }
}
