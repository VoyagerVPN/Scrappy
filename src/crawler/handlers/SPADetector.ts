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
export type SpaType = 'wix' | 'tilda' | 'next' | 'nuxt' | 'remix' | 'react' | 'vue' | 'angular' | 'static';

/**
 * Адаптивные задержки для каждого типа SPA (в ms)
 */
export const SPA_DELAYS: Record<SpaType, number> = {
  wix: 5000,      // Wix Thunderbolt требует больше времени
  tilda: 2000,    // Tilda - умеренно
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
 * - Wix: wixstatic.com, parastorage.com, wix-thunderbolt
 * - Tilda: tilda.ws, /t/v, tilda-blocks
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
    const html = document.documentElement.outerHTML;
    
    // Wix detection (приоритет - самый распространённый SPA)
    const wixPatterns = [
      'wixstatic.com',
      'parastorage.com',
      'wix-thunderbolt',
      'thunderbolt-commons',
      'static.parastorage.com/services/wix-thunderbolt',
    ];
    for (const pattern of wixPatterns) {
      if (html.includes(pattern)) return 'wix';
    }
    
    // Tilda detection
    const tildaPatterns = [
      'tilda.ws',
      'tilda.cc',
      '/t/v',
      'tilda-blocks',
      '/g/s3/mosaic/',
    ];
    for (const pattern of tildaPatterns) {
      if (html.includes(pattern)) return 'tilda';
    }
    
    // Next.js (подтверждено официальной документацией)
    if ((window as any).__NEXT_DATA__ || document.getElementById('__next')) {
      return 'next';
    }
    
    // Nuxt.js
    if ((window as any).__NUXT__ || document.getElementById('__nuxt')) {
      return 'nuxt';
    }
    
    // Remix
    if ((window as any).__remixContext) {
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
