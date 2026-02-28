/**
 * Patterns Module — реэкспорт всех паттернов детекции
 *
 * SOLID: Interface Segregation — паттерны разделены по категориям
 * DRY: Единая точка экспорта для всех паттернов
 */

import { FRAMEWORK_PATTERNS } from './FrameworkPatterns';
import { BUILDER_PATTERNS } from './BuilderPatterns';
import { CMS_PATTERNS } from './CmsPatterns';

// Реэкспорт по категориям
export { FRAMEWORK_PATTERNS } from './FrameworkPatterns';
export { BUILDER_PATTERNS } from './BuilderPatterns';
export { CMS_PATTERNS } from './CmsPatterns';

/**
 * Все паттерны детекции в одном массиве
 * Порядок важен: builders проверяются первыми (более специфичные)
 */
export const ALL_PLATFORM_PATTERNS: readonly (
  | typeof FRAMEWORK_PATTERNS[number]
  | typeof BUILDER_PATTERNS[number]
  | typeof CMS_PATTERNS[number]
)[] = [
  ...BUILDER_PATTERNS,   // Wix, Tilda, Webflow, Framer, Squarespace
  ...CMS_PATTERNS,       // WordPress, Shopify, Bitrix, Docusaurus, VitePress
  ...FRAMEWORK_PATTERNS, // Next, Nuxt, Remix, React, Vue, Angular, Svelte, Astro
];
