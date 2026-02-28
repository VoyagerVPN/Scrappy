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
  /** Debug: найдено slot-machine контейнеров */
  slotMachineContainersFound?: number;
  /** Debug: очищено slot-machine */
  slotMachinesCleaned?: number;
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

        /**
         * Очищает GSAP SplitText slot-machine контейнеры
         * 
         * Паттерн slot-machine:
         * - Контейнер с transform: translateY(-X00%) или translate3d(...)
         * - Внутри N копий символа/слова (например <span>D</span><span>D</span>...)
         * - transform показывает нужный элемент через позиционирование
         * 
         * ВАЖНО: translate3d(0em, 0%, 0px) тоже slot-machine!
         * Он показывает первый элемент (индекс 0), остальные скрыты.
         * 
         * Решение:
         * 1. Проверить наличие дубликатов внутри (главный признак slot-machine)
         * 2. Определить какой элемент показывается (на основе translateY)
         * 3. Удалить все остальные дубликаты
         * 4. Удалить transform с контейнера
         */
        const cleanupSlotMachineContainers = (): { slotMachineContainersFound: number; slotMachinesCleaned: number } => {
          let containersFound = 0;
          let slotMachinesCleaned = 0;
          
          // Находим все элементы с transform (translateY или translate3d)
          document.querySelectorAll('[style*="translateY"], [style*="translate3d"], [style*="transform"]').forEach((container) => {
            const style = container.getAttribute('style') ?? '';
            
            // Проверяем паттерн transform (поддерживает translateY и translate3d)
            const transformMatch = style.match(/transform:[^;]*(translateY|translate3d)\(([^)]+)\)/);
            if (!transformMatch) return;
            
            containersFound++;
            const rawValue = transformMatch[2] ?? '';
            
            // Извлекаем Y-компонент:
            // - translateY(-400%) → просто значение
            // - translate3d(0em, -400%, 0px) → Y-компонент (второй аргумент)
            let yValue = rawValue;
            if (transformMatch[1] === 'translate3d') {
              const parts = rawValue.split(',').map(p => p.trim());
              yValue = parts[1] ?? rawValue; // Y-компонент
            }
            
            // Получаем детей контейнера
            const children = Array.from(container.children);
            if (children.length < 2) return;
            
            // Группируем детей по тексту
            const textGroups = new Map<string, Element[]>();
            children.forEach((child) => {
              const text = child.textContent?.trim() ?? '';
              if (!text || text.length > 10) return; // Только короткие строки
              if (!textGroups.has(text)) {
                textGroups.set(text, []);
              }
              textGroups.get(text)!.push(child);
            });
            
            // Проверяем наличие дубликатов - ГЛАВНЫЙ признак slot-machine
            // Если есть группа с >= 2 элементов с одинаковым текстом - это slot-machine
            let hasSlotMachine = false;
            textGroups.forEach((group) => {
              if (group.length < 2) return;
              hasSlotMachine = true;
              slotMachinesCleaned++;
              
              // Определяем какой элемент показывать на основе translateY
              // Если нет % или значение 0% - показываем первый элемент (индекс 0)
              let visibleIndex = 0;
              if (yValue.includes('%')) {
                const percent = parseFloat(yValue);
                // GSAP SplitText slot-machine: translateY(-X00%) показывает (X+1)-й элемент
                // translateY(0%) показывает 1-й (индекс 0)
                // translateY(-100%) показывает 2-й (индекс 1)
                // translateY(-400%) показывает 5-й (индекс 4)
                visibleIndex = Math.round(Math.abs(percent) / 100);
              }
              const indexToKeep = Math.max(0, Math.min(visibleIndex, group.length - 1));
              
              // Удаляем все элементы кроме нужного
              // Итерируем в обратном порядке чтобы не пропустить элементы при удалении
              for (let idx = group.length - 1; idx >= 0; idx--) {
                if (idx !== indexToKeep) {
                  group[idx]?.remove();
                  stats.hiddenDuplicatesRemoved++;
                }
              }
            });
            
            // Удаляем transform с контейнера
            if (hasSlotMachine) {
              const newStyle = style
                .replace(/transform:\s*[^;]+;?\s*/gi, '')
                .trim();
              if (newStyle) {
                container.setAttribute('style', newStyle);
              } else {
                container.removeAttribute('style');
              }
              stats.inlineStylesReset++;
            }
          });
          
          return { slotMachineContainersFound: containersFound, slotMachinesCleaned };
        };

        // Выполняем очистку в правильном порядке
        removeHiddenDuplicates();
        const slotMachineStats = cleanupSlotMachineContainers();
        resetHiddenContainers();
        resetInvisibleWords();

        return {
          ...stats,
          ...slotMachineStats,
        };
      });

      return result;
    } catch (error) {
      // При ошибке возвращаем нулевую статистику
      console.error('[DomCleanup] Error during cleanup:', error);
      return {
        hiddenDuplicatesRemoved: 0,
        inlineStylesReset: 0,
        slotMachineContainersFound: 0,
        slotMachinesCleaned: 0,
      };
    }
  }
}
