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

    // 2. Трансформируем атрибуты
    jsx = this.transformAttributes(jsx);

    // 3. Трансформируем event handlers
    jsx = this.transformEventHandlers(jsx, eventHandlers);

    // 4. Трансформируем inline styles
    jsx = this.transformInlineStyles(jsx);

    // 5. Закрываем void elements
    jsx = this.closeVoidElements(jsx);

    // 6. Трансформируем HTML комментарии
    jsx = this.transformComments(jsx);

    // 7. Добавляем React import если есть JSX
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
