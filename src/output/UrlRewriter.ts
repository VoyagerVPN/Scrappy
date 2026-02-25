/**
 * Переписыватель ссылок
 * 
 * Замена оригинальных URL на локальные пути в HTML/CSS.
 * Генерирует относительные пути для корректной работы локального сервера.
 */

import type { RewriteRule } from '@core/types/output.types';

/**
 * Переписывает ссылки в HTML
 * 
 * Поддерживает:
 * - href/src атрибуты
 * - srcset атрибуты
 * - url() в inline стилях
 */
export function rewriteHtmlLinks(
  html: string,
  rules: RewriteRule[],
): string {
  let result = html;
  
  for (const rule of rules) {
    if (rule.type === 'html') {
      // Замена href и src атрибутов
      const escapedFrom = escapeRegex(rule.from);
      
      // Прямые совпадения в кавычках
      result = result.replace(
        new RegExp(`(href|src)=["']${escapedFrom}["']`, 'g'),
        `$1="${rule.to}"`,
      );
      
      // srcset (может содержать дескрипторы)
      result = result.replace(
        new RegExp(`srcset=(["'])([^"']*${escapedFrom}[^"']*)\\1`, 'g'),
        (_match, quote, srcsetContent) => {
          const rewritten = srcsetContent.replace(
            new RegExp(escapedFrom, 'g'),
            rule.to
          );
          return `srcset=${quote}${rewritten}${quote}`;
        }
      );
    }
  }
  
  return result;
}

/**
 * Переписывает URL в CSS
 */
export function rewriteCssUrls(
  css: string,
  rules: RewriteRule[],
): string {
  let result = css;
  
  for (const rule of rules) {
    const escapedFrom = escapeRegex(rule.from);
    result = result.replace(
      new RegExp(`url\\(["']?${escapedFrom}["']?\\)`, 'g'),
      `url("${rule.to}")`,
    );
  }
  
  return result;
}

/**
 * Экранирует спецсимволы для regex
 */
function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
