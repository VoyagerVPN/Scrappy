/**
 * DOM-based сплиттер HTML на секции
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Отвечает только за разбиение HTML на секции через DOM traversal
 *
 * Преимущества над regex:
 * - Корректная обработка вложенных структур
 * - Гарантированно валидный HTML
 * - Точное определение границ элементов
 */

import type { ILogger } from '@core/interfaces';
import type { ISectionSplitter, HtmlSection, SplitOptions } from '../interfaces';

/**
 * Теги секций по умолчанию
 */
const DEFAULT_SECTION_TAGS = ['header', 'section', 'footer', 'main', 'aside', 'nav'] as const;

/**
 * DOM-based сплиттер HTML на секции
 *
 * Использует JSDOM для парсинга HTML и рекурсивного обхода DOM дерева.
 * Гарантирует корректное разбиение даже при глубокой вложенности.
 */
export class DomSectionSplitter implements ISectionSplitter {
  constructor(private readonly logger: ILogger) {}

  /**
   * Разбивает HTML на секции для генерации React компонентов
   */
  async split(html: string, options: SplitOptions): Promise<HtmlSection[]> {
    const { pagePrefix, maxLines, sectionTags = DEFAULT_SECTION_TAGS } = options;

    this.logger.info('Starting DOM-based section splitting', {
      htmlLength: html.length,
      pagePrefix,
      maxLines,
    });

    // Динамический import JSDOM (уже есть в зависимостях)
    const { JSDOM } = await import('jsdom');

    // Парсим HTML
    const dom = new JSDOM(html, {
      includeNodeLocations: true,
    });

    const document = dom.window.document;

    // Находим body или используем весь документ
    const root = document.body || document.documentElement;

    // Извлекаем секции
    const sections = this.extractSections(root, sectionTags, pagePrefix);

    // Если секций не найдено — создаём одну Main секцию
    if (sections.length === 0) {
      this.logger.info('No sections found, creating single Main component');
      sections.push({
        html: root.innerHTML,
        tagName: 'main',
        componentSuggestion: `${pagePrefix}Main`,
        cssClasses: [],
        depth: 0,
        index: 0,
      });
    }

    // Разбиваем большие секции на части (async)
    const finalSections = await this.splitLargeSections(sections, maxLines, JSDOM);

    this.logger.info('Section splitting completed', {
      totalSections: finalSections.length,
      tags: [...new Set(finalSections.map((s) => s.tagName))],
    });

    // Освобождаем память
    dom.window.close();

    return finalSections;
  }

  /**
   * Проверяет, содержит ли HTML секции
   */
  hasSections(html: string): boolean {
    return DEFAULT_SECTION_TAGS.some((tag) => {
      const regex = new RegExp(`<${tag}[^>]*>`, 'gi');
      return regex.test(html);
    });
  }

  /**
   * Рекурсивно извлекает секции из DOM дерева
   */
  private extractSections(
    node: Element,
    sectionTags: readonly string[],
    pagePrefix: string,
    depth: number = 0,
  ): HtmlSection[] {
    const sections: HtmlSection[] = [];
    let sectionIndex = 0;

    // Обходим детей
    for (const child of Array.from(node.children)) {
      const tagName = child.tagName.toLowerCase();

      // Проверяем, является ли элемент секцией
      if (sectionTags.includes(tagName)) {
        // Проверяем, что секция не вложена в другую секцию того же типа
        const isTopLevel = !this.isNestedInSection(child, sectionTags);

        if (isTopLevel) {
          const html = child.outerHTML;
          const cssClasses = this.extractClasses(child);

          sections.push({
            html,
            tagName,
            componentSuggestion: this.generateComponentName(
              tagName,
              pagePrefix,
              sectionIndex,
            ),
            cssClasses,
            depth,
            index: sectionIndex++,
          });

          // НЕ рекурсивно обходим детей — мы уже взяли всю секцию целиком
          // Это предотвращает дублирование вложенных секций
          continue;
        }
      }

      // Если элемент не секция — рекурсивно обходим его детей
      const childSections = this.extractSections(
        child,
        sectionTags,
        pagePrefix,
        depth + 1,
      );
      sections.push(...childSections);
    }

    // Сортируем по позиции в документе (depth + index)
    return this.sortByDocumentPosition(sections);
  }

  /**
   * Проверяет, вложен ли элемент в секцию того же типа
   */
  private isNestedInSection(
    element: Element,
    sectionTags: readonly string[],
  ): boolean {
    let parent = element.parentElement;

    while (parent) {
      const parentTag = parent.tagName.toLowerCase();

      // Если родитель — секция, проверяем тип
      if (sectionTags.includes(parentTag)) {
        return true;
      }

      parent = parent.parentElement;
    }

    return false;
  }

  /**
   * Извлекает CSS классы из элемента
   */
  private extractClasses(element: Element): string[] {
    const classAttr = element.getAttribute('class');
    if (!classAttr) return [];

    return classAttr
      .split(/\s+/)
      .filter((cls) => cls.length > 0);
  }

  /**
   * Генерирует имя React компонента
   */
  private generateComponentName(
    tagName: string,
    pagePrefix: string,
    index: number,
  ): string {
    const capitalizedTag = tagName.charAt(0).toUpperCase() + tagName.slice(1);
    return `${pagePrefix}${capitalizedTag}${index + 1}`;
  }

  /**
   * Сортирует секции по позиции в документе
   */
  private sortByDocumentPosition(sections: HtmlSection[]): HtmlSection[] {
    return [...sections].sort((a, b) => {
      // Сначала по глубине
      if (a.depth !== b.depth) {
        return a.depth - b.depth;
      }
      // Потом по индексу
      return a.index - b.index;
    });
  }

  /**
   * Разбивает слишком большие секции на части (async)
   */
  private async splitLargeSections(
    sections: HtmlSection[],
    maxLines: number,
    JSDOM: typeof import('jsdom').JSDOM,
  ): Promise<HtmlSection[]> {
    // Приблизительная оценка: 80 символов на строку JSX
    const maxLength = maxLines * 80;

    const result: HtmlSection[] = [];

    for (const section of sections) {
      if (section.html.length <= maxLength) {
        // Секция помещается в лимит
        result.push(section);
        continue;
      }

      // Секция большая — пробуем разбить по div-контейнерам
      const subSections = await this.splitLargeSection(section, maxLength, JSDOM);
      result.push(...subSections);
    }

    return result;
  }

  /**
   * Разбивает одну большую секцию на части (async)
   */
  private async splitLargeSection(
    section: HtmlSection,
    maxLength: number,
    JSDOM: typeof import('jsdom').JSDOM,
  ): Promise<HtmlSection[]> {
    const result: HtmlSection[] = [];

    try {
      const dom = new JSDOM(section.html);
      const doc = dom.window.document;

      // Ищем div с классами-контейнерами
      const containerDivs = doc.querySelectorAll(
        'div[class*="container"], div[class*="wrapper"], div[class*="section"], div[class*="block"], div[class*="row"], div[class*="col"], div[class*="grid"]',
      );

      if (containerDivs.length > 1) {
        // Нашли контейнеры — разбиваем по ним
        containerDivs.forEach((div, idx) => {
          const html = div.outerHTML;

          if (html.length <= maxLength) {
            result.push({
              html,
              tagName: 'div',
              componentSuggestion: `${section.componentSuggestion}Part${idx + 1}`,
              cssClasses: this.extractClasses(div as unknown as Element),
              depth: section.depth + 1,
              index: idx,
            });
          } else {
            // Контейнер тоже большой — добавляем целиком
            result.push({
              ...section,
              componentSuggestion: `${section.componentSuggestion}Part${idx + 1}`,
            });
          }
        });
      }

      dom.window.close();
    } catch (error) {
      this.logger.error('Failed to parse section for splitting', error as Error);
    }

    // Если не удалось разбить — возвращаем оригинал
    if (result.length === 0) {
      result.push(section);
    }

    return result;
  }
}
