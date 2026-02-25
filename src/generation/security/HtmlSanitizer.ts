/**
 * Санитизатор HTML для защиты от XSS атак
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Отвечает только за очистку HTML от опасного контента
 *
 * Защита:
 * - DOMPurify для основной санитизации
 * - Regex fallback для inline handlers (DOMPurify может пропустить)
 * - Блокировка javascript: и data: URLs
 */

import type { ILogger } from '@core/interfaces';
import type { ISanitizer, SanitizationResult } from '../interfaces';

// Тип DOMPurify для динамической загрузки
type DOMPurifyModule = {
  sanitize: (html: string, opts?: DOMPurifyConfig) => string;
};

interface DOMPurifyConfig {
  ALLOWED_TAGS?: string[];
  ALLOWED_ATTR?: string[];
  KEEP_CONTENT?: boolean;
}

/**
 * HTML санитизатор с защитой от XSS
 */
export class HtmlSanitizer implements ISanitizer {
  private dompurify: DOMPurifyModule | null = null;

  /**
   * Inline handlers которые могут обойти DOMPurify
   */
  private static readonly INLINE_HANDLER_PATTERN = /\s(on[a-z]+)\s*=/gi;

  /**
   * javascript: URLs в href/src
   */
  private static readonly JAVASCRIPT_URL_PATTERN = /javascript\s*:/gi;

  /**
   * data:text/html URLs (могут содержать XSS)
   */
  private static readonly DATA_URL_PATTERN = /data\s*:\s*text\/html/gi;

  constructor(private readonly logger: ILogger) {}

  /**
   * Инициализация DOMPurify
   * Динамический import для isomorphic поддержки
   */
  async initialize(): Promise<void> {
    if (this.dompurify) {
      return;
    }

    try {
      // В Node.js используем jsdom для создания DOM
      const { JSDOM } = await import('jsdom');
      const dom = new JSDOM('');
      const domPurifyModule = await import('dompurify');
      // Cast для работы с ESM/CJS совместимостью
      this.dompurify = domPurifyModule.default(dom.window) as DOMPurifyModule;
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.logger.error('Failed to initialize DOMPurify', err);
      // Fallback: работаем без DOMPurify, только regex
    }
  }

  /**
   * Санитизирует HTML для безопасного рендеринга
   *
   * @throws Error если DOMPurify не инициализирован
   */
  sanitize(html: string): SanitizationResult {
    const removedAttributes: string[] = [];
    let wasSanitized = false;

    // 0. Проверка инициализации - КРИТИЧНО для безопасности
    if (!this.dompurify) {
      this.logger.error('DOMPurify not initialized - cannot sanitize HTML safely');
      throw new Error('HtmlSanitizer: DOMPurify not initialized. Call initialize() first.');
    }

    // 1. DOMPurify санитизация
    let clean = this.dompurify.sanitize(html, {
      ALLOWED_TAGS: this.getAllowedTags(),
      ALLOWED_ATTR: this.getAllowedAttrs(),
      KEEP_CONTENT: true,
    });

    // 2. Удаляем inline handlers (DOMPurify может пропустить некоторые)
    clean = clean.replace(HtmlSanitizer.INLINE_HANDLER_PATTERN, (_, handler) => {
      removedAttributes.push(handler);
      wasSanitized = true;
      return ' data-blocked-handler=';
    });

    // 3. Удаляем javascript: URLs
    clean = clean.replace(HtmlSanitizer.JAVASCRIPT_URL_PATTERN, () => {
      wasSanitized = true;
      return 'blocked:';
    });

    // 4. Удаляем data:text/html URLs
    clean = clean.replace(HtmlSanitizer.DATA_URL_PATTERN, () => {
      wasSanitized = true;
      return 'blocked:';
    });

    if (wasSanitized) {
      this.logger.warn('HTML sanitized', { removedAttributes });
    }

    return { html: clean, wasSanitized, removedAttributes };
  }

  /**
   * Проверяет, содержит ли HTML опасный контент
   */
  hasDangerousContent(html: string): boolean {
    return (
      HtmlSanitizer.INLINE_HANDLER_PATTERN.test(html) ||
      HtmlSanitizer.JAVASCRIPT_URL_PATTERN.test(html) ||
      HtmlSanitizer.DATA_URL_PATTERN.test(html)
    );
  }

  /**
   * Проверяет, инициализирован ли санитизатор
   *
   * Использовать перед sanitize() для graceful handling
   */
  isInitialized(): boolean {
    return this.dompurify !== null;
  }

  /**
   * Разрешённые HTML теги
   */
  private getAllowedTags(): string[] {
    return [
      // Структурные
      'a', 'abbr', 'address', 'article', 'aside', 'b', 'bdi', 'bdo',
      'blockquote', 'body', 'br', 'button',
      // Текст
      'cite', 'code', 'data', 'datalist', 'dd', 'del', 'details',
      'dfn', 'dialog', 'div', 'dl', 'dt', 'em',
      // Формы
      'fieldset', 'figcaption', 'figure', 'footer', 'form',
      // Заголовки
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'head', 'header', 'hr',
      // Контент
      'html', 'i', 'img', 'input', 'ins', 'kbd', 'label', 'legend',
      'li', 'main', 'map', 'mark', 'menu', 'menuitem', 'meter',
      // Навигация
      'nav', 'ol', 'optgroup', 'option', 'output',
      // Прочее
      'p', 'param', 'picture', 'pre', 'progress', 'q', 'rp',
      'rt', 'ruby', 's', 'samp', 'section', 'select', 'small',
      'source', 'span', 'strong', 'sub', 'summary', 'sup',
      'table', 'tbody', 'td', 'template', 'textarea', 'tfoot',
      'th', 'thead', 'time', 'title', 'tr', 'track', 'u', 'ul',
      'var', 'video', 'wbr',
      // SVG
      'svg', 'path', 'circle', 'rect', 'ellipse', 'line', 'polyline',
      'polygon', 'text', 'tspan', 'g', 'defs', 'clipPath', 'mask',
      'pattern', 'linearGradient', 'radialGradient', 'stop', 'use',
      'symbol', 'marker', 'filter', 'feGaussianBlur', 'feOffset',
      'feBlend', 'feComposite', 'feColorMatrix', 'feFlood',
    ];
  }

  /**
   * Разрешённые атрибуты
   */
  private getAllowedAttrs(): string[] {
    return [
      // Глобальные
      'class', 'id', 'style', 'title', 'lang', 'dir', 'hidden',
      'tabindex', 'accesskey', 'draggable', 'spellcheck',
      // Ссылки
      'href', 'target', 'rel', 'download', 'hreflang',
      // Медиа
      'src', 'alt', 'width', 'height', 'loading', 'decoding',
      // Формы
      'name', 'value', 'placeholder', 'disabled', 'readonly',
      'checked', 'selected', 'multiple', 'accept', 'autocomplete',
      'min', 'max', 'step', 'pattern', 'required', 'autofocus',
      'rows', 'cols', 'wrap', 'for', 'form', 'action', 'method',
      'enctype', 'novalidate',
      // ARIA (критично для доступности)
      'aria-label', 'aria-labelledby', 'aria-describedby',
      'aria-expanded', 'aria-hidden', 'aria-live', 'aria-atomic',
      'aria-disabled', 'aria-selected', 'aria-checked', 'aria-pressed',
      'role',
      // Data атрибуты
      'data-*',
      // SVG атрибуты
      'viewBox', 'fill', 'stroke', 'stroke-width', 'd', 'transform',
      'x', 'y', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2',
      'xlink:href', 'xmlns', 'preserveAspectRatio', 'stroke-linecap',
      'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray',
      'stroke-dashoffset', 'stroke-opacity', 'fill-opacity', 'fill-rule',
      'clip-path', 'clip-rule', 'opacity', 'id', 'class',
    ];
  }
}
