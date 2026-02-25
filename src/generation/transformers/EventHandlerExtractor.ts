/**
 * Экстрактор event handlers из CSS
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Отвечает только за извлечение CSS псевдо-классов и генерацию React handlers
 *
 * Примеры:
 * :hover → onMouseEnter/onMouseLeave + useState
 * :focus → onFocus/onBlur + useState
 * :active → onMouseDown/onMouseUp + useState
 */

import type { ILogger } from '@core/interfaces';
import type { ExtractedEvent } from '../types';

/**
 * Конфигурация для псевдо-класса
 */
interface PseudoClassConfig {
  /** CSS псевдо-класс */
  pseudo: string;
  /** React событие при входе */
  enterEvent: string;
  /** React событие при выходе */
  leaveEvent: string;
  /** Имя state переменной */
  stateName: string;
}

/**
 * Экстрактор event handlers из CSS псевдо-классов
 */
export class EventHandlerExtractor {
  /**
   * Маппинг CSS псевдо-классов в React handlers
   */
  private static readonly PSEUDO_CONFIGS: PseudoClassConfig[] = [
    {
      pseudo: ':hover',
      enterEvent: 'onMouseEnter',
      leaveEvent: 'onMouseLeave',
      stateName: 'isHovered',
    },
    {
      pseudo: ':focus',
      enterEvent: 'onFocus',
      leaveEvent: 'onBlur',
      stateName: 'isFocused',
    },
    {
      pseudo: ':active',
      enterEvent: 'onMouseDown',
      leaveEvent: 'onMouseUp',
      stateName: 'isActive',
    },
  ];

  constructor(_logger: ILogger) {
    // Logger reserved for future use (debugging, metrics)
  }

  /**
   * Извлекает event handlers из CSS
   *
   * @param css - CSS контент
   * @returns Массив извлечённых событий
   */
  extractFromCss(css: string): ExtractedEvent[] {
    const events: ExtractedEvent[] = [];

    for (const config of EventHandlerExtractor.PSEUDO_CONFIGS) {
      const extracted = this.extractPseudoClass(css, config);
      events.push(...extracted);
    }

    return events;
  }

  /**
   * Генерирует React код для event handlers
   *
   * @param events - Массив извлечённых событий
   * @returns Объект с hooks и handlers кодом
   */
  generateReactCode(events: ExtractedEvent[]): {
    hooks: string[];
    handlers: string[];
    styleOverrides: string[];
  } {
    const hooks: string[] = [];
    const handlers: string[] = [];
    const styleOverrides: string[] = [];

    for (const event of events) {
      const capitalizedState = this.capitalize(event.type === 'hover' ? 'isHovered' :
                                              event.type === 'focus' ? 'isFocused' : 'isActive');

      // useState hook
      hooks.push(`const [${event.type === 'hover' ? 'isHovered' :
                         event.type === 'focus' ? 'isFocused' : 'isActive'}, set${capitalizedState}] = useState(false);`);

      // Event handler (вход)
      const enterHandler = event.reactHandler;
      handlers.push(`${enterHandler}: () => set${capitalizedState}(true),`);

      // Event handler (выход)
      const leaveEvent = this.getLeaveEvent(event.type);
      handlers.push(`${leaveEvent}: () => set${capitalizedState}(false),`);

      // Style override
      const styleOverride = this.generateStyleOverride(event);
      if (styleOverride) {
        styleOverrides.push(styleOverride);
      }
    }

    return { hooks, handlers, styleOverrides };
  }

  /**
   * Извлекает один псевдо-класс из CSS
   */
  private extractPseudoClass(css: string, config: PseudoClassConfig): ExtractedEvent[] {
    const events: ExtractedEvent[] = [];

    // Экранируем двоеточие для regex
    const escapedPseudo = config.pseudo.replace(':', '\\:');
    const regex = new RegExp(
      `([^{]+)${escapedPseudo}\\s*\\{([^}]+)\\}`,
      'gi'
    );

    let match;
    while ((match = regex.exec(css)) !== null) {
      const selector = match[1]?.trim() ?? '';
      const propertiesBlock = match[2]?.trim() ?? '';

      // Пропускаем пустые селекторы
      if (!selector || selector === '') continue;

      const properties = this.parseProperties(propertiesBlock);

      events.push({
        type: config.pseudo.slice(1) as 'hover' | 'focus' | 'active',
        cssSelector: selector,
        cssProperties: properties,
        reactHandler: config.enterEvent,
        hookCode: this.generateHookCode(config.stateName, config.enterEvent, config.leaveEvent),
      });
    }

    return events;
  }

  /**
   * Парсит CSS свойства из блока
   */
  private parseProperties(cssBlock: string): Record<string, string> {
    const result: Record<string, string> = {};

    cssBlock.split(';').forEach(declaration => {
      const colonIndex = declaration.indexOf(':');
      if (colonIndex === -1) return;

      const prop = declaration.substring(0, colonIndex).trim();
      const value = declaration.substring(colonIndex + 1).trim();

      if (prop && value) {
        result[prop] = value;
      }
    });

    return result;
  }

  /**
   * Генерирует код useState hook
   */
  private generateHookCode(stateName: string, _enterEvent: string, _leaveEvent: string): string {
    const capitalized = this.capitalize(stateName);
    return `const [${stateName}, set${capitalized}] = useState(false);`;
  }

  /**
   * Генерирует style override для React
   */
  private generateStyleOverride(event: ExtractedEvent): string {
    const entries = Object.entries(event.cssProperties);
    if (entries.length === 0) return '';

    const stateVar = event.type === 'hover' ? 'isHovered' :
                     event.type === 'focus' ? 'isFocused' : 'isActive';

    const styleEntries = entries
      .map(([prop, value]) => {
        const camelProp = this.toCamelCase(prop);
        return `${camelProp}: ${stateVar} ? '${value}' : undefined`;
      })
      .join(', ');

    return `style={{ ...style, ${styleEntries} }}`;
  }

  /**
   * Возвращает событие выхода для типа
   */
  private getLeaveEvent(type: string): string {
    switch (type) {
      case 'hover': return 'onMouseLeave';
      case 'focus': return 'onBlur';
      case 'active': return 'onMouseUp';
      default: return 'onMouseLeave';
    }
  }

  /**
   * Капитализирует первую букву
   */
  private capitalize(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  /**
   * kebab-case → camelCase
   */
  private toCamelCase(str: string): string {
    return str.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
  }
}
