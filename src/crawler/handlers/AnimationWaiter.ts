/**
 * Animation Waiter
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Ожидает завершения анимаций перед захватом HTML.
 * 
 * Поддерживаемые типы анимаций:
 * - CSS @keyframes animations
 * - CSS transitions
 * - Web Animations API (document.getAnimations)
 * - GSAP (gsap.globalTimeline)
 * - Anime.js (anime.running)
 * 
 * Scroll-based анимации вынесены в ScrollAnimator.ts
 */

import type { Page } from 'playwright';
import type { 
  IAnimationHandler, 
  AnimationWaitResult, 
  ScrollTriggerResult,
  AnimationWaitConfig 
} from '@core/interfaces/IAnimationHandler';
import { ScrollAnimator, DEFAULT_SCROLL_CONFIG } from './ScrollAnimator';

/**
 * Конфигурация анимаций по умолчанию
 */
const DEFAULT_CONFIG: AnimationWaitConfig = {
  cssTimeout: 5000,
  gsapTimeout: 5000,
  scrollTimeout: DEFAULT_SCROLL_CONFIG.scrollTimeout,
  scrollDelay: DEFAULT_SCROLL_CONFIG.scrollDelay,
  scrollSteps: DEFAULT_SCROLL_CONFIG.scrollSteps,
};

/**
 * Результат ожидания анимации (internal)
 */
interface InternalAnimationResult {
  completed: number;
  timedOut: boolean;
}

/**
 * Animation Waiter - ожидает завершения всех типов анимаций
 */
export class AnimationWaiter implements IAnimationHandler {
  private readonly scrollAnimator: ScrollAnimator;

  constructor(config: Partial<AnimationWaitConfig> = {}) {
    const cfg = { ...DEFAULT_CONFIG, ...config };
    this.scrollAnimator = new ScrollAnimator({
      scrollSteps: cfg.scrollSteps,
      scrollTimeout: cfg.scrollTimeout,
      scrollDelay: cfg.scrollDelay,
    });
  }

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
   * Триггерит scroll-based анимации (делегирует ScrollAnimator)
   */
  async triggerScrollAnimations(
    page: Page, 
    steps: number = DEFAULT_CONFIG.scrollSteps,
    timeout: number = DEFAULT_CONFIG.scrollTimeout,
    returnToTop: boolean = true
  ): Promise<ScrollTriggerResult> {
    // Ждём завершения активированных анимаций после скролла
    return this.scrollAnimator.triggerScrollAnimations(page, {
      steps,
      timeout,
      returnToTop,
      onAnimationTriggered: async () => {
        await this.waitForAllAnimations(page, { 
          cssTimeout: Math.min(timeout, 3000), 
          gsapTimeout: Math.min(timeout, 3000) 
        });
      },
    });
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
   * Проверяет наличие GSAP ScrollTrigger (делегирует ScrollAnimator)
   */
  async hasScrollTrigger(page: Page): Promise<boolean> {
    return this.scrollAnimator.hasScrollTrigger(page);
  }

  // === Private Methods ===

  /**
   * Ждёт завершения CSS/WAAPI анимаций
   */
  private async waitForCssAnimations(
    page: Page, 
    timeout: number
  ): Promise<InternalAnimationResult> {
    try {
      return await page.evaluate(async (timeoutMs) => {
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
        const timeoutPromise = new Promise<InternalAnimationResult>(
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
    } catch {
      return { completed: 0, timedOut: false };
    }
  }

  /**
   * Ждёт завершения GSAP анимаций (polling подход)
   */
  private async waitForGsapAnimations(
    page: Page, 
    timeout: number
  ): Promise<InternalAnimationResult> {
    try {
      return await page.evaluate(async (timeoutMs) => {
        const gsap = (window as any).gsap;
        
        if (!gsap) {
          return { completed: 0, timedOut: false };
        }

        const globalTimeline = gsap.globalTimeline;
        const children = globalTimeline.getChildren(true, true, true, 0);
        
        const activeTweens = children.filter((tween: any) => {
          return tween.isActive && tween.isActive();
        });

        if (activeTweens.length === 0) {
          return { completed: 0, timedOut: false };
        }

        // Polling для ожидания завершения
        const pollInterval = 50;
        const startTime = Date.now();
        
        return new Promise<InternalAnimationResult>((resolve) => {
          const checkFinished = () => {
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
    } catch {
      return { completed: 0, timedOut: false };
    }
  }

  /**
   * Ждёт завершения Anime.js анимаций
   */
  private async waitForAnimeJsAnimations(
    page: Page, 
    timeout: number
  ): Promise<InternalAnimationResult> {
    try {
      return await page.evaluate(async (timeoutMs) => {
        const anime = (window as any).anime;
        
        if (!anime || !anime.running) {
          return { completed: 0, timedOut: false };
        }

        const runningCount = anime.running.length;
        
        if (runningCount === 0) {
          return { completed: 0, timedOut: false };
        }

        const pollInterval = 50;
        const startTime = Date.now();
        
        return new Promise<InternalAnimationResult>((resolve) => {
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
    } catch {
      return { completed: 0, timedOut: false };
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
