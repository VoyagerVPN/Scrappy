/**
 * Обработка cookie consent
 * 
 * Автоматический accept cookie-баннеров.
 */

import type { Page } from 'playwright';
import { COOKIE_CONSENT_SELECTORS } from '@core/constants/selectors';

/**
 * Обрабатывает cookie consent баннер
 */
export async function handleCookieConsent(page: Page): Promise<void> {
  // Ждём появления баннера
  await page.waitForTimeout(1000);

  for (const selector of COOKIE_CONSENT_SELECTORS) {
    try {
      const element = page.locator(selector).first();
      if (await element.isVisible({ timeout: 500 })) {
        await element.click();
        await page.waitForTimeout(500);
        return;
      }
    } catch {
      // Селектор не найден — продолжаем
    }
  }
}
