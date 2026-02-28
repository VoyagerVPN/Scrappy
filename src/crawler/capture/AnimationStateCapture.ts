/**
 * Animation State Capture
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Захват CSS переменных из computed styles и GSAP ScrollTrigger freeze.
 * 
 * Поддержка:
 * - GSAP ScrollTrigger (автоматическое завершение scrub анимаций)
 * - Захват CSS переменных из computed styles
 * - Graceful degradation если библиотеки недоступны
 * 
 * Инъекция CSS переменных вынесена в CssVariableInjector.ts
 */

import type { Page } from 'playwright';
import type { ILogger } from '@core/interfaces/ILogger';

export interface AnimationElementState {
  selector: string;
  cssVariables: Record<string, string>;
}

interface GsapFreezeResult {
  frozen: number;
  total?: number;
  reason?: string;
}

export interface CaptureConfig {
  captureDelay: number;
  minVarCount: number;
}

const DEFAULT_CONFIG: CaptureConfig = {
  captureDelay: 100,
  minVarCount: 1,
};

/**
 * Animation State Capture - захватывает CSS переменные и GSAP state
 */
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
    const result = await page.evaluate((): GsapFreezeResult => {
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
        } catch {
          // Игнорируем ошибки для отдельных триггеров
        }
      }
      
      return { frozen: frozenCount, total: triggers.length };
    });

    const frozen = result.frozen ?? 0;
    if (frozen > 0) {
      this.logger.info('GSAP ScrollTrigger animations frozen', {
        frozen,
        total: result.total ?? 0,
      });
    } else if (result.reason) {
      if (this.logger.debug) {
        this.logger.debug('GSAP ScrollTrigger freeze skipped', {
          reason: result.reason,
        });
      }
    }

    return frozen;
  }

  /**
   * Захватывает CSS переменные из computed styles для ВСЕХ элементов
   */
  async capture(page: Page): Promise<AnimationElementState[]> {
    try {
      if (this.config.captureDelay > 0) {
        await page.waitForTimeout(this.config.captureDelay);
      }

      // SAFETY: Playwright page.evaluate со строковым шаблоном возвращает unknown
      // Runtime валидация выполняется через Array.isArray проверку ниже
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
      `, { minVarCount: this.config.minVarCount }) as unknown as AnimationElementState[];

      // SAFETY: Runtime type guard для результата page.evaluate
      if (!Array.isArray(states)) {
        this.logger.warn('Invalid states result from page.evaluate');
        return [];
      }

      if (states.length > 0) {
        let totalVars = 0;
        for (let i = 0; i < states.length; i++) {
          const cssVars = states[i]?.cssVariables;
          if (cssVars) {
            totalVars += Object.keys(cssVars).length;
          }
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

  /**
   * Полный пайплайн: freeze + capture
   * 
   * Используется для подготовки страницы к захвату HTML
   */
  async freezeAndCapture(page: Page): Promise<AnimationElementState[]> {
    await this.freezeGsapScrollTriggers(page);
    return this.capture(page);
  }
}
