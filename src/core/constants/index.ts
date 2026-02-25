/**
 * Реэкспорт всех констант
 */

export {
  COOKIE_CONSENT_SELECTORS,
  PAGINATION_SELECTORS,
  ASSET_SELECTORS,
} from './selectors';

export {
  TRACKER_PATTERNS,
} from './blocklist';

export {
  CDN_WHITELIST,
  isCdnWhitelisted,
} from './cdn-whitelist';

export {
  ASSET_CATEGORIES,
  BINARY_EXTENSIONS,
  getAssetCategory,
  isBinaryExtension,
  // Новые экспорты
  WEBGL_MODEL_EXTENSIONS,
  WEBGL_TEXTURE_EXTENSIONS,
  WEBGL_SHADER_EXTENSIONS,
  WEBGL_BINARY_EXTENSIONS,
  WEBGL_EXTENSIONS,
  AUDIO_EXTENSIONS,
  VIDEO_EXTENSIONS,
  DATA_EXTENSIONS,
  ALL_ASSET_EXTENSIONS,
  ASSET_EXTENSIONS_WITHOUT_DOT,
  WEBGL_CONTENT_TYPES,
  AUDIO_CONTENT_TYPES,
  VIDEO_CONTENT_TYPES,
  JSON_CONTENT_TYPES,
  isWebGlExtension,
  isAudioExtension,
  isVideoExtension,
  createRoutePattern,
} from './asset-extensions';

export {
  USER_AGENTS,
  getRandomUserAgent,
} from './user-agents';

export {
  SCROLL_STRATEGY,
  NETWORK_STRATEGY,
} from './crawler';
