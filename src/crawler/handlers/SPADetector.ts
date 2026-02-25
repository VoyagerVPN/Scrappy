/**
 * SPA Detection
 * 
 * Определяет тип SPA фреймворка для адаптивной стратегии ожидания.
 * Production-safe методы (без __REACT_DEVTOOLS_GLOBAL_HOOK__).
 */

import type { Page } from 'playwright';

/**
 * Типы SPA фреймворков
 */
export type SpaType = 'next' | 'nuxt' | 'remix' | 'react' | 'vue' | 'angular' | 'static';

/**
 * Адаптивные задержки для каждого типа SPA (в ms)
 */
export const SPA_DELAYS: Record<SpaType, number> = {
  static: 1000,
  react: 3000,
  next: 3000,
  nuxt: 2500,
  vue: 2500,
  angular: 4000,
  remix: 3000,
};

/**
 * Определяет тип SPA фреймворка
 * 
 * Production-safe методы:
 * - Next.js: __NEXT_DATA__, #__next
 * - Nuxt.js: __NUXT__, #__nuxt
 * - Remix: __remixContext
 * - React: data-reactroot (устарел в React 18, но может быть)
 * - Vue: data-v- атрибуты
 * - Angular: ng-version атрибут
 * 
 * @param page - Playwright Page объект
 * @returns тип SPA или 'static'
 */
export async function detectSpaType(page: Page): Promise<SpaType> {
  return page.evaluate(() => {
    // Next.js (подтверждено официальной документацией)
    if (window.__NEXT_DATA__ || document.getElementById('__next')) {
      return 'next';
    }
    
    // Nuxt.js
    if (window.__NUXT__ || document.getElementById('__nuxt')) {
      return 'nuxt';
    }
    
    // Remix
    if (window.__remixContext) {
      return 'remix';
    }
    
    // React (data-reactroot устарел в React 18, но может присутствовать)
    if (document.querySelector('[data-reactroot], [data-reactid]')) {
      return 'react';
    }
    
    // Vue (Scoped CSS атрибуты)
    if (document.querySelector('[data-v-]')) {
      return 'vue';
    }
    
    // Angular
    if (document.querySelector('[ng-version]')) {
      return 'angular';
    }
    
    return 'static';
  });
}
