/**
 * DOM Cleanup - универсальная очистка DOM от артефактов анимаций
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Выполняется в контексте браузера через page.evaluate()
 * 
 * Решает проблему slot-machine эффекта БЕЗ поломки нужных анимаций:
 * - GSAP SplitText создаёт N копий каждого символа
 * - Некоторые копии скрыты (opacity:0, visibility:hidden, transform вне viewport)
 * - Решение: удалить ТОЛЬКО невидимые дубликаты
 * 
 * Подход аналогичен SingleFile's removeHiddenElements
 */

import type { Page } from 'playwright';

/**
 * Результат очистки DOM
 */
export interface DomCleanupResult {
  /** Количество удалённых скрытых дублирующих элементов */
  hiddenDuplicatesRemoved: number;
  /** Количество сброшенных inline стилей */
  inlineStylesReset: number;
}

/**
 * DOM Cleanup - выполняет универсальную очистку DOM
 * 
 * Важно: Удаляет ТОЛЬКО невидимые дубликаты, не трогает видимые
 */
export class DomCleanup {
  /**
   * Выполняет очистку DOM на странице
   */
  static async execute(page: Page): Promise<DomCleanupResult> {
    try {
      const result = await page.evaluate(() => {
        const stats = {
          hiddenDuplicatesRemoved: 0,
          inlineStylesReset: 0,
        };

        /**
         * Проверяет, скрыт ли элемент через inline стили
         */
        const isElementHidden = (el: Element): boolean => {
          const style = el.getAttribute('style') ?? '';
          
          // opacity: 0
          if (/opacity:\s*0/.test(style)) return true;
          
          // visibility: hidden
          if (/visibility:\s*hidden/.test(style)) return true;
          
          // transform с большим translateY (за пределами viewport)
          // GSAP slot-machine использует translateY(100%) для скрытых символов
          const transformMatch = style.match(/transform:[^;]*translateY\(([^)]+)\)/);
          if (transformMatch) {
            const value = transformMatch[1];
            // Если translateY > 50% или < -50% - элемент скрыт
            if (value?.includes('%')) {
              const percent = parseFloat(value);
              if (Math.abs(percent) > 50) return true;
            }
          }
          
          return false;
        };

        /**
         * Находит видимого sibling'а с таким же текстом
         */
        const findVisibleSibling = (el: Element, allSiblings: Element[]): Element | null => {
          const text = el.textContent?.trim() ?? '';
          if (!text || text.length > 50) return null;
          
          for (const sibling of allSiblings) {
            if (sibling === el) continue;
            if (sibling.textContent?.trim() === text && !isElementHidden(sibling)) {
              return sibling;
            }
          }
          return null;
        };

        /**
         * Удаляет скрытые дубликаты (оставляем видимые!)
         */
        const removeHiddenDuplicates = () => {
          document.querySelectorAll('*').forEach((parent) => {
            const children = Array.from(parent.children);
            if (children.length < 2) return;

            // Группируем детей по тексту
            const groups = new Map<string, Element[]>();
            children.forEach((child) => {
              const text = child.textContent?.trim() ?? '';
              if (!text || text.length > 50) return;
              
              const key = child.tagName + '::' + text.slice(0, 20);
              if (!groups.has(key)) {
                groups.set(key, []);
              }
              groups.get(key)!.push(child);
            });

            // Для каждой группы - удаляем только скрытые дубликаты
            groups.forEach((group) => {
              if (group.length < 2) return;

              group.forEach((el) => {
                // Удаляем только если элемент скрыт И есть видимый дубликат
                if (isElementHidden(el) && findVisibleSibling(el, group)) {
                  el.remove();
                  stats.hiddenDuplicatesRemoved++;
                }
              });
            });
          });
        };

        /**
         * Сбрасывает visibility: hidden на видимых контейнерах
         * (например #home-goal-context-inner)
         */
        const resetHiddenContainers = () => {
          // Находим элементы с visibility: hidden, которые должны быть видны
          // (контейнеры контента, секции и т.д.)
          const contentSelectors = [
            '[id*="context"][style*="visibility"]',
            '[id*="content"][style*="visibility"]',
            '[id*="section"][style*="visibility"]',
            '.section[style*="visibility"]',
          ];

          contentSelectors.forEach((selector) => {
            document.querySelectorAll(selector).forEach((el) => {
              const style = el.getAttribute('style') ?? '';
              if (style.includes('visibility: hidden')) {
                el.removeAttribute('style');
                stats.inlineStylesReset++;
              }
            });
          });
        };

        /**
         * Сбрасывает opacity: 0 на словах/символах которые должны быть видны
         * (после завершения анимации появления)
         */
        const resetInvisibleWords = () => {
          // .word с opacity: 0 - это слова скрытые для анимации появления
          // После завершения анимации они должны быть видны
          document.querySelectorAll('.word[style*="opacity"]').forEach((el) => {
            const style = el.getAttribute('style') ?? '';
            if (/opacity:\s*0/.test(style)) {
              // Удаляем только opacity из style, остальное сохраняем
              const newStyle = style
                .replace(/opacity:\s*[^;]+;?\s*/gi, '')
                .trim();
              if (newStyle) {
                el.setAttribute('style', newStyle);
              } else {
                el.removeAttribute('style');
              }
              stats.inlineStylesReset++;
            }
          });
        };

        // Выполняем очистку в правильном порядке
        removeHiddenDuplicates();
        resetHiddenContainers();
        resetInvisibleWords();

        return stats;
      });

      return result;
    } catch {
      return {
        hiddenDuplicatesRemoved: 0,
        inlineStylesReset: 0,
      };
    }
  }
}
