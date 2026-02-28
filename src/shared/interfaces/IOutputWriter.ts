/**
 * Интерфейс записи результатов
 *
 * Контракт для сохранения HTML файлов и ассетов в файловую систему.
 */

export interface IOutputWriter {
  /**
   * Устанавливает базовый URL для генераторов (manifest, service worker)
   */
  setBaseUrl(url: string): void;

  /**
   * Записывает HTML файл
   */
  writeHtml(url: string, content: string, originDomain?: string): Promise<void>;

  /**
   * Записывает файл ассета
   */
  writeAsset(localPath: string, content: Buffer): Promise<void>;

  /**
   * Сохраняет страницу (для стратегий краулинга)
   */
  savePage(pageData: { url: string; html: string; depth: number; isExternal: boolean }): Promise<void>;

  /**
   * Финализирует запись (записывает индексы, закрывает потоки)
   */
  finalize(): Promise<void>;
}
