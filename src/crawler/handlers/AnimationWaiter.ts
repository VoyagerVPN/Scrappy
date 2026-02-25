/**
 * Animation Waiter
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Ожидает завершения анимаций всех типов перед захватом HTML.
 * 
 * Поддерживаемые типы анимаций:
 * - CSS @keyframes animations
 * - CSS transitions
 * - Web Animations API (document.getAnimations)
 * - GSAP (gsap.globalTimeline)
 * - GSAP ScrollTrigger
 * - Anime.js (anime.running)
 * 
 * Решает проблемы:
 * - Slot-machine эффект (Lusion.co дублирует буквы 16+ раз)
 * - Scroll-triggered анимации (GSAP ScrollTrigger)
 * - JS-анимируемые CSS переменные (--mask-size, --opacity)
 */

import type { Page } from 'playwright';
import type { 
  IAnimationHandler, 
  AnimationWaitResult, 
  ScrollTriggerResult,
  AnimationWaitConfig 
} from '@core/interfaces/IAnimationHandler';

/**
 * Конфигурация по умолчанию
 */
const DEFAULT_CONFIG: AnimationWaitConfig = {
  cssTimeout: 5000,
  gsapTimeout: 5000,
  scrollTimeout: 10000,
  scrollDelay: 100,
  scrollSteps: 10,
};

/**
 * Animation Waiter - ожидает завершения всех типов анимаций
 */
export class AnimationWaiter implements IAnimationHandler {
  /**
   * Ожидает завершения всех анимаций на странице (простой API)
   */
  async waitForAnimations(page: Page, timeout: number): Promise<AnimationWaitResult> {
    return this.waitForAllAnimations(page, { cssTimeout: timeout, gsapTimeout: timeout });
  }

  /**
   * Ожидает завершения всех анимаций с расширенной конфигурацией
   */
  async waitForAllAnimations(
    page: Page, 
    config: Partial<AnimationWaitConfig> = {}
  ): Promise<AnimationWaitResult> {
    const cfg = { ...DEFAULT_CONFIG, ...config };
    const startTime = Date.now();
    let totalCompleted = 0;
    const details = { css: 0, gsap: 0, other: 0 };

    try {
      // 1. Ждём CSS/WAAPI анимации
      const cssResult = await this.waitForCssAnimations(page, cfg.cssTimeout);
      details.css = cssResult.completed;
      totalCompleted += cssResult.completed;

      // 2. Ждём GSAP анимации
      const gsapResult = await this.waitForGsapAnimations(page, cfg.gsapTimeout);
      details.gsap = gsapResult.completed;
      totalCompleted += gsapResult.completed;

      // 3. Ждём Anime.js (если есть)
      const animeResult = await this.waitForAnimeJsAnimations(page, cfg.cssTimeout);
      details.other += animeResult.completed;
      totalCompleted += animeResult.completed;

      return {
        completed: totalCompleted,
        timedOut: cssResult.timedOut || gsapResult.timedOut,
        duration: Date.now() - startTime,
        details,
      };
    } catch {
      return {
        completed: 0,
        timedOut: false,
        duration: Date.now() - startTime,
        details,
      };
    }
  }

  /**
   * Триггерит scroll-based анимации
   * 
   * Алгоритм:
   * 1. Проверяет наличие ScrollTrigger/Lenis
   * 2. Скроллит страницу сверху вниз с паузами
   * 3. Ждёт завершения активированных анимаций
   * 4. Опционально возвращается наверх
   * 
   * @param page - Playwright Page
   * @param steps - количество шагов скролла
   * @param timeout - таймаут ожидания анимаций
   * @param returnToTop - возвращаться ли наверх после скролла (default: true)
   */
  async triggerScrollAnimations(
    page: Page, 
    steps: number = DEFAULT_CONFIG.scrollSteps,
    timeout: number = DEFAULT_CONFIG.scrollTimeout,
    returnToTop: boolean = true
  ): Promise<ScrollTriggerResult> {
    const startTime = Date.now();
    
    try {
      // Проверяем наличие ScrollTrigger
      const hasScrollTrigger = await this.hasScrollTrigger(page);
      
      // Получаем высоту страницы
      const scrollHeight = await page.evaluate(() => 
        Math.max(
          document.body.scrollHeight,
          document.documentElement.scrollHeight,
          document.body.offsetHeight,
          document.documentElement.offsetHeight
        )
      );

      // Скроллим с шагами
      for (let i = 0; i <= steps; i++) {
        const scrollY = Math.floor((scrollHeight / steps) * i);
        
        await page.evaluate((y) => {
          window.scrollTo({ top: y, behavior: 'instant' });
        }, scrollY);

        // Ждём немного после каждого скролла для активации анимаций
        await page.waitForTimeout(50);
      }

      // Ждём завершения активированных анимаций (с коротким timeout)
      await this.waitForAllAnimations(page, { 
        cssTimeout: Math.min(timeout, 3000), 
        gsapTimeout: Math.min(timeout, 3000) 
      });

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
   * Возвращает количество активных анимаций
   */
  async getAnimationCount(page: Page): Promise<number> {
    try {
      const cssCount = await this.getCssAnimationCount(page);
      const gsapCount = await this.getGsapAnimationCount(page);
      const animeCount = await this.getAnimeJsCount(page);
      
      return cssCount + gsapCount + animeCount;
    } catch {
      return 0;
    }
  }

  /**
   * Проверяет наличие GSAP на странице
   */
  async hasGsap(page: Page): Promise<boolean> {
    try {
      return await page.evaluate(() => {
        return typeof (window as any).gsap !== 'undefined';
      });
    } catch {
      return false;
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

  // === Private Methods ===

  /**
   * Ждёт завершения CSS/WAAPI анимаций
   */
  private async waitForCssAnimations(
    page: Page, 
    timeout: number
  ): Promise<AnimationWaitResult> {
    const startTime = Date.now();

    try {
      const result = await page.evaluate(async (timeoutMs) => {
        const animations = document.getAnimations();
        
        if (animations.length === 0) {
          return { completed: 0, timedOut: false };
        }

        // Фильтруем только не-бесконечные анимации
        const relevantAnimations = animations.filter(anim => {
          const effect = anim.effect;
          if (effect && 'getTiming' in effect) {
            const timing = effect.getTiming();
            if (timing.iterations === Infinity) {
              return false;
            }
          }
          return true;
        });

        if (relevantAnimations.length === 0) {
          return { completed: animations.length, timedOut: false };
        }

        // Ждём завершения с timeout
        const timeoutPromise = new Promise<{ completed: number; timedOut: boolean }>(
          resolve => setTimeout(() => resolve({ completed: 0, timedOut: true }), timeoutMs)
        );

        const allFinishedPromise = Promise.allSettled(
          relevantAnimations.map(a => a.finished)
        ).then(results => ({
          completed: results.filter(r => r.status === 'fulfilled').length,
          timedOut: false,
        }));

        return Promise.race([allFinishedPromise, timeoutPromise]);
      }, timeout);

      return {
        completed: result.completed,
        timedOut: result.timedOut,
        duration: Date.now() - startTime,
      };
    } catch {
      return {
        completed: 0,
        timedOut: false,
        duration: Date.now() - startTime,
      };
    }
  }

  /**
   * Ждёт завершения GSAP анимаций
   * 
   * GSAP не регистрируется в document.getAnimations(),
   * поэтому используем polling подход
   */
  private async waitForGsapAnimations(
    page: Page, 
    timeout: number
  ): Promise<AnimationWaitResult> {
    const startTime = Date.now();

    try {
      const result = await page.evaluate(async (timeoutMs) => {
        const gsap = (window as any).gsap;
        
        if (!gsap) {
          return { completed: 0, timedOut: false };
        }

        // Получаем все активные tweens из globalTimeline
        const globalTimeline = gsap.globalTimeline;
        const children = globalTimeline.getChildren(true, true, true, 0);
        
        // Фильтруем только активные tweens
        const activeTweens = children.filter((tween: any) => {
          return tween.isActive && tween.isActive();
        });

        if (activeTweens.length === 0) {
          return { completed: 0, timedOut: false };
        }

        // Ждём завершения с timeout - polling подход
        const pollInterval = 50;
        const startTime = Date.now();
        
        return new Promise<{ completed: number; timedOut: boolean }>((resolve) => {
          const checkFinished = () => {
            // Проверяем снова активные tweens
            const stillActive = children.filter((tween: any) => 
              tween.isActive && tween.isActive()
            );
            
            if (stillActive.length === 0) {
              resolve({ completed: activeTweens.length, timedOut: false });
              return;
            }
            
            if (Date.now() - startTime > timeoutMs) {
              resolve({ completed: 0, timedOut: true });
              return;
            }
            
            setTimeout(checkFinished, pollInterval);
          };
          
          checkFinished();
        });
      }, timeout);

      return {
        completed: result.completed,
        timedOut: result.timedOut,
        duration: Date.now() - startTime,
      };
    } catch {
      return {
        completed: 0,
        timedOut: false,
        duration: Date.now() - startTime,
      };
    }
  }

  /**
   * Ждёт завершения Anime.js анимаций
   */
  private async waitForAnimeJsAnimations(
    page: Page, 
    timeout: number
  ): Promise<AnimationWaitResult> {
    const startTime = Date.now();

    try {
      const result = await page.evaluate(async (timeoutMs) => {
        const anime = (window as any).anime;
        
        if (!anime || !anime.running) {
          return { completed: 0, timedOut: false };
        }

        const runningCount = anime.running.length;
        
        if (runningCount === 0) {
          return { completed: 0, timedOut: false };
        }

        // Ждём завершения с timeout - polling подход
        const pollInterval = 50;
        const startTime = Date.now();
        
        return new Promise<{ completed: number; timedOut: boolean }>((resolve) => {
          const checkInterval = setInterval(() => {
            if (anime.running.length === 0) {
              clearInterval(checkInterval);
              resolve({ completed: runningCount, timedOut: false });
            } else if (Date.now() - startTime > timeoutMs) {
              clearInterval(checkInterval);
              resolve({ completed: 0, timedOut: true });
            }
          }, pollInterval);
        });
      }, timeout);

      return {
        completed: result.completed,
        timedOut: result.timedOut,
        duration: Date.now() - startTime,
      };
    } catch {
      return {
        completed: 0,
        timedOut: false,
        duration: Date.now() - startTime,
      };
    }
  }

  /**
   * Возвращает количество CSS/WAAPI анимаций
   */
  private async getCssAnimationCount(page: Page): Promise<number> {
    try {
      return await page.evaluate(() => {
        const animations = document.getAnimations();
        return animations.filter(anim => {
          const effect = anim.effect;
          if (effect && 'getTiming' in effect) {
            const timing = effect.getTiming();
            if (timing.iterations === Infinity) {
              return false;
            }
          }
          return true;
        }).length;
      });
    } catch {
      return 0;
    }
  }

  /**
   * Возвращает количество GSAP анимаций
   */
  private async getGsapAnimationCount(page: Page): Promise<number> {
    try {
      return await page.evaluate(() => {
        const gsap = (window as any).gsap;
        if (!gsap) return 0;
        
        const children = gsap.globalTimeline.getChildren(true, true, true, 0);
        return children.filter((tween: any) => tween.isActive && tween.isActive()).length;
      });
    } catch {
      return 0;
    }
  }

  /**
   * Возвращает количество Anime.js анимаций
   */
  private async getAnimeJsCount(page: Page): Promise<number> {
    try {
      return await page.evaluate(() => {
        const anime = (window as any).anime;
        return anime && anime.running ? anime.running.length : 0;
      });
    } catch {
      return 0;
    }
  }
}
