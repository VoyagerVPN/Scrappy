/**
 * Scroll Animator
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Триггерит scroll-based анимации для захвата контента.
 * 
 * Поддержка:
 * - GSAP ScrollTrigger detection
 * - Lenis smooth scroll detection
 * - Пошаговый скролл для активации анимаций
 * 
 * Вынесено из AnimationWaiter.ts для уменьшения God Score.
 */

import type { Page } from 'playwright';
import type { ScrollTriggerResult } from '@core/interfaces/IAnimationHandler';

/**
 * Конфигурация скролла
 */
export interface ScrollConfig {
  scrollSteps: number;
  scrollTimeout: number;
  scrollDelay: number;
}

/**
 * Конфигурация скролла по умолчанию
 */
export const DEFAULT_SCROLL_CONFIG: ScrollConfig = {
  scrollSteps: 10,
  scrollTimeout: 10000,
  scrollDelay: 100,
};

/**
 * Scroll Animator - триггерит scroll-based анимации
 */
export class ScrollAnimator {
  private readonly config: ScrollConfig;

  constructor(config: Partial<ScrollConfig> = {}) {
    this.config = { ...DEFAULT_SCROLL_CONFIG, ...config };
  }

  /**
   * Триггерит scroll-based анимации
   * 
   * Алгоритм:
   * 1. Проверяет наличие ScrollTrigger/Lenis
   * 2. Скроллит страницу сверху вниз с паузами
   * 3. Ждёт завершения активированных анимаций
   * 4. Опционально возвращается наверх
   */
  async triggerScrollAnimations(
    page: Page,
    options?: {
      steps?: number;
      timeout?: number;
      returnToTop?: boolean;
      onAnimationTriggered?: () => Promise<void>;
    }
  ): Promise<ScrollTriggerResult> {
    const startTime = Date.now();
    const steps = options?.steps ?? this.config.scrollSteps;
    const returnToTop = options?.returnToTop ?? true;

    try {
      // Проверяем наличие ScrollTrigger
      const hasScrollTrigger = await this.hasScrollTrigger(page);

      // Получаем высоту страницы
      const scrollHeight = await this.getPageScrollHeight(page);

      // Скроллим с шагами
      for (let i = 0; i <= steps; i++) {
        const scrollY = Math.floor((scrollHeight / steps) * i);

        await page.evaluate((y) => {
          window.scrollTo({ top: y, behavior: 'instant' });
        }, scrollY);

        // Ждём немного после каждого скролла для активации анимаций
        await page.waitForTimeout(50);

        // Callback после триггера анимации (опционально)
        if (options?.onAnimationTriggered) {
          await options.onAnimationTriggered();
        }
      }

      // Возвращаемся наверх ТОЛЬКО если returnToTop = true
      if (returnToTop) {
        await page.evaluate(() => {
          window.scrollTo({ top: 0, behavior: 'instant' });
        });
      }

      return {
        scrollSteps: steps,
        hasScrollTrigger,
        duration: Date.now() - startTime,
      };
    } catch {
      return {
        scrollSteps: 0,
        hasScrollTrigger: false,
        duration: Date.now() - startTime,
      };
    }
  }

  /**
   * Проверяет наличие GSAP ScrollTrigger на странице
   */
  async hasScrollTrigger(page: Page): Promise<boolean> {
    try {
      return await page.evaluate(() => {
        const gsap = (window as any).gsap;
        return gsap && typeof gsap.plugins !== 'undefined' &&
               typeof gsap.plugins.scrollTrigger !== 'undefined';
      });
    } catch {
      return false;
    }
  }

  /**
   * Проверяет наличие Lenis smooth scroll на странице
   */
  async hasLenis(page: Page): Promise<boolean> {
    try {
      return await page.evaluate(() => {
        return typeof (window as any).lenis !== 'undefined';
      });
    } catch {
      return false;
    }
  }

  /**
   * Возвращает высоту страницы для скролла
   */
  private async getPageScrollHeight(page: Page): Promise<number> {
    return await page.evaluate(() =>
      Math.max(
        document.body.scrollHeight,
        document.documentElement.scrollHeight,
        document.body.offsetHeight,
        document.documentElement.offsetHeight
      )
    );
  }
}
