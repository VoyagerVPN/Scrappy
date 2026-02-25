/**
 * CSS селекторы для cookie consent
 */
export const COOKIE_CONSENT_SELECTORS = [
  // Общие паттерны
  'button[id*="accept"]',
  'button[class*="accept"]',
  'button:has-text("Accept")',
  'button:has-text("Accept All")',
  'button:has-text("Accept all")',
  'button:has-text("I accept")',
  'button:has-text("Agree")',
  'button:has-text("Allow")',
  'button:has-text("Allow all")',
  'a[id*="accept"]',
  'a[class*="accept"]',
  
  // Популярные CMP
  '#onetrust-accept-btn-handler',
  '.cc-accept',
  '#cookie-accept',
  '[data-cookie-accept]',
  '.cookie-banner button.primary',
] as const;

/**
 * Селекторы для определения типа пагинации
 */
export const PAGINATION_SELECTORS = {
  /** Селекторы кнопки Load More */
  loadMore: [
    'button:has-text("Load more")',
    'button:has-text("Load More")',
    'button:has-text("Show more")',
    'button:has-text("Показать ещё")',
    'a:has-text("Load more")',
    '[class*="load-more"]',
    '[class*="loadMore"]',
  ] as const,
  
  /** Селекторы классической пагинации */
  classic: [
    'nav[aria-label*="pagination"]',
    '.pagination',
    '[class*="pagination"]',
    'a[href*="page="]',
    'a[href*="/page/"]',
  ] as const,
} as const;

/**
 * Селекторы для извлечения ассетов из HTML
 */
export const ASSET_SELECTORS = {
  /** CSS файлы */
  css: 'link[rel="stylesheet"]',
  /** Обычные JS скрипты */
  js: 'script[src]:not([type="module"])',
  /** ES модули */
  jsModule: 'script[type="module"][src]',
  /** Изображения */
  images: 'img[src], img[srcset]',
  /** Picture элементы */
  picture: 'picture source[srcset]',
  /** Видео */
  video: 'video[src], video source[src]',
  /** Аудио */
  audio: 'audio[src], audio source[src]',
  /** Favicon */
  favicon: 'link[rel*="icon"]',
  /** Web manifest */
  manifest: 'link[rel="manifest"]',
} as const;

/**
 * Селекторы для dynamic asset discovery
 * Используются для извлечения URLs из data-атрибутов
 */
export const DYNAMIC_ASSET_SELECTORS = {
  /** Project/container IDs */
  projectId: '[data-id]',
  /** Data source атрибуты */
  dataSource: '[data-src], [data-source]',
  /** Background images */
  dataBackground: '[data-background], [data-bg], [data-bgimage]',
  /** Lazy loading */
  lazyLoad: '[data-lazy], [loading="lazy"]',
} as const;

/**
 * Паттерны URL для predictive asset generation
 * {id} заменяется на значение из data-id
 */
export const PREDICTIVE_URL_PATTERNS = {
  /** Project thumbnails (webp) */
  projectThumbnails: [
    '/assets/projects/{id}/home.webp',
    '/assets/projects/{id}/home_depth.webp',
  ],
  /** Project posters (jpg/png) */
  projectPosters: [
    '/assets/projects/{id}/poster.jpg',
    '/assets/projects/{id}/thumbnail.png',
  ],
} as const;
