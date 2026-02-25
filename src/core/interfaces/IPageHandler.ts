/**
 * Интерфейс обработчика страницы
 * 
 * Контракт для обработки одной страницы в процессе краулинга.
 */

import type { Page } from 'playwright';
import type { PageContext, PageResult } from '../types/crawler.types';

export interface IPageHandler {
  /**
   * Обрабатывает страницу и возвращает результат
   */
  handle(page: Page, context: PageContext): Promise<PageResult>;
}
