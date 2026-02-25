/**
 * WebGL Detector
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Определяет наличие WebGL на странице и ждёт его инициализации.
 */

import type { Page } from 'playwright';

/**
 * Проверяет, является ли страница WebGL-приложением
 */
export async function isWebGlPage(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    // Проверяем наличие WebGL canvas
    const canvas = document.querySelector('canvas');
    if (!canvas) return false;
    
    // Проверяем WebGL контекст
    const gl = canvas.getContext('webgl') || canvas.getContext('webgl2');
    return gl !== null;
  });
}

/**
 * Ждёт готовности WebGL canvas
 * 
 * Проверяет:
 * 1. Canvas существует
 * 2. Canvas имеет ненулевые размеры
 * 3. Страница имеет класс is-ready (Lusion pattern)
 * ИЛИ canvas видим
 */
export async function waitForWebGlReady(page: Page, timeout = 30000): Promise<void> {
  await page.waitForFunction(() => {
    const canvas = document.querySelector('canvas');
    if (!canvas) return false;
    
    // Canvas должен иметь ненулевые размеры
    if (canvas.width === 0 || canvas.height === 0) return false;
    
    // Проверяем is-ready класс (Lusion pattern)
    if (document.documentElement.classList.contains('is-ready')) return true;
    
    // Или проверяем что canvas видим
    return canvas.offsetWidth > 0 && canvas.offsetHeight > 0;
  }, { timeout });
}

/**
 * Получает информацию о WebGL контексте
 */
export async function getWebGlInfo(page: Page): Promise<{
  hasWebGl: boolean;
  hasWebGl2: boolean;
  canvasSize: { width: number; height: number } | null;
}> {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas') as HTMLCanvasElement;
    if (!canvas) {
      return { hasWebGl: false, hasWebGl2: false, canvasSize: null };
    }
    
    const gl1 = canvas.getContext('webgl');
    const gl2 = canvas.getContext('webgl2');
    
    return {
      hasWebGl: gl1 !== null,
      hasWebGl2: gl2 !== null,
      canvasSize: { width: canvas.width, height: canvas.height },
    };
  });
}
