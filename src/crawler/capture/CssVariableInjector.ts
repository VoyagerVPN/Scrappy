/**
 * CSS Variable Injector
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Инъектирует CSS переменные в HTML и DOM элементы.
 * 
 * Методы инъекции:
 * - HTML string injection (injectStates)
 * - Browser DOM injection (injectViaBrowser)
 * - Universal computed styles injection (injectAllComputedStyles)
 * 
 * Вынесено из AnimationStateCapture.ts для уменьшения God Score.
 */

import type { Page } from 'playwright';
import type { ILogger } from '@core/interfaces/ILogger';
import type { AnimationElementState } from './AnimationStateCapture';

/**
 * CSS Variable Injector - инъектирует CSS переменные в HTML/DOM
 */
export class CssVariableInjector {
  constructor(
    private readonly logger: ILogger,
  ) {}

  /**
   * Инъектирует CSS переменные в HTML строку
   * 
   * Используется для post-processing захваченного HTML.
   * Находит элементы по selector pattern и добавляет style атрибут.
   */
  injectStates(html: string, states: AnimationElementState[]): string {
    if (!states || states.length === 0) return html;

    let result = html;
    let injectedCount = 0;

    for (const state of states) {
      if (!state.cssVariables || Object.keys(state.cssVariables).length === 0) continue;
      
      const patterns = this.extractSelectorPatterns(state.selector);
      
      for (const pattern of patterns) {
        const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp('<[^>]*' + escaped + '[^>]*>', 'i');
        const match = regex.exec(result);
        
        if (match) {
          const fullMatch = match[0];
          const styleMatch = fullMatch.match(/style="([^"]*)"/);
          
          const varNames = Object.keys(state.cssVariables);
          const newStyles: string[] = [];
          for (let i = 0; i < varNames.length; i++) {
            const varName = varNames[i];
            if (!varName) continue;
            const varValue = state.cssVariables[varName];
            if (varValue) {
              newStyles.push(varName + ': ' + varValue);
            }
          }
          
          if (newStyles.length > 0) {
            const newStyleStr = newStyles.join('; ');
            
            if (styleMatch) {
              const updated = fullMatch.replace(/style="[^"]*"/, 'style="' + newStyleStr + '"');
              result = result.replace(fullMatch, updated);
            } else {
              const updated = fullMatch.replace(/(<[^\s>]+)/, '$1 style="' + newStyleStr + '"');
              result = result.replace(fullMatch, updated);
            }
            injectedCount++;
            break;
          }
        }
      }
    }

    if (injectedCount > 0) {
      this.logger.info('CSS variables injected into HTML', { count: injectedCount });
    }

    return result;
  }

  /**
   * Инъектирует CSS переменные через браузер (DOM manipulation)
   * 
   * Используется для live-страниц перед захватом HTML.
   */
  async injectViaBrowser(page: Page, states: AnimationElementState[]): Promise<void> {
    if (!states || states.length === 0) return;

    // SAFETY: Playwright page.evaluate со строковым шаблоном возвращает unknown
    const injectedCount = await page.evaluate(`
      (states) => {
        var count = 0;
        for (var i = 0; i < states.length; i++) {
          var state = states[i];
          try {
            var element = document.querySelector(state.selector);
            if (!element) continue;
            
            var varNames = Object.keys(state.cssVariables);
            if (varNames.length === 0) continue;
            
            var newStyles = [];
            for (var j = 0; j < varNames.length; j++) {
              newStyles.push(varNames[j] + ': ' + state.cssVariables[varNames[j]]);
            }
            
            var existingStyle = element.getAttribute('style') || '';
            
            var existingParts = existingStyle.split(';').filter(function(p) {
              var trimmed = p.trim();
              if (trimmed.startsWith('--')) {
                var varName = trimmed.split(':')[0].trim();
                return !state.cssVariables[varName];
              }
              return trimmed.length > 0;
            });
            
            var finalStyle = newStyles.join('; ');
            if (existingParts.length > 0) {
              finalStyle = finalStyle + '; ' + existingParts.join(';');
            }
            
            element.setAttribute('style', finalStyle);
            element.setAttribute('data-computed-captured', 'true');
            count++;
          } catch (e) {}
        }
        return count;
      }
    `, states) as unknown as number;

    if (injectedCount > 0) {
      this.logger.info('CSS variables injected via browser', { count: injectedCount });
    }
  }

  /**
   * Универсальная инъекция computed styles для ВСЕХ элементов
   * 
   * Алгоритм:
   * 1. Собирает все CSS переменные на странице
   * 2. Инъектирует актуальные значения в style атрибут каждого элемента
   * 
   * ВАЖНО: Перед вызовом следует вызвать freezeGsapScrollTriggers()!
   */
  async injectAllComputedStyles(page: Page): Promise<number> {
    // Небольшая задержка чтобы CSS переменные обновились
    await page.waitForTimeout(50);
    
    // SAFETY: Playwright page.evaluate выполняется в браузере, тип result = number
    const result = await page.evaluate(() => {
      let count = 0;
      
      // Шаг 1: Собираем все CSS переменные на странице
      const allVariables = new Set<string>();
      const allElements = document.querySelectorAll('*');
      
      for (let i = 0; i < allElements.length; i++) {
        // SAFETY: NodeList[i] всегда Element в браузере
        const el = allElements[i]!;
        const computed = window.getComputedStyle(el);
        const cssText = computed.cssText;
        
        if (cssText && cssText.indexOf('--') !== -1) {
          const varPattern = /--[\w-]+/g;
          let match;
          while ((match = varPattern.exec(cssText)) !== null) {
            allVariables.add(match[0]);
          }
        }
      }
      
      const varList = Array.from(allVariables);
      
      // Шаг 2: Инъектируем актуальные значения
      for (let i = 0; i < allElements.length; i++) {
        // SAFETY: NodeList[i] всегда Element в браузере
        const el = allElements[i]!;
        const computed = window.getComputedStyle(el);
        const newStyles: string[] = [];
        
        for (let j = 0; j < varList.length; j++) {
          // SAFETY: Array.from() гарантирует наличие элемента
          const varName = varList[j]!;
          const value = computed.getPropertyValue(varName).trim();
          if (value) {
            newStyles.push(varName + ': ' + value);
          }
        }
        
        if (newStyles.length > 0) {
          const existingStyle = el.getAttribute('style') || '';
          
          const existingParts = existingStyle.split(';').filter((p) => {
            const trimmed = p.trim();
            if (trimmed.startsWith('--')) {
              const varName = trimmed.split(':')[0]!.trim();
              return !newStyles.some(s => s.startsWith(varName + ':'));
            }
            return trimmed.length > 0;
          });
          
          const finalStyle = newStyles.join('; ') + 
            (existingParts.length > 0 ? '; ' + existingParts.join(';') : '');
          
          el.setAttribute('style', finalStyle);
          el.setAttribute('data-computed-captured', 'true');
          count++;
        }
      }
      
      return count;
    }) as unknown as number;

    if (result > 0) {
      this.logger.info('All computed CSS variables injected', { elementsCount: result });
    }

    return result;
  }

  /**
   * Извлекает паттерны для поиска элемента в HTML
   */
  private extractSelectorPatterns(selector: string): string[] {
    const patterns: string[] = [];
    
    const idMatch = selector.match(/#([\w-]+)/);
    if (idMatch) patterns.push('id="' + idMatch[1] + '"');
    
    const classMatches = selector.match(/\.([\w-]+)/g);
    if (classMatches && classMatches.length > 0) {
      const classes = classMatches.map(c => c.substring(1)).join(' ');
      patterns.push('class="' + classes);
      patterns.push('class="');
    }
    
    if (patterns.length === 0 && classMatches && classMatches.length > 0) {
      patterns.push('class="' + classMatches[0].substring(1));
    }
    
    return patterns;
  }
}
