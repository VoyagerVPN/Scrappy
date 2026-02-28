/**
 * Smart Wait Strategy
 * 
 * Умная стратегия ожидания страницы с graceful degradation.
 * Адаптируется под тип сайта (static, SPA, Webflow, WebGL).
 * 
 * Фазы ожидания:
 * 1. domcontentloaded (обязательно)
 * 2. load (timeout 15s)
 * 3. networkidle (timeout 5s)
 * 4. SPA Detection + Adaptive Delay
 * 5. MutationObserver (для SPA)
 * 6. Font loading (опционально)
 * 7. WebGL canvas initialization (для Three.js сайтов)
 */

import type { Page } from 'playwright';
import type { ILogger } from '@core/interfaces/ILogger';
import { detectSpaType, SPA_DELAYS, type SpaType } from './SPADetector';
import { waitForDomStability } from './DomStability';
import { waitForFonts } from './FontLoader';
import { isWebGlPage, waitForWebGlReady } from '../utils/WebGlDetector';

/**
 * Конфигурация стратегии ожидания
 */
export interface WaitConfig {
  /** Timeout для load события (default: 15000ms) */
  loadTimeout: number;
  /** Timeout для networkidle (default: 5000ms) */
  networkIdleTimeout: number;
  /** Базовая финальная задержка (default: 2000ms) */
  finalDelay: number;
  /** Использовать MutationObserver для SPA (default: true) */
  useMutationObserver: boolean;
  /** Проверять загрузку шрифтов (default: true) */
  checkFonts: boolean;
  /** Timeout для WebGL инициализации (default: 30000ms) */
  webGlTimeout: number;
}

/**
 * Конфигурация по умолчанию
 */
const DEFAULT_CONFIG: WaitConfig = {
  loadTimeout: 15000,
  networkIdleTimeout: 5000,
  finalDelay: 2000,
  useMutationObserver: true,
  checkFonts: true,
  webGlTimeout: 30000,
};

/**
 * Умное ожидание готовности страницы
 * 
 * Graceful degradation: timeout на любом этапе не является ошибкой.
 * Адаптируется под тип сайта (static, SPA, animated, WebGL).
 * 
 * @param page - Playwright Page объект
 * @param config - конфигурация ожидания
 * @param logger - логгер для вывода информации
 */
export async function waitForPageReady(
  page: Page,
  config: Partial<WaitConfig> = {},
  logger?: ILogger,
): Promise<void> {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  
  // Phase 1: DOM гарантированно доступен
  await page.waitForLoadState('domcontentloaded');
  logger?.info('Page ready: domcontentloaded');
  
  // Phase 2: Критичные ресурсы (с timeout)
  try {
    await page.waitForLoadState('load', { timeout: cfg.loadTimeout });
    logger?.info('Page ready: load');
  } catch {
    logger?.info('Load timeout - continuing with partial resources');
  }
  
  // Phase 3: NetworkIdle (graceful degradation)
  // Для SPA/animated сайтов может не наступить - это нормально
  // Для Wix сайтов networkidle почти никогда не наступает - пропускаем
  let spaType: SpaType = 'static';
  try {
    spaType = await detectSpaType(page);
  } catch {
    // Ignore detection errors
  }
  
  // Пропускаем networkidle для Wix и Tilda - они имеют постоянную network активность
  if (spaType !== 'wix' && spaType !== 'tilda') {
    try {
      await page.waitForLoadState('networkidle', { timeout: cfg.networkIdleTimeout });
      logger?.info('Page ready: networkidle');
    } catch {
      logger?.info('Network activity persists - expected for SPA/animated sites');
    }
  } else {
    logger?.info('Skipping networkidle for SPA platform', { spaType });
  }
  
  // Phase 4: SPA Detection + Adaptive Delay
  if (spaType !== 'static') {
    logger?.info('SPA detected', { type: spaType });
  }
  
  const delay = SPA_DELAYS[spaType] ?? cfg.finalDelay;
  await page.waitForTimeout(delay);
  logger?.info('Final delay completed', { delay, spaType });
  
  // Phase 5: MutationObserver для SPA
  if (cfg.useMutationObserver && spaType !== 'static') {
    try {
      await waitForDomStability(page);
      logger?.info('DOM stabilized');
    } catch {
      logger?.info('DOM stability timeout - continuing');
    }
  }
  
  // Phase 6: Font loading
  if (cfg.checkFonts) {
    try {
      await waitForFonts(page);
      logger?.info('Fonts loaded');
    } catch {
      // Ignore font errors
    }
  }
  
  // Phase 7: WebGL initialization (для Three.js сайтов)
  try {
    const isWebGl = await isWebGlPage(page);
    if (isWebGl) {
      logger?.info('WebGL page detected, waiting for canvas init');
      await waitForWebGlReady(page, cfg.webGlTimeout);
      logger?.info('WebGL canvas ready');
    }
  } catch {
    logger?.info('WebGL detection/init timeout - continuing');
  }
}
