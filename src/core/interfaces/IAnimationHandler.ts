/**
 * Animation Handler Interface
 * 
 * SOLID: Interface Segregation Principle (ISP)
 * Интерфейс для ожидания завершения анимаций всех типов.
 * 
 * Поддерживаемые типы анимаций:
 * - CSS @keyframes animations
 * - CSS transitions
 * - Web Animations API
 * - GSAP (GreenSock Animation Platform)
 * - GSAP ScrollTrigger
 * - Anime.js
 * - Framer Motion
 */

import type { Page } from 'playwright';

/**
 * Результат ожидания анимаций
 */
export interface AnimationWaitResult {
  /** Количество завершённых анимаций */
  completed: number;
  /** Превышен ли timeout */
  timedOut: boolean;
  /** Длительность ожидания в ms */
  duration: number;
  /** Детальная статистика по типам анимаций */
  details?: {
    css: number;
    gsap: number;
    other: number;
  };
}

/**
 * Результат триггеринга scroll-анимаций
 */
export interface ScrollTriggerResult {
  /** Количество шагов скролла */
  scrollSteps: number;
  /** Была ли обнаружена GSAP ScrollTrigger */
  hasScrollTrigger: boolean;
  /** Длительность в ms */
  duration: number;
}

/**
 * Конфигурация для ожидания анимаций
 */
export interface AnimationWaitConfig {
  /** Таймаут для CSS/WAAPI анимаций в ms */
  cssTimeout: number;
  /** Таймаут для GSAP анимаций в ms */
  gsapTimeout: number;
  /** Таймаут для scroll-анимаций в ms */
  scrollTimeout: number;
  /** Задержка между скроллом и ожиданием в ms */
  scrollDelay: number;
  /** Количество шагов скролла для активации scroll-triggered анимаций */
  scrollSteps: number;
}

/**
 * Interface для работы с анимациями всех типов
 * 
 * Решает проблему захвата HTML в промежуточном состоянии:
 * - Slot-machine эффекты
 * - CSS transitions
 * - Web Animations API
 * - GSAP анимации
 * - GSAP ScrollTrigger
 * - Scroll-triggered анимации (Locomotive, Lenis)
 */
export interface IAnimationHandler {
  /**
   * Ожидает завершения всех анимаций на странице
   * 
   * Комплексный подход:
   * 1. Ждёт CSS/WAAPI анимации через document.getAnimations()
   * 2. Ждёт GSAP анимации через gsap.globalTimeline
   * 3. Ждёт других библиотек (если обнаружены)
   */
  waitForAnimations(page: Page, timeout: number): Promise<AnimationWaitResult>;
  
  /**
   * Ожидает завершения всех анимаций с расширенной конфигурацией
   */
  waitForAllAnimations(
    page: Page, 
    config: Partial<AnimationWaitConfig>
  ): Promise<AnimationWaitResult>;

  /**
   * Триггерит scroll-based анимации
   * 
   * Необходим для активации:
   * - GSAP ScrollTrigger
   * - Locomotive Scroll
   * - Lenis smooth scroll
   * - IntersectionObserver lazy animations
   * 
   * Алгоритм:
   * 1. Определяет наличие ScrollTrigger/Lenis
   * 2. Скроллит страницу сверху вниз
   * 3. Ждёт завершения активированных анимаций
   * 4. Опционально возвращается наверх
   * 
   * @param page - Playwright Page
   * @param steps - количество шагов скролла
   * @param timeout - таймаут ожидания анимаций
   * @param returnToTop - возвращаться ли наверх после скролла (default: true)
   */
  triggerScrollAnimations(
    page: Page, 
    steps: number,
    timeout: number,
    returnToTop?: boolean
  ): Promise<ScrollTriggerResult>;

  /**
   * Возвращает количество активных анимаций
   */
  getAnimationCount(page: Page): Promise<number>;
  
  /**
   * Проверяет наличие GSAP на странице
   */
  hasGsap(page: Page): Promise<boolean>;
  
  /**
   * Проверяет наличие GSAP ScrollTrigger на странице
   */
  hasScrollTrigger(page: Page): Promise<boolean>;
}
