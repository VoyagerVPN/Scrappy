/**
 * HtmlToReactConverter — конвертер HTML в React компоненты
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Отвечает ТОЛЬКО за конвертацию HTML файлов в React компоненты.
 *
 * Функции:
 * - Конвертация HTML → JSX через HtmlToJsxConverter
 * - Санитизация HTML для защиты от XSS
 * - Валидация сгенерированного JSX
 * - DOM-based splitting через DomSectionSplitter
 */

import { readFile } from 'fs/promises';
import type { ILogger } from '@core/interfaces/ILogger';
import type { IHtmlToReactConverter } from '@shared/interfaces/IHtmlToReactConverter';
import type { ComponentDefinition } from '@generation/types';
import type { HtmlSection } from '@generation/interfaces';
import type { AssetUrlRegistry } from '@assets/AssetUrlRegistry';
import { HtmlToJsxConverter } from '@generation/transformers/HtmlToJsxConverter';
import { SvgToJsxTransformer } from '@generation/transformers/SvgToJsxTransformer';
import { HtmlSanitizer } from '@generation/security/HtmlSanitizer';
import { DomSectionSplitter } from '@generation/parsers/DomSectionSplitter';

/**
 * Максимальное количество строк в компоненте по умолчанию
 */
const DEFAULT_MAX_COMPONENT_LINES = 500;

/**
 * Конвертер HTML в React компоненты
 */
export class HtmlToReactConverter implements IHtmlToReactConverter {
  private readonly htmlConverter: HtmlToJsxConverter;
  private readonly svgTransformer: SvgToJsxTransformer;
  private readonly htmlSanitizer: HtmlSanitizer;
  private readonly sectionSplitter: DomSectionSplitter;

  constructor(
    logger: ILogger,
    private readonly assetUrlRegistry?: AssetUrlRegistry,
  ) {
    this.htmlConverter = new HtmlToJsxConverter(logger);
    this.svgTransformer = new SvgToJsxTransformer(logger);
    this.htmlSanitizer = new HtmlSanitizer(logger);
    this.sectionSplitter = new DomSectionSplitter(logger);

    // Инициализируем sanitizer асинхронно
    this.htmlSanitizer.initialize().catch(err => {
      logger?.error('Failed to initialize HtmlSanitizer', err instanceof Error ? err : new Error(String(err)));
    });
  }

  /**
   * Конвертирует HTML файл в набор React компонентов
   */
  async convert(
    htmlPath: string,
    projectPath: string,
    maxLines: number = DEFAULT_MAX_COMPONENT_LINES,
  ): Promise<ComponentDefinition[]> {
    try {
      const htmlContent = await readFile(htmlPath, 'utf-8');

      // Извлекаем только body контент (без head)
      const bodyMatch = htmlContent.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      let processedContent = bodyMatch?.[1] ?? htmlContent;

      // P0.1: Переписываем URL на локальные пути
      if (this.assetUrlRegistry) {
        processedContent = this.assetUrlRegistry.rewriteHtml(processedContent, htmlPath);
      }

      // Генерируем имя страницы из пути
      const relativePath = htmlPath.replace(projectPath, '').replace(/\\/g, '/');
      const pagePrefix = this.pathToPrefix(relativePath);

      const sections = await this.sectionSplitter.split(processedContent, {
        pagePrefix,
        maxLines,
      });

      // Конвертируем секции в компоненты
      const components: ComponentDefinition[] = [];

      for (const section of sections) {
        const component = this.convertSectionToComponent(section);
        if (component) {
          components.push(component);
        }
      }

      return components;
    } catch (error) {
      throw error instanceof Error ? error : new Error(String(error));
    }
  }

  /**
   * Проверяет, инициализирован ли санитизатор
   */
  isSanitizerInitialized(): boolean {
    return this.htmlSanitizer.isInitialized();
  }

  /**
   * Конвертирует секцию HTML в ComponentDefinition
   */
  private convertSectionToComponent(section: HtmlSection): ComponentDefinition | null {
    // P0: Санитизация HTML для защиты от XSS атак
    let sanitizedHtml = section.html;
    if (this.htmlSanitizer.isInitialized()) {
      const sanitizationResult = this.htmlSanitizer.sanitize(section.html);
      sanitizedHtml = sanitizationResult.html;
    }

    const transformResult = this.htmlConverter.transform(sanitizedHtml);
    const jsxWithSvg = this.svgTransformer.transform(transformResult.jsx);

    // Валидация JSX - проверяем что все теги закрыты
    if (!this.validateJsx(jsxWithSvg)) {
      return null;
    }

    // Дополнительная проверка: баланс <> и </>
    const fragmentOpens = (jsxWithSvg.match(/<>/g) || []).length;
    const fragmentCloses = (jsxWithSvg.match(/<\/>/g) || []).length;
    if (fragmentOpens !== fragmentCloses) {
      return null;
    }

    const jsx = this.wrapInComponent(section.componentSuggestion, jsxWithSvg);

    return {
      name: section.componentSuggestion,
      jsx,
      imports: [{ source: 'react', specifiers: ['React'], isDefault: true }],
      props: [],
      hooks: [],
      path: `src/components/${section.componentSuggestion}.tsx`,
    };
  }

  /**
   * Валидирует JSX на базовые ошибки
   */
  private validateJsx(jsx: string): boolean {
    // Проверка на оборванные className (самая частая проблема)
    const classNameMatches = jsx.match(/className="[^"]*"/g) || [];
    const classNameOpens = jsx.match(/className="/g) || [];
    if (classNameOpens.length !== classNameMatches.length) {
      return false;
    }

    // Проверка баланса основных тегов в JSX - СТРОГАЯ!
    const tagPairs = ['div', 'section', 'header', 'footer', 'main', 'nav', 'aside', 'article', 'span', 'p', 'a', 'ul', 'ol', 'li'];
    for (const tag of tagPairs) {
      const openRegex = new RegExp(`<${tag}(?:\\s[^>]*)?>`, 'gi');
      const closeRegex = new RegExp(`</${tag}>`, 'gi');
      const opens = (jsx.match(openRegex) || []).length;
      const closes = (jsx.match(closeRegex) || []).length;

      if (opens !== closes) {
        return false;
      }
    }

    return true;
  }

  /**
   * Преобразует путь файла в префикс для имени компонента
   */
  private pathToPrefix(relativePath: string): string {
    const parts = relativePath
      .split('/')
      .filter(p => p && p !== 'index.html' && !p.endsWith('.html'))
      .map(p => p.replace(/[^a-zA-Z0-9]/g, ''));

    const prefix = parts.length > 0 ? parts.map(this.capitalize).join('') : 'Main';
    return prefix;
  }

  /**
   * Делает первую букву заглавной
   */
  private capitalize(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  /**
   * Оборачивает JSX в функциональный компонент
   */
  private wrapInComponent(name: string, jsx: string): string {
    return `export function ${name}() {
  return (
    <>
${jsx.split('\n').map(line => '      ' + line).join('\n')}
    </>
  );
}`;
  }
}
