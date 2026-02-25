/**
 * Извлечение CSS-in-JS стилей
 * 
 * Извлекает стили, инъектированные через styled-components, Emotion и др.
 * Использует CSSOM (document.styleSheets) для доступа к рендеренным стилям.
 * Согласно RAILS.MD раздел 5.9 и эталонной реализации SingleFile.
 */

import type { Page } from 'playwright';

/**
 * Результат извлечения CSS-in-JS
 */
export interface CssInJsExtractionResult {
  /** Извлечённый CSS */
  css: string;
  /** Количество обработанных stylesheet'ов */
  stylesheetsProcessed: number;
  /** Количество пропущенных из-за cross-origin */
  crossOriginSkipped: number;
}

/**
 * Извлекает инъектированные CSS стили из страницы
 * 
 * Алгоритм:
 * 1. Итерирует document.styleSheets
 * 2. Пропускает external stylesheets (с href)
 * 3. Читает cssRules из inline styles (CSS-in-JS)
 * 4. Обрабатывает SecurityError для cross-origin
 * 
 * @param page - Playwright Page объект
 * @returns строка с агрегированным CSS
 */
export async function extractInjectedStyles(page: Page): Promise<CssInJsExtractionResult> {
  return await page.evaluate(() => {
    const styles: string[] = [];
    let stylesheetsProcessed = 0;
    let crossOriginSkipped = 0;

    // Итерируем по всем stylesheets
    for (const sheet of document.styleSheets) {
      try {
        // Пропускаем внешние стили (с href) - они будут скачаны отдельно
        if (sheet.href) {
          continue;
        }

        // Пропускаем cross-origin stylesheets (вызовут SecurityError)
        // Проверяем через ownerNode
        const ownerNode = sheet.ownerNode;
        if (ownerNode instanceof Element) {
          // Проверяем, что это наш документ
          if (!ownerNode.isConnected) {
            continue;
          }
        }

        // Извлекаем CSS правила
        let cssText = '';
        const rules = sheet.cssRules;
        
        if (rules) {
          for (const rule of rules) {
            cssText += rule.cssText + '\n';
          }
        }

        if (cssText.trim()) {
          styles.push(cssText);
          stylesheetsProcessed++;
        }
      } catch (error) {
        // SecurityError - cross-origin stylesheet
        if (error instanceof Error && error.name === 'SecurityError') {
          crossOriginSkipped++;
          continue;
        }
        // Другие ошибки - логируем и продолжаем
        console.warn('Error processing stylesheet:', error);
      }
    }

    return {
      css: styles.join('\n'),
      stylesheetsProcessed,
      crossOriginSkipped,
    };
  });
}

/**
 * Вставляет извлечённый CSS в HTML как <style> тег
 * 
 * @param html - исходный HTML
 * @param css - извлечённый CSS
 * @returns HTML с добавленным <style> тегом
 */
export function injectCssIntoHtml(html: string, css: string): string {
  if (!css.trim()) {
    return html;
  }

  const styleTag = `<style data-css-in-js>\n${css}\n</style>`;

  // Вставляем перед закрывающим </head>
  const headCloseIndex = html.toLowerCase().indexOf('</head>');
  
  if (headCloseIndex !== -1) {
    return html.slice(0, headCloseIndex) + styleTag + '\n' + html.slice(headCloseIndex);
  }

  // Если нет </head>, вставляем в начало
  const bodyOpenIndex = html.toLowerCase().indexOf('<body');
  if (bodyOpenIndex !== -1) {
    return html.slice(0, bodyOpenIndex) + styleTag + '\n' + html.slice(bodyOpenIndex);
  }

  // Fallback - добавляем в конец
  return html + '\n' + styleTag;
}

/**
 * Полный пайплайн: извлечение + инъекция
 * 
 * @param page - Playwright Page объект
 * @param html - исходный HTML
 * @returns HTML с инъектированными CSS-in-JS стилями
 */
export async function extractAndInjectStyles(
  page: Page,
  html: string,
): Promise<{ html: string; extractionResult: CssInJsExtractionResult }> {
  const extractionResult = await extractInjectedStyles(page);
  
  const modifiedHtml = injectCssIntoHtml(html, extractionResult.css);
  
  return {
    html: modifiedHtml,
    extractionResult,
  };
}
