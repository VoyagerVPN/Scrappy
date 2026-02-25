/**
 * Animation State Capture
 * 
 * Универсальный захват CSS переменных из computed styles.
 * 
 * Поддержка:
 * - GSAP ScrollTrigger (автоматическое завершение scrub анимаций)
 * - Любые CSS переменные (без хардкода селекторов)
 * - Graceful degradation если библиотеки недоступны
 */

import type { Page } from 'playwright';
import type { ILogger } from '@core/interfaces/ILogger';

export interface AnimationElementState {
  selector: string;
  cssVariables: Record<string, string>;
}

export interface CaptureConfig {
  captureDelay: number;
  minVarCount: number;
}

const DEFAULT_CONFIG: CaptureConfig = {
  captureDelay: 100,
  minVarCount: 1,
};

export class AnimationStateCapture {
  private readonly config: CaptureConfig;

  constructor(
    private readonly logger: ILogger,
    config: Partial<CaptureConfig> = {}
  ) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Замораживает все GSAP ScrollTrigger анимации
   * 
   * Универсальный подход:
   * 1. Проверяет наличие GSAP и ScrollTrigger
   * 2. Получает все ScrollTrigger instances
   * 3. Завершает все scrub анимации (progress = 1)
   * 4. CSS переменные фиксируются в финальном состоянии
   */
  async freezeGsapScrollTriggers(page: Page): Promise<number> {
    const result = await page.evaluate(() => {
      // Проверяем наличие GSAP
      const gsap = (window as any).gsap;
      if (!gsap) {
        return { frozen: 0, reason: 'GSAP not found' };
      }
      
      // Проверяем наличие ScrollTrigger
      const ScrollTrigger = gsap.plugins?.scrollTrigger;
      if (!ScrollTrigger) {
        return { frozen: 0, reason: 'ScrollTrigger not found' };
      }
      
      // Получаем все ScrollTrigger instances
      const triggers = ScrollTrigger.getAll();
      if (!triggers || triggers.length === 0) {
        return { frozen: 0, reason: 'No ScrollTrigger instances' };
      }
      
      let frozenCount = 0;
      
      // Для каждого ScrollTrigger завершаем scrub анимацию
      for (let i = 0; i < triggers.length; i++) {
        const st = triggers[i];
        try {
          // Получаем scrub tween
          const tween = st.getTween ? st.getTween() : null;
          if (tween) {
            // Завершаем анимацию - CSS переменные зафиксируются!
            tween.progress(1);
            frozenCount++;
          }
        } catch (e) {
          // Игнорируем ошибки для отдельных триггеров
        }
      }
      
      return { frozen: frozenCount, total: triggers.length };
    });

    if (result.frozen > 0) {
      this.logger.info('GSAP ScrollTrigger animations frozen', {
        frozen: result.frozen,
        total: result.total,
      });
    } else if (result.reason) {
      this.logger.debug('GSAP ScrollTrigger freeze skipped', {
        reason: result.reason,
      });
    }

    return result.frozen || 0;
  }

  /**
   * Захватывает CSS переменные из computed styles для ВСЕХ элементов
   */
  async capture(page: Page): Promise<AnimationElementState[]> {
    try {
      if (this.config.captureDelay > 0) {
        await page.waitForTimeout(this.config.captureDelay);
      }

      const states = await page.evaluate(`
        (config) => {
          function getUniqueSelector(el) {
            if (el.id) return '#' + el.id;
            var path = [];
            var current = el;
            while (current && current.tagName !== 'HTML') {
              var selector = current.tagName.toLowerCase();
              if (current.className && typeof current.className === 'string') {
                var classes = current.className.split(' ').filter(function(c) { 
                  return c && c.length < 30 && !c.startsWith('w-'); 
                }).slice(0, 2);
                if (classes.length > 0) selector += '.' + classes.join('.');
              }
              var parent = current.parentElement;
              if (parent) {
                var siblings = Array.from(parent.children).filter(function(s) { 
                  return s.tagName === current.tagName; 
                });
                if (siblings.length > 1) {
                  var index = siblings.indexOf(current) + 1;
                  selector += ':nth-of-type(' + index + ')';
                }
              }
              path.unshift(selector);
              current = parent;
              if (path.length > 5) break;
            }
            return path.join(' > ');
          }

          var results = [];
          var allVariables = new Set();
          var allElements = document.querySelectorAll('*');
          
          // Собираем все CSS переменные
          for (var i = 0; i < allElements.length; i++) {
            var el = allElements[i];
            var computed = window.getComputedStyle(el);
            var cssText = computed.cssText;
            
            if (cssText && cssText.indexOf('--') !== -1) {
              var varPattern = /--[\\w-]+/g;
              var match;
              while ((match = varPattern.exec(cssText)) !== null) {
                allVariables.add(match[0]);
              }
            }
          }
          
          var varList = Array.from(allVariables);
          
          // Захватываем актуальные значения
          for (var i = 0; i < allElements.length; i++) {
            var el = allElements[i];
            var computed = window.getComputedStyle(el);
            var cssVariables = {};
            
            for (var j = 0; j < varList.length; j++) {
              var varName = varList[j];
              var value = computed.getPropertyValue(varName).trim();
              if (value) {
                cssVariables[varName] = value;
              }
            }
            
            if (Object.keys(cssVariables).length >= config.minVarCount) {
              results.push({
                selector: getUniqueSelector(el),
                cssVariables: cssVariables
              });
            }
          }
          
          return results;
        }
      `, { minVarCount: this.config.minVarCount });

      if (states && states.length > 0) {
        let totalVars = 0;
        for (let i = 0; i < states.length; i++) {
          totalVars += Object.keys(states[i].cssVariables).length;
        }
        
        this.logger.info('Computed CSS variables captured', {
          elements: states.length,
          totalVars: totalVars,
        });
      }

      return states || [];
    } catch (error) {
      this.logger.warn('Failed to capture CSS variables', {
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    }
  }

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
          const newStyles = [];
          for (let i = 0; i < varNames.length; i++) {
            newStyles.push(varNames[i] + ': ' + state.cssVariables[varNames[i]]);
          }
          
          if (newStyles.length > 0) {
            const newStyleStr = newStyles.join('; ');
            
            if (styleMatch) {
              const updated = fullMatch.replace(/style="[^"]*"/, 'style="' + newStyleStr + '"');
              result = result.replace(fullMatch, updated);
            } else {
              const updated = fullMatch.replace(/(<[^>\s]+)/, '$1 style="' + newStyleStr + '"');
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

  async injectViaBrowser(page: Page, states: AnimationElementState[]): Promise<void> {
    if (!states || states.length === 0) return;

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
    `, states);

    if (injectedCount && injectedCount > 0) {
      this.logger.info('CSS variables injected via browser', { count: injectedCount });
    }
  }

  /**
   * Универсальная инъекция computed styles для ВСЕХ элементов
   * 
   * ВАЖНО: Сначала вызывает freezeGsapScrollTriggers()!
   */
  async injectAllComputedStyles(page: Page): Promise<number> {
    // Шаг 0: Замораживаем GSAP ScrollTrigger анимации
    await this.freezeGsapScrollTriggers(page);
    
    // Небольшая задержка чтобы CSS переменные обновились
    await page.waitForTimeout(50);
    
    const result = await page.evaluate(() => {
      let count = 0;
      
      // Шаг 1: Собираем все CSS переменные на странице
      const allVariables = new Set<string>();
      const allElements = document.querySelectorAll('*');
      
      for (let i = 0; i < allElements.length; i++) {
        const el = allElements[i];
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
        const el = allElements[i];
        const computed = window.getComputedStyle(el);
        const newStyles: string[] = [];
        
        for (let j = 0; j < varList.length; j++) {
          const varName = varList[j];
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
              const varName = trimmed.split(':')[0].trim();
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
    });

    if (result > 0) {
      this.logger.info('All computed CSS variables injected', { elementsCount: result });
    }

    return result;
  }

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
