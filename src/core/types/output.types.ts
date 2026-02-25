/**
 * Типы вывода результатов
 */

/**
 * Опции для резолвинга путей ассетов
 */
export interface AssetPathOptions {
  /** Базовый URL сайта для определения same-origin */
  baseUrl?: string;
  /** Content-Type из HTTP ответа (для добавления расширения если нужно) */
  contentType?: string;
}

/**
 * Маппинг URL → файл
 */
export interface PathMapping {
  /** Оригинальный URL */
  url: string;
  /** Путь к файлу */
  filePath: string;
  /** Глубина URL */
  depth: number;
  /** Есть ли query string */
  hasQueryString: boolean;
}

/**
 * Правило переписывания ссылок
 */
export interface RewriteRule {
  /** Оригинальный URL */
  from: string;
  /** Локальный путь */
  to: string;
  /** Тип контекста */
  type: 'html' | 'css' | 'js';
}

/**
 * Контекст для переписывания HTML
 */
export interface HtmlRewriteContext {
  /** Базовый URL сайта */
  baseUrl: string;
  /** Правила переписывания */
  rules: RewriteRule[];
  /** Директория ассетов */
  assetDirectory: string;
}
