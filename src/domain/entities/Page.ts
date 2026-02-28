/**
 * Page Entity
 *
 * Domain entity, представляющий проскрапленную HTML страницу.
 *
 * SOLID: Single Responsibility Principle
 * Инкапсулирует логику работы со страницей.
 */

import type { Url } from '../value-objects/Url';
import type { FilePath } from '../value-objects/FilePath';

/**
 * Props для создания Page
 */
export interface PageProps {
  /** URL страницы */
  readonly url: Url;
  /** Локальный путь к HTML файлу */
  readonly localPath: FilePath;
  /** HTML содержимое (с переписанными ссылками) */
  readonly html: string;
  /** Найденные ссылки на другие страницы */
  readonly links: readonly Url[];
  /** Найденные ассеты */
  readonly assetUrls: readonly Url[];
  /** Глубина от стартовой страницы */
  readonly depth: number;
}

/**
 * Page Entity
 *
 * Immutable entity для представления HTML страницы.
 */
export class Page {
  private readonly _props: PageProps;

  constructor(props: PageProps) {
    this._props = Object.freeze({
      ...props,
      links: Object.freeze([...props.links]),
      assetUrls: Object.freeze([...props.assetUrls]),
    });
  }

  /** URL страницы */
  get url(): Url {
    return this._props.url;
  }

  /** Локальный путь к HTML файлу */
  get localPath(): FilePath {
    return this._props.localPath;
  }

  /** HTML содержимое */
  get html(): string {
    return this._props.html;
  }

  /** Найденные ссылки на другие страницы */
  get links(): readonly Url[] {
    return this._props.links;
  }

  /** Найденные ассеты */
  get assetUrls(): readonly Url[] {
    return this._props.assetUrls;
  }

  /** Глубина от стартовой страницы */
  get depth(): number {
    return this._props.depth;
  }

  /** Имя файла HTML */
  get filename(): string {
    return this._props.localPath.basename;
  }

  /** Размер HTML в байтах */
  get size(): number {
    return Buffer.byteLength(this._props.html, 'utf8');
  }

  /** Количество найденных ссылок */
  get linksCount(): number {
    return this._props.links.length;
  }

  /** Количество найденных ассетов */
  get assetsCount(): number {
    return this._props.assetUrls.length;
  }

  /**
   * Проверяет, является ли страница корневой (depth = 0)
   */
  isRoot(): boolean {
    return this._props.depth === 0;
  }

  /**
   * Создаёт копию с новым HTML
   */
  withHtml(html: string): Page {
    return new Page({
      ...this._props,
      html,
    });
  }

  /**
   * Создаёт копию с новыми ссылками
   */
  withLinks(links: readonly Url[]): Page {
    return new Page({
      ...this._props,
      links,
    });
  }

  /**
   * Создаёт копию с новыми ассетами
   */
  withAssetUrls(assetUrls: readonly Url[]): Page {
    return new Page({
      ...this._props,
      assetUrls,
    });
  }

  /**
   * Сравнение на равенство по URL
   */
  equals(other: Page): boolean {
    return this._props.url.equals(other.url);
  }

  /**
   * Сериализация в JSON
   */
  toJSON(): Record<string, unknown> {
    return {
      url: this._props.url.href,
      localPath: this._props.localPath.normalized,
      htmlLength: this._props.html.length,
      linksCount: this._props.links.length,
      assetsCount: this._props.assetUrls.length,
      depth: this._props.depth,
    };
  }
}
