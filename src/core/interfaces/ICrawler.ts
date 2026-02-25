/**
 * Интерфейс краулера
 * 
 * Контракт для основного процесса краулинга.
 */

import type { CrawlerConfig } from '../types/config.types';
import type { CrawlResult } from '../types/crawler.types';

export interface ICrawler {
  /**
   * Запускает краулинг сайта
   */
  crawl(baseUrl: string, config: CrawlerConfig): Promise<CrawlResult>;
}
