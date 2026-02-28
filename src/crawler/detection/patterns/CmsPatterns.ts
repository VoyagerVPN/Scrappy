/**
 * Паттерны детекции для CMS платформ
 *
 * CMS: wordpress, shopify, bitrix
 */

import type { PlatformPatterns } from '../types';

/**
 * WordPress — классическая CMS
 */
const WORDPRESS_PATTERNS: PlatformPatterns = {
  name: 'wordpress',
  category: 'static',
  htmlPatterns: [
    /wp-content/i,
    /wp-json/i,
    /wp-includes/i,
    /wordpress/i,
    /\/xmlrpc\.php/i,
  ],
  headerPatterns: {
    'x-powered-by': /wordpress/i,
    'link': /wp-json/i,
  },
  windowGlobals: ['wp'],
  domSelectors: ['[data-wp-block]', '#wpadminbar', '.wp-block'],
  cdnPatterns: ['wp-content'],
};

/**
 * Shopify — e-commerce CMS
 */
const SHOPIFY_PATTERNS: PlatformPatterns = {
  name: 'shopify',
  category: 'static',
  htmlPatterns: [
    /shopify\.com/i,
    /cdn\.shopify\.com/i,
    /shopify\.cdn/i,
    /myshopify\.com/i,
  ],
  headerPatterns: {
    'x-shopify': /.+/i,
    'set-cookie': /shopify/i,
  },
  windowGlobals: ['Shopify'],
  domSelectors: ['[data-shopify]', '.shopify-section'],
  cdnPatterns: ['cdn.shopify.com'],
};

/**
 * Bitrix — российская CMS
 */
const BITRIX_PATTERNS: PlatformPatterns = {
  name: 'bitrix',
  category: 'static',
  htmlPatterns: [
    /BX\.ready/i,
    /\/bitrix\//i,
    /bitrix\.js/i,
    /bx-component/i,
  ],
  headerPatterns: {
    'x-powered-by': /bitrix/i,
    'set-cookie': /BITRIX_/i,
  },
  windowGlobals: ['BX'],
  domSelectors: ['[data-bx]', '.bx-component'],
  cdnPatterns: ['/bitrix/'],
};

/**
 * Docusaurus — документационный фреймворк
 */
const DOCUSAURUS_PATTERNS: PlatformPatterns = {
  name: 'docusaurus',
  category: 'static',
  htmlPatterns: [
    /docusaurus/i,
    /docs\.currentVersion/i,
    /__DOCS__/i,
  ],
  headerPatterns: {},
  windowGlobals: ['__DOCS__'],
  domSelectors: ['[data-docusaurus]'],
  cdnPatterns: [],
};

/**
 * VitePress — документационный фреймворк на Vue
 */
const VITEPRESS_PATTERNS: PlatformPatterns = {
  name: 'vitepress',
  category: 'static',
  htmlPatterns: [
    /vitepress/i,
    /VPDoc/i,
  ],
  headerPatterns: {},
  windowGlobals: ['__VITEPRESS__'],
  domSelectors: ['.VPDoc', '[data-vitepress]'],
  cdnPatterns: [],
};

/**
 * Все CMS паттерны
 */
export const CMS_PATTERNS: PlatformPatterns[] = [
  WORDPRESS_PATTERNS,
  SHOPIFY_PATTERNS,
  BITRIX_PATTERNS,
  DOCUSAURUS_PATTERNS,
  VITEPRESS_PATTERNS,
];
