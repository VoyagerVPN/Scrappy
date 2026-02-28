/**
 * Интерфейс детектора HTML компонентов
 *
 * SOLID: Interface Segregation Principle (ISP)
 * Только методы, относящиеся к детекции компонентов
 */

import type { Page } from 'playwright';
import type { ComponentManifest } from '../types/analysis.types';

export interface IHtmlComponentDetector {
  /**
   * Детектирует компоненты на странице
   * Использует Playwright page.evaluate() - НЕТ дополнительных зависимостей
   *
   * @param page - Playwright Page объект
   * @param baseUrl - Базовый URL для разрешения относительных путей
   * @returns ComponentManifest с обнаруженными компонентами
   */
  detectFromPage(page: Page, baseUrl: string): Promise<ComponentManifest>;

  /**
   * Детектирует компоненты из HTML строки
   * Для уже скачанного контента (менее точно чем detectFromPage)
   *
   * @param html - HTML содержимое
   * @param baseUrl - Базовый URL
   * @returns ComponentManifest с обнаруженными компонентами
   */
  detectFromHtml(html: string, baseUrl: string): ComponentManifest;
}
