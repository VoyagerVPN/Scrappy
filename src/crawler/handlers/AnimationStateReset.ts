/**
 * Animation State Reset Strategy
 * 
 * Универсальная стратегия сброса CSS анимаций в начальное состояние.
 * Решает проблему захвата HTML в промежуточном состоянии анимации.
 * 
 * SOLID:
 * - Single Responsibility: Сброс только анимированных элементов
 * - Open/Closed: Можно добавлять новые правила без изменения логики
 * - Liskov Substitution: Можно заменить на другую стратегию
 * - Interface Segregation: Минимальный интерфейс
 * - Dependency Inversion: Зависит от абстракции (правил)
 */

/**
 * Правило сброса для типа элементов
 */
export interface AnimationResetRule {
  /** Селектор для поиска элементов */
  selector: string;
  /** Описание правила */
  description: string;
  /** Функция сброса (возвращает новый style или null для удаления) */
  reset: (match: string, fullElement: string) => string | null;
}

/**
 * Предустановленные правила сброса
 * 
 * Каждое правило описывает как сбросить конкретный тип анимации
 */
export const ANIMATION_RESET_RULES: AnimationResetRule[] = [
  // 1. Canvas - сброс размеров (WebGL)
  {
    selector: 'canvas[width][height]',
    description: 'Reset WebGL canvas dimensions to 0',
    reset: (_match, fullElement) => {
      return fullElement
        .replace(/width=["']\d+["']/gi, 'width="0"')
        .replace(/height=["']\d+["']/gi, 'height="0"');
    },
  },
  
  // 2. Preloader digits - сброс transform для показа "0"
  {
    selector: '.preloader-percent-digit[style*="transform"]',
    description: 'Reset preloader digit to show 0%',
    reset: (_match, fullElement) => {
      return fullElement.replace(
        /style=["'][^"']*transform:[^"']*["']/gi,
        'style="transform: translateY(50%) translateY(-0.05em);"'
      );
    },
  },
  
  // 3. UNIVERSAL: Remove ALL inline transforms
  // Это заменяет отдельные правила для translateY, translate3d, rotate, scale, etc.
  // Позволяет CSS определить начальное состояние
  {
    selector: '[style*="transform"]',
    description: 'Remove all inline transforms (universal)',
    reset: (_match, fullElement) => {
      // Удаляем transform из inline style, CSS определит начальное состояние
      // Паттерн захватывает transform: ...; или transform: ... (в конце)
      return fullElement.replace(
        /style=["']([^"']*?)transform:\s*[^;"']+;?\s*([^"']*?)["']/gi,
        (_m, style1, style2) => {
          const newStyle = (style1 + style2).trim();
          return newStyle ? `style="${newStyle}"` : '';
        }
      );
    },
  },
  
  // 4. Preloader visibility
  {
    selector: '#preloader[style*="display: none"]',
    description: 'Show preloader (it hides after load)',
    reset: (_match, fullElement) => {
      return fullElement.replace(
        /style=["']([^"']*?)display:\s*none;?\s*([^"']*?)["']/gi,
        (_m, style1, style2) => {
          const newStyle = (style1 + style2).trim();
          return newStyle ? `style="${newStyle}"` : '';
        }
      );
    },
  },
  
  // 5. Transition overlay visibility
  {
    selector: '#transition-overlay[style*="display: none"]',
    description: 'Show transition overlay',
    reset: (_match, fullElement) => {
      return fullElement.replace(
        /style=["']([^"']*?)display:\s*none;?\s*([^"']*?)["']/gi,
        (_m, style1, style2) => {
          const newStyle = (style1 + style2).trim();
          return newStyle ? `style="${newStyle}"` : '';
        }
      );
    },
  },
];

/**
 * Классы на <html>, которые указывают на завершение загрузки
 */
export const READY_STATE_CLASSES = [
  'is-ready',
  'is-loaded',
  'initialized',
  'app-ready',
  'loaded',
];

/**
 * CSS переменные, которые вычисляются JS и должны быть удалены
 */
export const JS_COMPUTED_VARIABLES = [
  '--vh',
  '--vw',
  '--scroll-y',
  '--scroll-x',
];

/**
 * Animation State Reset
 * 
 * Применяет все правила сброса к HTML.
 */
export class AnimationStateReset {
  constructor(
    private readonly rules: AnimationResetRule[] = ANIMATION_RESET_RULES
  ) {}

  /**
   * Сбрасывает все анимации в начальное состояние
   * 
   * @param html - исходный HTML
   * @returns HTML с сброшенными анимациями
   */
  reset(html: string): { html: string; changes: string[] } {
    const changes: string[] = [];
    let result = html;

    // Применяем каждое правило
    for (const rule of this.rules) {
      const beforeLength = result.length;
      result = this.applyRule(result, rule);
      
      if (result.length !== beforeLength) {
        changes.push(`Applied: ${rule.description}`);
      }
    }

    // Сбрасываем ready-state классы
    result = this.resetReadyStateClasses(result, changes);

    // Удаляем JS-computed CSS переменные
    result = this.removeJsVariables(result, changes);

    return { html: result, changes };
  }

  /**
   * Применяет одно правило к HTML
   */
  private applyRule(html: string, rule: AnimationResetRule): string {
    // Для простоты используем regex-based подход
    // В production можно использовать HTML parser
    
    const selectorPatterns = this.selectorToPattern(rule.selector);
    let result = html;

    for (const pattern of selectorPatterns) {
      result = result.replace(pattern, (match) => rule.reset(match, match) || match);
    }

    return result;
  }

  /**
   * Конвертирует CSS селектор в regex паттерны
   */
  private selectorToPattern(selector: string): RegExp[] {
    const patterns: RegExp[] = [];

    // Canvas with width and height
    if (selector.includes('canvas[width][height]')) {
      patterns.push(/<canvas[^>]*width=["']\d+["'][^>]*height=["']\d+["'][^>]*>/gi);
      patterns.push(/<canvas[^>]*height=["']\d+["'][^>]*width=["']\d+["'][^>]*>/gi);
    }

    // Preloader digits with transform
    if (selector.includes('.preloader-percent-digit[style*="transform"]')) {
      patterns.push(/<div class=["']preloader-percent-digit["'][^>]*style=["'][^"']*transform:[^"']*["'][^>]*>/gi);
    }

    // UNIVERSAL: Any element with transform in style
    if (selector === '[style*="transform"]') {
      // Соответствует любому тегу с transform в style
      patterns.push(/<[^>]*style=["'][^"']*transform:[^"']*["'][^>]*>/gi);
    }

    // Preloader with display:none
    if (selector.includes('#preloader[style*="display: none"]')) {
      patterns.push(/<[^>]*id=["']preloader["'][^>]*style=["'][^"']*display:\s*none[^"']*["'][^>]*>/gi);
    }

    // Transition overlay with display:none
    if (selector.includes('#transition-overlay[style*="display: none"]')) {
      patterns.push(/<[^>]*id=["']transition-overlay["'][^>]*style=["'][^"']*display:\s*none[^"']*["'][^>]*>/gi);
    }

    return patterns;
  }

  /**
   * Сбрасывает ready-state классы
   */
  private resetReadyStateClasses(html: string, changes: string[]): string {
    const htmlTagMatch = html.match(/<html[^>]*class=["']([^"']+)["']/i);
    if (htmlTagMatch && htmlTagMatch[1]) {
      const originalClasses = htmlTagMatch[1];
      const classes = originalClasses.split(/\s+/).filter(
        c => !READY_STATE_CLASSES.includes(c)
      );

      if (classes.length !== originalClasses.split(/\s+/).length) {
        const removed = originalClasses.split(/\s+/).filter(
          c => READY_STATE_CLASSES.includes(c)
        );
        changes.push(`Removed ready-state classes: ${removed.join(', ')}`);
        
        return html.replace(
          /<html([^>]*?)class=["'][^"']+["']/i,
          `<html$1class="${classes.join(' ')}"`
        );
      }
    }
    return html;
  }

  /**
   * Удаляет JS-computed CSS переменные
   */
  private removeJsVariables(html: string, changes: string[]): string {
    let result = html;
    
    for (const variable of JS_COMPUTED_VARIABLES) {
      const pattern = new RegExp(
        `(<[^>]*?)style=["']([^"']*?)${variable}:\\s*[^;]+;([^"']*?)["']`,
        'gi'
      );
      
      const beforeLength = result.length;
      result = result.replace(pattern, (_m, before, style1, style2) => {
        const newStyle = (style1 + style2).trim();
        return newStyle ? `${before}style="${newStyle}"` : before;
      });
      
      if (result.length !== beforeLength) {
        changes.push(`Removed ${variable} CSS variable`);
      }
    }

    return result;
  }
}
