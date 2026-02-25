/**
 * Типы и конфигурация для PageHandler и связанных модулей
 * 
 * SOLID: Single Source of Truth для всех timeout'ов и конфигов
 * Выносит magic numbers в конфигурируемые значения
 */

/**
 * Конфигурация ожидания загрузки страницы
 */
export interface PageReadyConfig {
  /** Таймаут загрузки страницы (ms) */
  loadTimeout: number;
  /** Таймаут ожидания network idle (ms) */
  networkIdleTimeout: number;
  /** Использовать MutationObserver для детекции изменений DOM */
  useMutationObserver: boolean;
  /** Проверять загрузку шрифтов */
  checkFonts: boolean;
  /** Таймаут ожидания WebGL контента (ms) */
  webGlTimeout: number;
}

/**
 * Конфигурация обработки анимаций
 */
export interface AnimationConfig {
  /** Таймаут ожидания CSS/WAAPI анимаций (ms) */
  waitTimeout: number;
  /** Количество шагов скролла для активации scroll-triggered анимаций */
  scrollSteps: number;
  /** Таймаут для GSAP анимаций (ms) */
  gsapTimeout: number;
  /** Задержка между скроллом и ожиданием (ms) */
  scrollDelay: number;
}

/**
 * Конфигурация пагинации
 */
export interface PaginationConfig {
  /** Максимальное количество шагов infinite scroll */
  maxScrollSteps: number;
}

/**
 * Конфигурация CDP capture
 */
export interface CdpCaptureConfig {
  /** Таймаут ожидания network idle после скролла (ms) */
  networkIdleTimeout: number;
  /** Задержка для pending fetch/XHR (ms) */
  pendingRequestDelay: number;
}

/**
 * Конфигурация lazy loading
 */
export interface LazyLoadingConfig {
  /** Минимальное количество шагов скролла */
  minSteps: number;
  /** Максимальное количество шагов скролла */
  maxSteps: number;
  /** Таймаут сети между шагами (ms) */
  networkTimeoutMs: number;
  /** Финальный таймаут сети (ms) */
  finalNetworkTimeoutMs: number;
}

/**
 * Полная конфигурация PageHandler
 */
export interface PageHandlerConfig {
  pageReady: PageReadyConfig;
  animation: AnimationConfig;
  pagination: PaginationConfig;
  cdpCapture: CdpCaptureConfig;
  lazyLoading: LazyLoadingConfig;
}

/**
 * Дефолтная конфигурация PageHandler
 */
export const DEFAULT_PAGE_HANDLER_CONFIG: PageHandlerConfig = {
  pageReady: {
    loadTimeout: 15000,
    networkIdleTimeout: 5000,
    useMutationObserver: true,
    checkFonts: true,
    webGlTimeout: 30000,
  },
  animation: {
    waitTimeout: 5000,
    scrollSteps: 10,
    gsapTimeout: 5000,
    scrollDelay: 100,
  },
  pagination: {
    maxScrollSteps: 5,
  },
  cdpCapture: {
    networkIdleTimeout: 5000,
    pendingRequestDelay: 1000,
  },
  lazyLoading: {
    minSteps: 10,
    maxSteps: 30,
    networkTimeoutMs: 2000,
    finalNetworkTimeoutMs: 5000,
  },
};

/**
 * Результат извлечения ассетов
 */
export interface AssetExtractionResult {
  /** Список URL ассетов */
  urls: string[];
  /** Статистика по типам */
  stats: {
    css: number;
    js: number;
    jsModule: number;
    images: number;
    favicon: number;
    manifest: number;
    dynamic: number;
  };
}
