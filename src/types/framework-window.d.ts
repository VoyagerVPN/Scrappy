/**
 * Типобезопасный интерфейс для SPA фреймворков
 *
 * Расширяет глобальный Window для детекции фреймворков.
 * Устраняет необходимость в `as any` при SPA detection.
 */

declare global {
  interface Window {
    /** Next.js hydration data */
    __NEXT_DATA__?: {
      props?: Record<string, unknown>;
      page?: string;
      buildId?: string;
    };
    /** Nuxt.js state */
    __NUXT__?: Record<string, unknown>;
    /** Remix context */
    __remixContext?: Record<string, unknown>;
  }
}

/**
 * Тип для извлечения только framework-специфичных свойств Window
 */
export type FrameworkWindow = Pick<Window, '__NEXT_DATA__' | '__NUXT__' | '__remixContext'>;

/**
 * Типы детектируемых SPA фреймворков
 */
export type FrameworkBrand = 'next' | 'nuxt' | 'remix';

/**
 * Маппинг framework свойств к их названиям
 */
export const FRAMEWORK_MARKERS: Record<FrameworkBrand, keyof FrameworkWindow> = {
  next: '__NEXT_DATA__',
  nuxt: '__NUXT__',
  remix: '__remixContext',
};

export {};
