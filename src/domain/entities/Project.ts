/**
 * Project Entity
 *
 * Domain entity, представляющий заскрапленный проект.
 *
 * SOLID: Single Responsibility Principle
 * Инкапсулирует логику работы с проектом.
 */

import type { Url } from '../value-objects/Url';
import type { FilePath } from '../value-objects/FilePath';
import type { Page } from './Page';
import type { Asset } from './Asset';

/**
 * Props для создания Project
 */
export interface ProjectProps {
  /** Уникальный идентификатор проекта */
  readonly id: string;
  /** Имя проекта */
  readonly name: string;
  /** Базовый URL оригинального сайта */
  readonly baseUrl: Url;
  /** Корневая директория проекта */
  readonly rootPath: FilePath;
  /** Страницы проекта */
  readonly pages: readonly Page[];
  /** Ассеты проекта */
  readonly assets: readonly Asset[];
  /** Дата создания */
  readonly createdAt: Date;
  /** Дата последнего обновления */
  readonly updatedAt: Date;
}

/**
 * Project Entity
 *
 * Immutable entity для представления заскрапленного проекта.
 */
export class Project {
  private readonly _props: ProjectProps;

  constructor(props: ProjectProps) {
    this._props = Object.freeze({
      ...props,
      pages: Object.freeze([...props.pages]),
      assets: Object.freeze([...props.assets]),
      createdAt: new Date(props.createdAt),
      updatedAt: new Date(props.updatedAt),
    });
  }

  /** Уникальный идентификатор */
  get id(): string {
    return this._props.id;
  }

  /** Имя проекта */
  get name(): string {
    return this._props.name;
  }

  /** Базовый URL оригинального сайта */
  get baseUrl(): Url {
    return this._props.baseUrl;
  }

  /** Корневая директория проекта */
  get rootPath(): FilePath {
    return this._props.rootPath;
  }

  /** Страницы проекта */
  get pages(): readonly Page[] {
    return this._props.pages;
  }

  /** Ассеты проекта */
  get assets(): readonly Asset[] {
    return this._props.assets;
  }

  /** Дата создания */
  get createdAt(): Date {
    return this._props.createdAt;
  }

  /** Дата последнего обновления */
  get updatedAt(): Date {
    return this._props.updatedAt;
  }

  /** Количество страниц */
  get pagesCount(): number {
    return this._props.pages.length;
  }

  /** Количество ассетов */
  get assetsCount(): number {
    return this._props.assets.length;
  }

  /** Общий размер ассетов в байтах */
  get totalAssetsSize(): number {
    return this._props.assets.reduce((sum, asset) => sum + asset.size, 0);
  }

  /** Путь к React версии */
  get reactPath(): FilePath | null {
    const reactDir = this._props.rootPath.join('react');
    return reactDir;
  }

  /**
   * Проверяет, есть ли React компоненты
   */
  hasReactComponents(): boolean {
    // Проверяется наличие react директории
    return this._props.assets.some(
      (asset) => asset.localPath.normalized.includes('/react/'),
    );
  }

  /**
   * Возвращает корневую страницу (depth = 0)
   */
  getRootPage(): Page | undefined {
    return this._props.pages.find((page) => page.isRoot());
  }

  /**
   * Возвращает страницу по URL
   */
  getPageByUrl(url: Url): Page | undefined {
    return this._props.pages.find((page) => page.url.equals(url));
  }

  /**
   * Возвращает ассет по URL
   */
  getAssetByUrl(url: Url): Asset | undefined {
    return this._props.assets.find((asset) => asset.url.equals(url));
  }

  /**
   * Возвращает ассеты по категории
   */
  getAssetsByCategory(category: string): readonly Asset[] {
    return this._props.assets.filter((asset) => asset.category === category);
  }

  /**
   * Возвращает скачанные ассеты
   */
  getDownloadedAssets(): readonly Asset[] {
    return this._props.assets.filter((asset) => asset.downloaded);
  }

  /**
   * Создаёт копию с добавленными страницами
   */
  withPages(newPages: readonly Page[]): Project {
    return new Project({
      ...this._props,
      pages: [...this._props.pages, ...newPages],
      updatedAt: new Date(),
    });
  }

  /**
   * Создаёт копию с добавленными ассетами
   */
  withAssets(newAssets: readonly Asset[]): Project {
    return new Project({
      ...this._props,
      assets: [...this._props.assets, ...newAssets],
      updatedAt: new Date(),
    });
  }

  /**
   * Создаёт копию с обновлённой датой
   */
  touch(): Project {
    return new Project({
      ...this._props,
      updatedAt: new Date(),
    });
  }

  /**
   * Сравнение на равенство по id
   */
  equals(other: Project): boolean {
    return this._props.id === other.id;
  }

  /**
   * Сериализация в JSON
   */
  toJSON(): Record<string, unknown> {
    return {
      id: this._props.id,
      name: this._props.name,
      baseUrl: this._props.baseUrl.href,
      rootPath: this._props.rootPath.normalized,
      pagesCount: this._props.pages.length,
      assetsCount: this._props.assets.length,
      totalAssetsSize: this.totalAssetsSize,
      createdAt: this._props.createdAt.toISOString(),
      updatedAt: this._props.updatedAt.toISOString(),
    };
  }
}
