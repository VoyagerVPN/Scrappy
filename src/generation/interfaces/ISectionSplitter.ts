/**
 * Интерфейс для разбиения HTML на секции
 *
 * SOLID: Interface Segregation Principle (ISP)
 * Минимальный интерфейс для задачи разбиения HTML
 */

/**
 * Результат разбиения HTML на секцию
 */
export interface HtmlSection {
  /** Сырой HTML секции */
  html: string;
  /** Имя тега секции (section, header, footer, main, aside, nav) */
  tagName: string;
  /** Предложение для имени React компонента */
  componentSuggestion: string;
  /** CSS классы секции */
  cssClasses: string[];
  /** Глубина вложенности в DOM дереве */
  depth: number;
  /** Индекс среди siblings */
  index: number;
}

/**
 * Опции для разбиения HTML
 */
export interface SplitOptions {
  /** Префикс для имени компонента (например, 'Main' или 'Ru') */
  pagePrefix: string;
  /** Максимальное количество строк в компоненте */
  maxLines: number;
  /** Теги для извлечения как отдельные секции */
  sectionTags?: string[];
}

/**
 * Интерфейс сплиттера HTML на секции
 *
 * Реализации:
 * - DomSectionSplitter (JSDOM-based, рекомендуется)
 * - RegexSectionSplitter (fallback, устаревший)
 */
export interface ISectionSplitter {
  /**
   * Разбивает HTML на секции для генерации React компонентов
   *
   * @param html - HTML контент для разбиения
   * @param options - Опции разбиения
   * @returns Массив секций HTML
   */
  split(html: string, options: SplitOptions): Promise<HtmlSection[]>;

  /**
   * Проверяет, может ли HTML быть разбит на секции
   *
   * @param html - HTML для проверки
   * @returns true если HTML содержит секции
   */
  hasSections(html: string): boolean;
}
