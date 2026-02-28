/**
 * ContentDetector — детекция типа контента HTML
 *
 * Pattern: Strategy (GoF)
 * Principle: Single Responsibility (SOLID) — только детекция контента
 *
 * Определяет:
 * - Является ли HTML SPA-приложением
 * - Является ли HTML статическим контентом
 */

/**
 * Паттерны SPA фреймворков
 */
const SPA_PATTERNS: RegExp[] = [
  // Next.js
  /<div id="(__next|__nuxt|root|app)"><\/div>/i,
  /window\.__NEXT_DATA__/,
  /window\.__NUXT__/,
  // React
  /data-reactroot/,
  /data-reactid/,
  // Vue
  /data-v-/,
  // Angular
  /ng-version/,
  /ng-app/,
  // Wix
  /wix-thunderbolt/,
  /wixstatic\.com/,
  /parastorage\.com/,
  // Tilda
  /tilda-blocks/,
  /tilda\.ws/,
  /tilda\.cc/,
];

/**
 * Минимальный объём текстового контента для статики
 */
const MIN_STATIC_CONTENT_LENGTH = 100;

/**
 * ContentDetector — детектирует тип HTML контента
 */
export class ContentDetector {
  /**
   * Проверяет, является ли HTML SPA-приложением
   */
  static isSpaHtml(html: string): boolean {
    return SPA_PATTERNS.some((pattern) => pattern.test(html));
  }

  /**
   * Проверяет, является ли HTML статическим контентом
   *
   * Критерий: достаточный объём текста после удаления script/style
   */
  static isStaticHtml(html: string): boolean {
    const textContent = this.extractTextContent(html);
    return textContent.length >= MIN_STATIC_CONTENT_LENGTH;
  }

  /**
   * Определяет тип контента
   *
   * @returns 'spa' | 'static' | 'unknown'
   */
  static detectContentType(html: string): 'spa' | 'static' | 'unknown' {
    // Сначала проверяем SPA паттерны
    if (this.isSpaHtml(html)) {
      return 'spa';
    }

    // Затем проверяем объём контента
    if (this.isStaticHtml(html)) {
      return 'static';
    }

    // Мало контента и нет SPA паттернов — возможно SPA с JS rendering
    return 'unknown';
  }

  /**
   * Извлекает текстовый контент из HTML
   */
  private static extractTextContent(html: string): string {
    return html
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
}
