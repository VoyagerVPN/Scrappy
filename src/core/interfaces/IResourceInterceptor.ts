/**
 * Resource Interceptor Interface
 * 
 * SOLID: Interface Segregation Principle (ISP)
 * Минимальный интерфейс для перехвата сетевых ресурсов.
 */

import type { Page } from 'playwright';

export interface IResourceInterceptor {
  /**
   * Подключает перехватчик к странице.
   * ВАЖНО: Должен вызываться ДО page.goto()
   */
  attach(page: Page): Promise<void>;
  
  /**
   * Возвращает количество захваченных ресурсов
   */
  getCapturedCount(): number;
  
  /**
   * Сбрасывает счётчики для новой страницы
   */
  reset(): void;
  
  /**
   * Скачивает все захваченные ресурсы
   */
  flushPendingDownloads(): Promise<void>;
}
