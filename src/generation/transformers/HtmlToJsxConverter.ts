/**
 * Конвертер HTML в JSX
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Отвечает только за конвертацию HTML атрибутов в JSX
 *
 * Трансформации:
 * - class → className
 * - for → htmlFor
 * - inline styles → style object
 * - HTML comments → JSX comments
 * - void elements → self-closing
 * - uncontrolled components (value → defaultValue)
 * - boolean attributes (disabled, readonly)
 * - textarea value handling
 *
 * Инспирировано html-react-parser (https://github.com/remarkablemark/html-react-parser)
 */

import type { ILogger } from '@core/interfaces';
import type { IHtmlTransformer, TransformResult } from '../interfaces';

/**
 * Конвертер HTML в JSX
 */
export class HtmlToJsxConverter implements IHtmlTransformer {
  /**
   * Маппинг HTML атрибутов в JSX
   */
  private static readonly ATTRIBUTE_MAP: Record<string, string> = {
    'class': 'className',
    'for': 'htmlFor',
    'tabindex': 'tabIndex',
    'readonly': 'readOnly',
    'maxlength': 'maxLength',
    'minlength': 'minLength',
    'cellpadding': 'cellPadding',
    'cellspacing': 'cellSpacing',
    'colspan': 'colSpan',
    'rowspan': 'rowSpan',
    'enctype': 'encType',
    'usemap': 'useMap',
    'frameborder': 'frameBorder',
    'contenteditable': 'contentEditable',
    'crossorigin': 'crossOrigin',
    'datetime': 'dateTime',
    'formaction': 'formAction',
    'formenctype': 'formEncType',
    'formmethod': 'formMethod',
    'formnovalidate': 'formNoValidate',
    'formtarget': 'formTarget',
    'inputmode': 'inputMode',
    'srcdoc': 'srcDoc',
    'srcset': 'srcSet',
  };

  /**
   * Атрибуты uncontrolled компонентов
   * В React: value → defaultValue, checked → defaultChecked
   *
   * Источник: https://react.dev/reference/react-dom/components/input
   */
  private static readonly UNCONTROLLED_ATTR_MAP: Record<string, string> = {
    'value': 'defaultValue',
    'checked': 'defaultChecked',
  };

  /**
   * Теги uncontrolled компонентов
   */
  private static readonly UNCONTROLLED_TAGS = new Set([
    'input', 'select', 'textarea',
  ]);

  /**
   * Boolean атрибуты
   * В HTML: disabled="disabled" → В React: disabled
   *
   * Источник: https://react.dev/reference/react-dom/components/common
   */
  private static readonly BOOLEAN_ATTRIBUTES = new Set([
    'disabled', 'readonly', 'required', 'checked', 'selected',
    'multiple', 'autofocus', 'autoplay', 'controls', 'loop',
    'muted', 'default', 'open', 'reversed', 'hidden', 'async',
    'defer', 'nomodule', 'allowfullscreen', 'allowpaymentrequest',
  ]);

  /**
   * Input типы с только value (без defaultValue)
   */
  private static readonly VALUE_ONLY_INPUTS = new Set([
    'reset', 'submit',
  ]);

  /**
   * Void elements (самозакрывающиеся теги)
   */
  private static readonly VOID_ELEMENTS = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
    'link', 'meta', 'param', 'source', 'track', 'wbr',
  ]);

  /**
   * Маппинг HTML событий в React события
   */
  private static readonly EVENT_MAP: Record<string, string> = {
    'onclick': 'onClick',
    'onchange': 'onChange',
    'onsubmit': 'onSubmit',
    'oninput': 'onInput',
    'onfocus': 'onFocus',
    'onblur': 'onBlur',
    'onkeydown': 'onKeyDown',
    'onkeyup': 'onKeyUp',
    'onkeypress': 'onKeyPress',
    'onmousedown': 'onMouseDown',
    'onmouseup': 'onMouseUp',
    'onmouseover': 'onMouseOver',
    'onmouseout': 'onMouseOut',
    'onmouseenter': 'onMouseEnter',
    'onmouseleave': 'onMouseLeave',
    'ondblclick': 'onDoubleClick',
    'ondrag': 'onDrag',
    'ondragend': 'onDragEnd',
    'ondragenter': 'onDragEnter',
    'ondragleave': 'onDragLeave',
    'ondragover': 'onDragOver',
    'ondragstart': 'onDragStart',
    'ondrop': 'onDrop',
    'onscroll': 'onScroll',
    'onwheel': 'onWheel',
    'oncopy': 'onCopy',
    'oncut': 'onCut',
    'onpaste': 'onPaste',
    'oncontextmenu': 'onContextMenu',
  };

  constructor(_logger: ILogger) {
    // Logger reserved for future use (debugging, metrics)
  }

  /**
   * Трансформирует HTML в JSX
   */
  transform(html: string): TransformResult {
    const imports = new Set<string>();
    const eventHandlers = new Map<string, string>();

    let jsx = html;

    // 1. Трансформируем <style> теги (ДО других трансформаций!)
    jsx = this.transformStyleTags(jsx);

    // 2. Трансформируем textarea (особый случай: children → defaultValue)
    jsx = this.transformTextarea(jsx);

    // 3. Трансформируем атрибуты (включая uncontrolled и boolean)
    jsx = this.transformAttributes(jsx);

    // 4. Трансформируем boolean атрибуты
    jsx = this.transformBooleanAttributes(jsx);

    // 5. Трансформируем event handlers
    jsx = this.transformEventHandlers(jsx, eventHandlers);

    // 6. Трансформируем inline styles
    jsx = this.transformInlineStyles(jsx);

    // 7. Закрываем void elements
    jsx = this.closeVoidElements(jsx);

    // 8. Трансформируем HTML комментарии
    jsx = this.transformComments(jsx);

    // 9. Добавляем React import если есть JSX
    if (this.isJsx(jsx)) {
      imports.add("import React from 'react';");
    }

    return { jsx, imports, eventHandlers };
  }

  /**
   * Проверяет, нужна ли трансформация
   */
  needsTransformation(html: string): boolean {
    return /\bclass\s*=|<\w+[^>]*\s+onclick/i.test(html);
  }

  /**
   * Трансформирует HTML атрибуты в JSX
   */
  private transformAttributes(html: string): string {
    let result = html;

    // Трансформируем маппированные атрибуты
    for (const [htmlAttr, jsxAttr] of Object.entries(HtmlToJsxConverter.ATTRIBUTE_MAP)) {
      const regex = new RegExp(`\\b${htmlAttr}\\s*=`, 'gi');
      result = result.replace(regex, `${jsxAttr}=`);
    }

    // Трансформируем uncontrolled атрибуты для input/select/textarea
    result = this.transformUncontrolledAttributes(result);

    return result;
  }

  /**
   * Трансформирует uncontrolled атрибуты (value → defaultValue)
   *
   * Важно: Для input с type="submit" или type="reset" — value остаётся value!
   * Источник: https://react.dev/learn/sharing-state-between-components#controlled-and-uncontrolled-components
   */
  private transformUncontrolledAttributes(html: string): string {
    let result = html;

    for (const [htmlAttr, jsxAttr] of Object.entries(HtmlToJsxConverter.UNCONTROLLED_ATTR_MAP)) {
      // Ищем теги input, select, textarea с этим атрибутом
      const regex = new RegExp(
        `<(${[...HtmlToJsxConverter.UNCONTROLLED_TAGS].join('|')})([^>]*?)\\s${htmlAttr}\\s*=\\s*["']([^"']*)["']`,
        'gi',
      );

      result = result.replace(regex, (match, tag: string, before: string, value: string) => {
        // Для input проверяем type
        if (tag.toLowerCase() === 'input') {
          const typeMatch = before.match(/type\s*=\s*["']([^"']*)["']/i);
          const inputType = typeMatch?.[1]?.toLowerCase();

          // Для submit/reset кнопок — value остаётся value
          if (inputType && HtmlToJsxConverter.VALUE_ONLY_INPUTS.has(inputType)) {
            return match;
          }
        }

        // Заменяем value → defaultValue, checked → defaultChecked
        return `<${tag}${before} ${jsxAttr}="${value}"`;
      });
    }

    return result;
  }

  /**
   * Трансформирует textarea: children → defaultValue
   *
   * В React антипаттерн: <textarea>text</textarea>
   * Правильно: <textarea defaultValue="text" />
   *
   * Источник: https://react.dev/reference/react-dom/components/textarea
   */
  private transformTextarea(html: string): string {
    return html.replace(
      /<textarea([^>]*)>([\s\S]*?)<\/textarea>/gi,
      (_, attrs: string, content: string) => {
        const trimmedContent = content.trim();

        // Если контент пустой — оставляем как есть
        if (!trimmedContent) {
          return `<textarea${attrs}></textarea>`;
        }

        // Экранируем кавычки
        const escapedContent = trimmedContent.replace(/"/g, '&quot;');

        return `<textarea${attrs} defaultValue="${escapedContent}"></textarea>`;
      },
    );
  }

  /**
   * Трансформирует boolean атрибуты
   *
   * HTML: <input disabled="disabled">
   * React: <input disabled />
   *
   * Источник: https://react.dev/reference/react-dom/components/common
   */
  private transformBooleanAttributes(html: string): string {
    let result = html;

    for (const attr of HtmlToJsxConverter.BOOLEAN_ATTRIBUTES) {
      // disabled="disabled" или disabled="true" → disabled
      const quotedRegex = new RegExp(`\\s${attr}\\s*=\\s*["'](?:${attr}|true|)["']`, 'gi');
      result = result.replace(quotedRegex, ` ${attr}`);

      // disabled="" → disabled (пустая строка тоже true)
      const emptyRegex = new RegExp(`\\s${attr}\\s*=\\s*["']["']`, 'gi');
      result = result.replace(emptyRegex, ` ${attr}`);
    }

    return result;
  }

  /**
   * Трансформирует inline event handlers
   * 
   * ВАЖНО: Заменяет на пустые arrow functions вместо ссылок на несуществующие переменные.
   * Это предотвращает ReferenceError при рендере.
   * 
   * TODO: В будущем интегрировать с EventHandlerExtractor для генерации реальных handlers.
   */
  private transformEventHandlers(html: string, handlers: Map<string, string>): string {
    let result = html;

    for (const [htmlEvent, jsxEvent] of Object.entries(HtmlToJsxConverter.EVENT_MAP)) {
      const regex = new RegExp(`${htmlEvent}\\s*=\\s*["']([^"']*)["']`, 'gi');
      result = result.replace(regex, (_, handler: string) => {
        const handlerId = `handler_${handlers.size}`;
        handlers.set(handlerId, handler);
        // Возвращаем пустую функцию вместо ссылки на несуществующую переменную
        // Это предотвращает ReferenceError при рендере компонента
        return `${jsxEvent}={() => { /* ${handler} */ }}`;
      });
    }

    return result;
  }

  /**
   * Трансформирует inline styles в JSX style object
   * style="color: red; font-size: 14px" → style={{ color: 'red', fontSize: '14px' }}
   */
  private transformInlineStyles(html: string): string {
    return html.replace(
      /style\s*=\s*["']([^"']*)["']/gi,
      (_, styleString: string) => {
        const styleObj = this.parseStyleString(styleString);
        return `style={${JSON.stringify(styleObj)}}`;
      }
    );
  }

  /**
   * Парсит CSS строку в объект
   */
  private parseStyleString(style: string): Record<string, string> {
    const result: Record<string, string> = {};

    style.split(';').forEach(declaration => {
      const colonIndex = declaration.indexOf(':');
      if (colonIndex === -1) return;

      const prop = declaration.substring(0, colonIndex).trim();
      const value = declaration.substring(colonIndex + 1).trim();

      if (prop && value) {
        // kebab-case → camelCase
        const camelProp = prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
        result[camelProp] = value;
      }
    });

    return result;
  }

  /**
   * Закрывает void elements
   * <img ...> → <img ... />
   */
  private closeVoidElements(html: string): string {
    let result = html;

    for (const tag of HtmlToJsxConverter.VOID_ELEMENTS) {
      // Ищем теги без самозакрытия
      const regex = new RegExp(`<(${tag})([^>]*)(?<!\\/)>`, 'gi');
      result = result.replace(regex, '<$1$2 />');
    }

    return result;
  }

  /**
   * Трансформирует HTML комментарии в JSX комментарии
   * <!-- comment --> → {/* comment *\/}
   */
  private transformComments(html: string): string {
    return html.replace(/<!--([\s\S]*?)-->/g, '{/*$1*/}');
  }

  /**
   * Трансформирует <style> теги для JSX совместимости
   * 
   * Проблема: CSS в <style> тегах может содержать url() с одинарными кавычками,
   * которые ломают JSX парсер.
   * 
   * Решение: Оборачиваем содержимое <style> в {` ... `}
   */
  private transformStyleTags(html: string): string {
    return html.replace(
      /<style([^>]*)>([\s\S]*?)<\/style>/gi,
      (_, attrs: string, content: string) => {
        // Экранируем обратные кавычки и ${} в CSS
        const escapedContent = content
          .replace(/`/g, '\\`')
          .replace(/\$\{/g, '\\${');
        
        return `<style${attrs}>{\`${escapedContent}\`}</style>`;
      }
    );
  }

  /**
   * Проверяет, содержит ли строку JSX
   */
  private isJsx(content: string): boolean {
    return /<[A-Z]\w*|className=|onClick=/.test(content);
  }
}
