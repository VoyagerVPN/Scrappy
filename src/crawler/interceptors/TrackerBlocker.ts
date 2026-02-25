/**
 * Блокировка трекеров и рекламы
 * 
 * Использует Playwright route interception.
 */

import type { Page } from 'playwright';
import { TRACKER_PATTERNS } from '@core/constants/blocklist';

/**
 * Применяет блокировку трекеров к странице
 */
export async function applyTrackerBlocker(page: Page): Promise<void> {
  await page.route('**/*', (route) => {
    const url = route.request().url();
    
    // Проверяем совпадение с паттернами
    for (const pattern of TRACKER_PATTERNS) {
      if (matchGlob(pattern, url)) {
        route.abort('blockedbyclient');
        return;
      }
    }
    
    route.continue();
  });
}

/**
 * Простой матчинг glob-паттернов
 */
function matchGlob(pattern: string, text: string): boolean {
  const regex = pattern
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '.');
  return new RegExp(regex).test(text);
}
