/**
 * Типы краулера
 */

/**
 * Результат краулинга
 */
export interface CrawlResult {
  /** Количество проскрапленных страниц */
  pagesScraped: number;
  /** Количество скачанных ассетов */
  assetsDownloaded: number;
  /** Ошибки */
  errors: CrawlError[];
  /** Длительность в миллисекундах */
  duration: number;
}

/**
 * Контекст обработки страницы
 */
export interface PageContext {
  /** Базовый URL текущей страницы (для резолвинга относительных путей) */
  baseUrl: string;
  /** Основной домен сайта (для same-domain фильтрации) */
  originDomain: string;
  /** Текущая глубина */
  currentDepth: number;
  /** Максимальная глубина */
  maxDepth: number;
}

/**
 * Результат обработки страницы
 */
export interface PageResult {
  /** HTML содержимое (с переписанными ссылками) */
  html: string;
  /** Найденные ссылки */
  links: string[];
  /** Найденные ассеты (абсолютные URL для скачивания) */
  assets: string[];
  /** Глубина страницы */
  depth: number;
}

/**
 * Ошибка краулинга
 */
export interface CrawlError {
  /** URL, на котором произошла ошибка */
  url: string;
  /** Код ошибки */
  code: string;
  /** Сообщение об ошибке */
  message: string;
  /** Время возникновения */
  timestamp: Date;
}

/**
 * Тип пагинации
 */
export enum PaginationType {
  INFINITE_SCROLL = 'infinite_scroll',
  LOAD_MORE = 'load_more',
  CLASSIC = 'classic',
  NONE = 'none',
}

/**
 * Маппинг для SPA-навигации
 * 
 * Используется ServiceWorker для перехвата navigate requests
 * и возврата соответствующих статических HTML файлов.
 */
export interface NavigationMapping {
  /** URL path (например, '/projects/devin_ai/') */
  urlPath: string;
  /** Локальный путь к HTML файлу (например, '/projects/devin_ai/index.html') */
  localPath: string;
}

/**
 * Информация о странице для генерации навигации
 */
export interface ScrapedPageInfo {
  /** Оригинальный URL страницы */
  url: string;
  /** Локальный путь сохранённого HTML */
  localPath: string;
}
