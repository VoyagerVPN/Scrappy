/**
 * Паттерны детекции для Framework-платформ
 *
 * Frameworks: next, nuxt, remix, react, vue, angular, svelte, astro
 */

import type { PlatformPatterns } from '../types';

/**
 * Next.js — SSR/SSG React фреймворк
 */
const NEXT_PATTERNS: PlatformPatterns = {
  name: 'next',
  category: 'spa',
  htmlPatterns: [
    /__NEXT_DATA__/i,
    /\/_next\//i,
    /\/_next\/static\//i,
  ],
  headerPatterns: {
    'x-powered-by': /next\.?js/i,
  },
  windowGlobals: ['__NEXT_DATA__'],
  domSelectors: ['#__next'],
  cdnPatterns: ['_next/static'],
};

/**
 * Nuxt.js — SSR/SSG Vue фреймворк
 */
const NUXT_PATTERNS: PlatformPatterns = {
  name: 'nuxt',
  category: 'spa',
  htmlPatterns: [
    /__NUXT__/i,
    /\/_nuxt\//i,
    /\/_nuxt\/static\//i,
  ],
  headerPatterns: {
    'x-powered-by': /nuxt/i,
  },
  windowGlobals: ['__NUXT__'],
  domSelectors: ['#__nuxt'],
  cdnPatterns: ['_nuxt'],
};

/**
 * Remix — React SSR фреймворк
 */
const REMIX_PATTERNS: PlatformPatterns = {
  name: 'remix',
  category: 'spa',
  htmlPatterns: [
    /__remixContext/i,
    /remix\.run/i,
  ],
  headerPatterns: {},
  windowGlobals: ['__remixContext'],
  domSelectors: [],
  cdnPatterns: [],
};

/**
 * React SPA (CRA, Vite)
 */
const REACT_PATTERNS: PlatformPatterns = {
  name: 'react',
  category: 'spa',
  htmlPatterns: [],
  headerPatterns: {},
  windowGlobals: ['__REACT_DEVTOOLS_GLOBAL_HOOK__'],
  domSelectors: ['[data-reactroot]', '[data-reactid]'],
  cdnPatterns: [],
};

/**
 * Vue SPA
 */
const VUE_PATTERNS: PlatformPatterns = {
  name: 'vue',
  category: 'spa',
  htmlPatterns: [],
  headerPatterns: {},
  windowGlobals: ['Vue'],
  domSelectors: ['[data-v-]'],
  cdnPatterns: [],
};

/**
 * Angular SPA
 */
const ANGULAR_PATTERNS: PlatformPatterns = {
  name: 'angular',
  category: 'spa',
  htmlPatterns: [
    /ng-version/i,
    /ng-app/i,
  ],
  headerPatterns: {},
  windowGlobals: ['ng'],
  domSelectors: ['[ng-version]', '[ng-app]'],
  cdnPatterns: [],
};

/**
 * Svelte/SvelteKit
 */
const SVELTE_PATTERNS: PlatformPatterns = {
  name: 'svelte',
  category: 'spa',
  htmlPatterns: [
    /__svelte/i,
    /sveltekit/i,
  ],
  headerPatterns: {},
  windowGlobals: ['__svelte'],
  domSelectors: ['[data-svelte]'],
  cdnPatterns: [],
};

/**
 * Astro — Islands Architecture
 */
const ASTRO_PATTERNS: PlatformPatterns = {
  name: 'astro',
  category: 'hybrid',
  htmlPatterns: [
    /astro-island/i,
    /data-astro-source/i,
    /astro\.build/i,
  ],
  headerPatterns: {},
  windowGlobals: ['Astro'],
  domSelectors: ['astro-island', '[data-astro-source]'],
  cdnPatterns: [],
};

/**
 * Все framework паттерны
 */
export const FRAMEWORK_PATTERNS: PlatformPatterns[] = [
  NEXT_PATTERNS,
  NUXT_PATTERNS,
  REMIX_PATTERNS,
  REACT_PATTERNS,
  VUE_PATTERNS,
  ANGULAR_PATTERNS,
  SVELTE_PATTERNS,
  ASTRO_PATTERNS,
];
