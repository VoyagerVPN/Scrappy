/**
 * BehaviouralAnalyzer — универсальный анализ HTML без whitelist
 *
 * SOLID: Single Responsibility — только анализ поведения HTML
 * DRY: Единая логика для всех сайтов, *
 * Подход: Анализ признаков в HTML для определения rendering type,
 * вместо whitelist паттернов конкретных платформ.
 */

import type {
  SiteBehaviour,
  RenderingType,
  BehaviouralAnalysisResult,
} from '../types';

/**
 * Конфигурация анализатора
 */
export interface BehaviouralAnalyzerConfig {
  /** Минимальная длина текста для признания контента */
  minContentLength?: number;
  /** Порог скриптов для признания SPA */
  minScriptsForSpa?: number;
}

/**
 * Признаки hydration данных (SSR фреймворки)
 */
const HYDRATION_MARKERS = [
  '__NEXT_DATA__',
  '__NUXT__',
  '__remixContext',
  '__svelte',
  'astro-island',
  'data-astro-source',
] as const;

/**
 * Признаки CSR (Client-Side Rendering)
 */
const CSR_INDICATORS = [
  'id="root"',
  'id="app"',
  'id="__next"',
  'id="__nuxt"',
  'data-reactroot',
  'data-v-',
  'ng-version',
] as const;

/**
 * Признаки WebGL/Canvas рендеринга
 * Эти индикаторы означают что контент рендерится в браузере через WebGL
 * и не может быть захвачен static crawler (Cheerio)
 */
const WEBGL_INDICATORS = [
  '<canvas',                    // Canvas element — основа WebGL
  'THREE.',                     // Three.js — самый популярный WebGL фреймворк
  'WebGLRenderingContext',      // Native WebGL API
  'createShader',               // WebGL shader compilation
  'createProgram',              // WebGL program linking
  'requestAnimationFrame',      // Animation loop (часто используется с WebGL)
  'babylon.js',                 // Babylon.js — игровой движок
  'regl(',                      // regl — функциональный WebGL
  'OGL',                        // OGL — минимальный WebGL
  'luma.gl',                    // luma.gl — Uber's WebGL
  'deck.gl',                    // deck.gl — визуализация данных
  'PIXI',                       // PixiJS — 2D WebGL
  'gsap',                       // GSAP — часто с WebGL анимациями
  'ScrollTrigger',              // GSAP ScrollTrigger
  'WebGL2RenderingContext',     // WebGL 2.0
  'getContext("webgl"',         // Direct WebGL context
  'getContext("experimental-webgl"', // Legacy WebGL context
] as const;

/**
 * BehaviouralAnalyzer — анализ HTML для определения типа рендеринга
 *
 * Универсальный подход:
 * - Анализирует контент, скрипты, hydration данные
 * - Не зависит от конкретных платформ
 * - Работает для любого сайта
 */
export class BehaviouralAnalyzer {
  private readonly config: Required<BehaviouralAnalyzerConfig>;

  constructor(config?: BehaviouralAnalyzerConfig) {
    this.config = {
      minContentLength: config?.minContentLength ?? 100,
      minScriptsForSpa: config?.minScriptsForSpa ?? 2,
    };
  }

  /**
   * Анализирует HTML и определяет поведение сайта
   */
  analyse(html: string): BehaviouralAnalysisResult {
    const startTime = Date.now();
    const indicators: string[] = [];

    // 1. Извлекаем текстовый контент
    const textContent = this.extractTextContent(html);
    const hasTextContent = textContent.length >= this.config.minContentLength;

    if (hasTextContent) {
      indicators.push(`text-content:${textContent.length}`);
    }

    // 2. Считаем скрипты
    const scriptCount = this.countScripts(html);
    indicators.push(`scripts:${scriptCount}`);

    // 3. Проверяем hydration данные
    const hasHydrationData = this.checkHydrationData(html);
    if (hasHydrationData) {
      indicators.push('hydration-data');
    }

    // 4. Проверяем CSR индикаторы
    const csrScore = this.calculateCsrScore(html);
    if (csrScore > 0) {
      indicators.push(`csr-score:${csrScore}`);
    }

    // 5. Проверяем WebGL/Canvas индикаторы (NEW)
    const webglScore = this.calculateWebglScore(html);
    const hasWebgl = webglScore >= 0.15; // Один индикатор (<canvas) достаточен
    if (webglScore > 0) {
      indicators.push(`webgl-score:${webglScore.toFixed(2)}`);
    }

    // 6. Определяем rendering type
    const renderingType = this.determineRenderingType(
      hasTextContent,
      scriptCount,
      hasHydrationData,
      csrScore,
      webglScore,
    );

    // 7. Определяем нужен ли браузер
    const needsBrowser = this.needsBrowserRendering(
      renderingType,
      hasTextContent,
      scriptCount,
      webglScore,
    );

    // 8. Строим результат
    const behaviour: SiteBehaviour = {
      renderingType,
      hasTextContent,
      scriptCount,
      hasHydrationData,
      hasWebgl,
      webglScore,
      needsBrowser,
      confidence: this.calculateConfidence(hasTextContent, scriptCount, hasHydrationData, webglScore),
      indicators,
    };

    return {
      behaviour,
      recommendedStrategy: needsBrowser ? 'spa' : 'static',
      requiresFallback: !hasTextContent && scriptCount > 0 || hasWebgl,
      confidence: behaviour.confidence,
      analysisTime: Date.now() - startTime,
    };
  }

  /**
   * Быстрая проверка — нужен ли браузер?
   */
  needsBrowserQuick(html: string): boolean {
    const textContent = this.extractTextContent(html);
    const scriptCount = this.countScripts(html);

    // Пустой контент + есть скрипты = CSR
    return textContent.length < this.config.minContentLength
      && scriptCount >= this.config.minScriptsForSpa;
  }

  /**
   * Извлекает текстовый контент из HTML
   */
  private extractTextContent(html: string): string {
    return html
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<!--[^\-\->]*-->/g, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Считает количество script тегов
   */
  private countScripts(html: string): number {
    const matches = html.match(/<script[^>]*>/gi);
    return matches ? matches.length : 0;
  }

  /**
   * Проверяет наличие hydration данных
   */
  private checkHydrationData(html: string): boolean {
    return HYDRATION_MARKERS.some(marker => html.includes(marker));
  }

  /**
   * Вычисляет CSR score (0-1)
   */
  private calculateCsrScore(html: string): number {
    let score = 0;

    for (const indicator of CSR_INDICATORS) {
      if (html.includes(indicator)) {
        score += 0.2;
      }
    }

    return Math.min(1, score);
  }

  /**
   * Вычисляет WebGL score (0-1)
   * WebGL-сайты требуют браузер для рендеринга canvas контента
   */
  private calculateWebglScore(html: string): number {
    let score = 0;

    for (const indicator of WEBGL_INDICATORS) {
      if (html.includes(indicator)) {
        score += 0.15;
      }
    }

    return Math.min(1, score);
  }

  /**
   * Определяет тип рендеринга
   */
  private determineRenderingType(
    hasTextContent: boolean,
    scriptCount: number,
    hasHydrationData: boolean,
    csrScore: number,
    webglScore: number,
  ): RenderingType {
    // WebGL контент требует браузер — приоритет над остальным
    // Порог 0.15 = один canvas индикатор достаточен для детекции
    if (webglScore >= 0.15) {
      // WebGL с hydration = hybrid (Astro + Three.js)
      if (hasHydrationData && hasTextContent) {
        return 'hybrid';
      }
      // Чистый WebGL = CSR
      return 'csr';
    }

    // Hydration данные = SSR/SSG
    if (hasHydrationData) {
      // Astro islands
      if (hasTextContent && scriptCount > 0) {
        return 'hybrid';
      }
      return 'ssr';
    }

    // Пустой контент + скрипты = CSR
    if (!hasTextContent && scriptCount > 0) {
      return 'csr';
    }

    // CSR индикаторы + контент = CSR (но с SEO-friendly)
    if (csrScore > 0.4 && hasTextContent) {
      return 'csr';
    }

    // По умолчанию — статический
    return 'ssg';
  }

  /**
   * Определяет, нужен ли браузер для рендеринга
   */
  private needsBrowserRendering(
    renderingType: RenderingType,
    hasTextContent: boolean,
    scriptCount: number,
    webglScore: number,
  ): boolean {
    // WebGL требует браузер для canvas рендеринга
    if (webglScore >= 0.15) {
      return true;
    }

    // CSR всегда требует браузер
    if (renderingType === 'csr') {
      return true;
    }

    // Hybrid — зависит от конкретного случая
    if (renderingType === 'hybrid') {
      return scriptCount > 3; // Много скриптов = нужен браузер
    }

    // SSR/SSG — обычно не требует браузера
    // Но если нет контента, возможно нужен fallback
    return !hasTextContent && scriptCount > 0;
  }

  /**
   * Вычисляет уверенность детекции
   */
  private calculateConfidence(
    hasTextContent: boolean,
    scriptCount: number,
    hasHydrationData: boolean,
    webglScore: number,
  ): number {
    let confidence = 0.5;

    // Есть контент = выше уверенность в статике
    if (hasTextContent) {
      confidence += 0.3;
    }

    // Есть hydration = выше уверенность в SSR
    if (hasHydrationData) {
      confidence += 0.2;
    }

    // Много скриптов без контента = выше уверенность в CSR
    if (!hasTextContent && scriptCount > 2) {
      confidence += 0.2;
    }

    // WebGL индикаторы = выше уверенность в браузерном рендеринге
    if (webglScore >= 0.15) {
      confidence += 0.2;
    }

    return Math.min(0.95, confidence);
  }
}
