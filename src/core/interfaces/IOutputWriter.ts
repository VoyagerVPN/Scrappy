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
   * Финализирует запись (записывает индексы, закрывает потоки)
   */
  finalize(): Promise<void>;
}
