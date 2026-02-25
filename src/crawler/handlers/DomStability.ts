/**
 * DOM Stability Detection
 * 
 * MutationObserver-based определение стабилизации DOM.
 * Только для SPA, с ограниченным scope для производительности.
 */

import type { Page } from 'playwright';

/**
 * Опции для waitForDomStability
 */
export interface DomStabilityOptions {
  /** Время без изменений для считания DOM стабильным (default: 2000ms) */
  stabilityTime?: number;
  /** Максимальное время ожидания (default: 30000ms) */
  timeout?: number;
}

/**
 * Ждёт стабилизации DOM с помощью MutationObserver
 * 
 * Ограничивает scope наблюдения (main или body) для производительности.
 * Игнорирует изменения атрибутов (только структура).
 * 
 * @param page - Playwright Page объект
 * @param options - опции ожидания
 */
export async function waitForDomStability(
  page: Page,
  options?: DomStabilityOptions,
): Promise<void> {
  const stabilityTime = options?.stabilityTime ?? 2000;
  const timeout = options?.timeout ?? 30000;
  
  await page.evaluate(
    ({ stabilityTime, timeout }) => {
      return new Promise<void>((resolve) => {
        // Ограничиваем scope - main или body
        const target = document.querySelector('main') || document.body;
        let stabilityTimer: number;
        let hardTimeout: number;
        
        const observer = new MutationObserver(() => {
          clearTimeout(stabilityTimer);
          stabilityTimer = setTimeout(() => {
            observer.disconnect();
            clearTimeout(hardTimeout);
            resolve();
          }, stabilityTime) as unknown as number;
        });
        
        // Минимальная конфигурация (attributes: false для производительности)
        observer.observe(target, {
          childList: true,
          subtree: true,
          attributes: false,
        });
        
        // Hard limit - предотвращает вечное ожидание
        hardTimeout = setTimeout(() => {
          observer.disconnect();
          resolve();
        }, timeout) as unknown as number;
      });
    },
    { stabilityTime, timeout },
  );
}
