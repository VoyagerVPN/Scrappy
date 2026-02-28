/**
 * Типы для детекции типа сайта
 *
 * Иерархическая система типов:
 * - RenderingType: способ рендеринга контента (behavioural)
 * - SiteBehaviour: анализ поведения сайта (behavioural)
 * - SiteCategory: определяет стратегию краулинга
 * - SiteType: конкретная платформа (optional hints)
 */

// ============================================================
// BEHAVIOURAL ANALYSIS TYPES (универсальная детекция)
// ============================================================

/**
 * Тип рендеринга контента
 *
 * Определяется анализом HTML, не whitelist паттернов
 */
export type RenderingType =
  | 'csr'     // Client-Side Rendering — пустой HTML + JS bundles
  | 'ssr'     // Server-Side Rendering — полный HTML + hydration
  | 'ssg'     // Static Site Generation — чистый статический HTML
  | 'hybrid'; // Islands Architecture — статический + интерактивные островки

/**
 * Поведение сайта (результат behavioural analysis)
 */
export interface SiteBehaviour {
  /** Тип рендеринга */
  renderingType: RenderingType;

  /** Есть ли текстовый контент в HTML */
  hasTextContent: boolean;

  /** Количество script тегов */
  scriptCount: number;

  /** Есть ли признаки hydration данных */
  hasHydrationData: boolean;

  /** Есть ли признаки WebGL/Canvas рендеринга */
  hasWebgl: boolean;

  /** WebGL score (0-1) — уверенность в наличии WebGL контента */
  webglScore: number;

  /** Требуется ли браузер для рендеринга */
  needsBrowser: boolean;

  /** Уверенность определения (0-1) */
  confidence: number;

  /** Найденные индикаторы */
  indicators: string[];
}

/**
 * Результат behavioural анализа
 */
export interface BehaviouralResult {
  /** Поведение сайта */
  behaviour: SiteBehaviour;

  /** Рекомендуемая стратегия краулинга */
  recommendedStrategy: 'static' | 'spa';

  /** Уверенность рекомендации (0-1) */
  confidence: number;
}

// ============================================================
// PLATFORM DETECTION TYPES (optional hints)
// ============================================================

/**
 * Категория сайта (определяет стратегию краулинга)
 */
export type SiteCategory =
  | 'static'   // Статический HTML — CheerioCrawler
  | 'spa'      // SPA с клиентским роутингом — PlaywrightCrawler
  | 'hybrid'   // Islands Architecture (Astro) — гибридная стратегия
  | 'builder'; // No-code конструкторы — специализированные handlers

/**
 * Платформа (определяет специфичную обработку)
 */
export type SiteType =
  // === BASE ===
  | 'static'        // Статический HTML
  | 'spa-unknown'   // SPA с неопределённым фреймворком (fallback)
  // === FRAMEWORKS ===
  | 'next'          // Next.js SSR/SSG
  | 'nuxt'          // Nuxt.js SSR/SSG
  | 'remix'         // Remix (React-based SSR)
  | 'react'         // React SPA (CRA, Vite)
  | 'vue'           // Vue SPA
  | 'angular'       // Angular SPA
  | 'svelte'        // Svelte/SvelteKit
  | 'astro'         // Astro (Islands Architecture)
  // === BUILDERS ===
  | 'wix'           // Wix
  | 'tilda'         // Tilda
  | 'webflow'       // Webflow
  | 'framer'        // Framer
  | 'squarespace'   // Squarespace
  // === CMS ===
  | 'wordpress'     // WordPress
  | 'shopify'       // Shopify
  | 'bitrix'        // Bitrix
  // === DOCS ===
  | 'docusaurus'    // Docusaurus
  | 'vitepress';    // VitePress

/**
 * Результат детекции типа сайта
 */
export interface SiteDetectionResult {
  /** Определённый тип сайта */
  type: SiteType;

  /** Категория сайта */
  category: SiteCategory;

  /** Уверенность детекции (0-1) */
  confidence: number;

  /** Дополнительные метаданные */
  metadata?: SiteDetectionMetadata;

  /** Источник детекции */
  source: 'headers' | 'html' | 'url' | 'default';

  /** Время детекции (ms) */
  detectionTime?: number;
}

/**
 * Метаданные детекции
 */
export interface SiteDetectionMetadata {
  /** Определённый фреймворк */
  framework?: string;

  /** Требуется ли браузер для рендеринга */
  requiresBrowser: boolean;

  /** Рекомендуемая стратегия */
  recommendedStrategy: 'static' | 'spa';

  /** Версия фреймворка (если определена) */
  frameworkVersion?: string;

  /** Дополнительные признаки */
  indicators?: string[];
}

/**
 * Настройки для handlers по платформам
 */
export interface PlatformHandlerHints {
  /** Таймаут ожидания страницы (ms) */
  pageTimeout: number;

  /** Задержка после load для SPA рендеринга (ms) */
  spaDelayMs: number;

  /** Блокировать аналитику и трекеры */
  blockAnalytics: boolean;

  /** Требуется MPA force параметр (Wix) */
  requiresMpa: boolean;

  /** CDN паттерны для ассетов */
  cdnPatterns: string[];

  /** DOM селекторы для очистки */
  cleanupSelectors: string[];

  /** Специфичные селекторы ожидания */
  waitForSelectors?: string[];
}

/**
 * Конфигурация детектора
 */
export interface SiteDetectorConfig {
  /** Таймаут для HTTP запросов при детекции (ms) */
  timeout?: number;

  /** Максимальный размер HTML для анализа (bytes) */
  maxHtmlSize?: number;

  /** Минимальная длина контента для определения "пустоты" */
  minContentLength?: number;

  /** Включить детекцию по headers */
  useHeadersDetection?: boolean;

  /** Включить детекцию по HTML контенту */
  useHtmlDetection?: boolean;
}

/**
 * HTTP заголовки для детекции
 */
export interface DetectionHeaders {
  'x-wix-request-id'?: string;
  'x-tilda'?: string;
  'x-powered-by'?: string;
  'server'?: string;
  'set-cookie'?: string | string[];
  [key: string]: string | string[] | undefined;
}

/**
 * Паттерны для детекции платформ
 */
export interface PlatformPatterns {
  /** Название платформы */
  name: SiteType;

  /** Категория платформы */
  category: SiteCategory;

  /** Паттерны в HTML */
  htmlPatterns: RegExp[];

  /** Паттерны в headers */
  headerPatterns: Record<string, RegExp>;

  /** Глобальные переменные в window */
  windowGlobals?: string[];

  /** DOM селекторы */
  domSelectors?: string[];

  /** CDN паттерны */
  cdnPatterns?: string[];
}

/**
 * Результат быстрой детекции (без полного HTML)
 */
export interface QuickDetectionResult {
  /** Предполагаемый тип */
  type: SiteType;

  /** Категория сайта */
  category: SiteCategory;

  /** Требуется ли полный анализ HTML */
  needsFullAnalysis: boolean;

  /** Уверенность на основе headers/URL */
  confidence: number;
}

/**
 * Результат проверки паттернов
 */
export interface PatternMatchResult {
  /** Детектирована ли платформа */
  detected: boolean;

  /** Уверенность (0-1) */
  confidence: number;

  /** Найденные индикаторы */
  indicators: string[];

  /** Количество совпадений */
  matchCount: number;
}

/**
 * Статистика детекции
 */
export interface DetectionStats {
  /** Общее количество детекций */
  total: number;

  /** По типам */
  byType: Record<SiteType, number>;

  /** По категориям */
  byCategory: Record<SiteCategory, number>;

  /** Среднее время детекции */
  avgDetectionTime: number;

  /** Количество fallback на Playwright */
  fallbackCount: number;
}

/**
 * Результат behavioural анализа
 */
export interface BehaviouralAnalysisResult {
  /** Определённое поведение */
  behaviour: SiteBehaviour;

  /** Рекомендуемая стратегия краулинга */
  recommendedStrategy: 'static' | 'spa';

  /** Требуется ли fallback на браузер */
  requiresFallback: boolean;

  /** Уверенность детекции (0-1) */
  confidence: number;

  /** Время анализа (ms) */
  analysisTime?: number;
}
