/**
 * Font Loading Check
 * 
 * Ожидание загрузки кастомных шрифтов для typography-сайтов.
 * Предотвращает FOUT (Flash of Unstyled Text) при скраппинге.
 */

import type { Page } from 'playwright';

/**
 * Проверяет наличие кастомных шрифтов и ждёт их загрузки
 * 
 * Использует CSS Font Loading API (document.fonts.ready).
 * Критично для visual regression testing и typography-сайтов.
 * 
 * @param page - Playwright Page объект
 */
export async function waitForFonts(page: Page): Promise<void> {
  const hasCustomFonts = await page.evaluate(
    () =>
      document.fonts.size > 0 ||
      document.querySelectorAll('link[rel="preload"][as="font"]').length > 0,
  );
  
  if (hasCustomFonts) {
    await page.evaluate(() => document.fonts.ready);
  }
}
