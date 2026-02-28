/**
 * HTML Capture
 * 
 * Захватывает HTML со страницы с обработкой анимаций и очисткой DOM.
 * SOLID: Single Responsibility Principle — только захват HTML.
 * 
 * Порядок действий:
 * 1. DomCleanup — удаляет скрытые дубликаты в контексте браузера
 * 2. page.content() — захват HTML
 * 3. AnimationStateReset — постобработка (сброс inline transforms)
 */

import type { Page } from 'playwright';
import type { ILogger } from '@core/interfaces/ILogger';
import { AnimationStateReset } from './AnimationStateReset';
import { DomCleanup } from './DomCleanup';

/**
 * Результат захвата HTML
 */
export interface HtmlCaptureResult {
  /** Захваченный HTML */
  html: string;
  /** Статистика cleanup */
  cleanupStats: {
    hiddenDuplicatesRemoved: number;
    stylesReset: number;
    slotMachineContainersFound?: number;
    slotMachinesCleaned?: number;
  };
  /** Количество изменений анимации */
  animationChanges: number;
}

/**
 * Захватчик HTML со страницы
 * 
 * SOLID:
 * - SRP: Только захват HTML с постобработкой
 * - DIP: Зависит от ILogger абстракции
 */
export class HtmlCapture {
  constructor(private readonly logger: ILogger) {}

  /**
   * Захватывает HTML со страницы с очисткой и сбросом анимаций
   */
  async capture(page: Page): Promise<HtmlCaptureResult> {
    // 1. Выполняем DOM cleanup в контексте браузера
    const cleanupResult = await DomCleanup.execute(page);
    
    // Логируем результат cleanup
    this.logger.info('DOM cleanup result', {
      hiddenDuplicatesRemoved: cleanupResult.hiddenDuplicatesRemoved,
      stylesReset: cleanupResult.inlineStylesReset,
      slotMachineContainersFound: cleanupResult.slotMachineContainersFound ?? 0,
      slotMachinesCleaned: cleanupResult.slotMachinesCleaned ?? 0,
    });

    // 2. Захватываем HTML после cleanup
    const html = await page.content();

    // 3. Постобработка HTML (сброс inline transforms и т.д.)
    const resetter = new AnimationStateReset();
    const resetResult = resetter.reset(html);
    
    if (resetResult.changes.length > 0) {
      this.logger.info('Animation state reset applied', { 
        changes: resetResult.changes.slice(0, 5) 
      });
    }

    return {
      html: resetResult.html,
      cleanupStats: {
        hiddenDuplicatesRemoved: cleanupResult.hiddenDuplicatesRemoved,
        stylesReset: cleanupResult.inlineStylesReset,
        slotMachineContainersFound: cleanupResult.slotMachineContainersFound ?? 0,
        slotMachinesCleaned: cleanupResult.slotMachinesCleaned ?? 0,
      },
      animationChanges: resetResult.changes.length,
    };
  }
}
