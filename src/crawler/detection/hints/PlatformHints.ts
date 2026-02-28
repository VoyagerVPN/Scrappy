/**
 * PlatformHints — конфигурация обработчиков по платформам
 *
 * Содержит специфичные настройки для каждой платформы:
 * - таймауты
 * - задержки для SPA
 * - CDN паттерны
 * - селекторы для очистки DOM
 */

import type { SiteType, PlatformHandlerHints } from '../types';

/**
 * Дефолтные настройки для неизвестных платформ
 */
const DEFAULT_HINTS: PlatformHandlerHints = {
  pageTimeout: 30000,
  spaDelayMs: 1000,
  blockAnalytics: false,
  requiresMpa: false,
  cdnPatterns: [],
  cleanupSelectors: [],
};

/**
 * Конфигурация handlers по платформам
 */
export const PLATFORM_HINTS: Record<SiteType, PlatformHandlerHints> = {
  // === BASE ===
  static: {
    pageTimeout: 15000,
    spaDelayMs: 0,
    blockAnalytics: false,
    requiresMpa: false,
    cdnPatterns: [],
    cleanupSelectors: [],
  },
  'spa-unknown': {
    pageTimeout: 45000,
    spaDelayMs: 2000,
    blockAnalytics: false,
    requiresMpa: false,
    cdnPatterns: [],
    cleanupSelectors: [],
  },

  // === FRAMEWORKS ===
  next: {
    pageTimeout: 30000,
    spaDelayMs: 500,
    blockAnalytics: false,
    requiresMpa: false,
    cdnPatterns: ['_next/static'],
    cleanupSelectors: ['#__next'],
  },
  nuxt: {
    pageTimeout: 30000,
    spaDelayMs: 500,
    blockAnalytics: false,
    requiresMpa: false,
    cdnPatterns: ['_nuxt'],
    cleanupSelectors: ['#__nuxt'],
  },
  remix: {
    pageTimeout: 30000,
    spaDelayMs: 500,
    blockAnalytics: false,
    requiresMpa: false,
    cdnPatterns: [],
    cleanupSelectors: [],
  },
  react: DEFAULT_HINTS,
  vue: DEFAULT_HINTS,
  angular: DEFAULT_HINTS,
  svelte: DEFAULT_HINTS,
  astro: {
    pageTimeout: 25000,
    spaDelayMs: 300,
    blockAnalytics: false,
    requiresMpa: false,
    cdnPatterns: [],
    cleanupSelectors: ['astro-island'],
  },

  // === BUILDERS ===
  wix: {
    pageTimeout: 60000,
    spaDelayMs: 2000,
    blockAnalytics: true,
    requiresMpa: true,
    cdnPatterns: ['wixstatic.com', 'parastorage.com'],
    cleanupSelectors: ['[data-wf-domain]', '.wix-banner', '[data-thunderbolt]'],
    waitForSelectors: ['#SITE_CONTAINER'],
  },
  tilda: {
    pageTimeout: 45000,
    spaDelayMs: 1500,
    blockAnalytics: true,
    requiresMpa: false,
    cdnPatterns: ['tilda.ws', 'tilda.cc'],
    cleanupSelectors: ['#tildarecording', '[data-tilda-project]'],
  },
  webflow: {
    pageTimeout: 30000,
    spaDelayMs: 1500,
    blockAnalytics: true,
    requiresMpa: false,
    cdnPatterns: ['cdn.prod.website-files.com'],
    cleanupSelectors: ['.w-webflow-badge', '[data-wf-page]'],
  },
  framer: {
    pageTimeout: 45000,
    spaDelayMs: 1000,
    blockAnalytics: true,
    requiresMpa: false,
    cdnPatterns: ['framerusercontent.com'],
    cleanupSelectors: ['.__framer-badge', '[data-framer-hydrate]'],
  },
  squarespace: {
    pageTimeout: 30000,
    spaDelayMs: 1000,
    blockAnalytics: true,
    requiresMpa: false,
    cdnPatterns: ['static1.squarespace.com'],
    cleanupSelectors: ['.sqs-block'],
  },

  // === CMS ===
  wordpress: {
    pageTimeout: 20000,
    spaDelayMs: 0,
    blockAnalytics: false,
    requiresMpa: false,
    cdnPatterns: ['wp-content'],
    cleanupSelectors: ['#wpadminbar', '.wp-json'],
  },
  shopify: {
    pageTimeout: 25000,
    spaDelayMs: 0,
    blockAnalytics: false,
    requiresMpa: false,
    cdnPatterns: ['cdn.shopify.com'],
    cleanupSelectors: ['.shopify-section'],
  },
  bitrix: {
    pageTimeout: 25000,
    spaDelayMs: 0,
    blockAnalytics: false,
    requiresMpa: false,
    cdnPatterns: ['/bitrix/'],
    cleanupSelectors: ['[data-bx]'],
  },

  // === DOCS ===
  docusaurus: DEFAULT_HINTS,
  vitepress: DEFAULT_HINTS,
};

/**
 * Получить hints для платформы с fallback на default
 */
export function getPlatformHints(type: SiteType): PlatformHandlerHints {
  return PLATFORM_HINTS[type] ?? DEFAULT_HINTS;
}
