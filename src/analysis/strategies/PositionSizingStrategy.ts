/**
 * Стратегия маппинга position и sizing свойств
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Маппит только position и sizing свойства
 */

import type { ITailwindMappingStrategy } from '../interfaces';

/**
 * Position маппинги
 */
const POSITION: Readonly<Record<string, string>> = {
  'static': 'static',
  'relative': 'relative',
  'absolute': 'absolute',
  'fixed': 'fixed',
  'sticky': 'sticky',
};

/**
 * Size маппинги
 */
const SIZE_FULL: Readonly<Record<string, string>> = {
  '100%': 'full',
  '100vh': 'screen',
  '100vw': 'screen',
  'auto': 'auto',
  '0': '0',
  'none': 'none',
};

/**
 * Overflow маппинги
 */
const OVERFLOW: Readonly<Record<string, string>> = {
  'auto': 'overflow-auto',
  'hidden': 'overflow-hidden',
  'visible': 'overflow-visible',
  'scroll': 'overflow-scroll',
  'clip': 'overflow-clip',
};

/**
 * Object fit маппинги
 */
const OBJECT_FIT: Readonly<Record<string, string>> = {
  'contain': 'object-contain',
  'cover': 'object-cover',
  'fill': 'object-fill',
  'none': 'object-none',
  'scale-down': 'object-scale-down',
};

/**
 * Z-index маппинги
 */
const Z_INDEX: Readonly<Record<string, string>> = {
  '0': 'z-0',
  '10': 'z-10',
  '20': 'z-20',
  '30': 'z-30',
  '40': 'z-40',
  '50': 'z-50',
  'auto': 'z-auto',
};

export class PositionSizingStrategy implements ITailwindMappingStrategy {
  readonly name = 'position-sizing';

  map(property: string, value: string): string | null {
    const normalized = value.toLowerCase().trim();

    switch (property) {
      case 'position':
        return POSITION[normalized] ?? null;

      case 'width':
      case 'min-width':
      case 'max-width':
        return this.mapSize('w', normalized, property);

      case 'height':
      case 'min-height':
      case 'max-height':
        return this.mapSize('h', normalized, property);

      case 'overflow':
      case 'overflow-x':
      case 'overflow-y':
        return this.mapOverflow(normalized, property);

      case 'object-fit':
        return OBJECT_FIT[normalized] ?? null;

      case 'z-index':
        return Z_INDEX[normalized] ?? this.mapArbitraryZIndex(normalized);

      case 'top':
      case 'right':
      case 'bottom':
      case 'left':
        return this.mapInset(property, normalized);

      case 'inset':
        return this.mapInsetShorthand(normalized);

      default:
        return null;
    }
  }

  private mapSize(prefix: string, value: string, property: string): string | null {
    // Common values
    if (SIZE_FULL[value]) {
      return `${prefix}-${SIZE_FULL[value]}`;
    }

    // Check for percentage
    if (value.endsWith('%')) {
      const percent = parseInt(value);
      if (percent >= 0 && percent <= 100 && percent % 12.5 === 0) {
        const scale = percent / 12.5;
        return `${prefix}-1/${16 - scale}`;
      }
      return `${prefix}-[${value}]`;
    }

    // Check for rem/px
    if (value.endsWith('rem') || value.endsWith('px') || value.endsWith('em')) {
      return `${prefix}-[${value}]`;
    }

    // Min/max prefixes
    if (property.startsWith('min-')) {
      return `min-${prefix}-[${value}]`;
    }
    if (property.startsWith('max-')) {
      return `max-${prefix}-[${value}]`;
    }

    return null;
  }

  private mapOverflow(value: string, property: string): string | null {
    const base = OVERFLOW[value];
    if (!base) return null;

    if (property === 'overflow-x') {
      return `overflow-x-${value}`;
    }
    if (property === 'overflow-y') {
      return `overflow-y-${value}`;
    }
    return base;
  }

  private mapArbitraryZIndex(value: string): string | null {
    if (/^-?\d+$/.test(value)) {
      return `z-[${value}]`;
    }
    return null;
  }

  private mapInset(side: string, value: string): string | null {
    const prefix = side.charAt(0); // t, r, b, l

    if (value === '0') return `${prefix}-0`;
    if (value === 'auto') return `${prefix}-auto`;
    if (value === '100%') return `${prefix}-full`;

    if (value.endsWith('rem') || value.endsWith('px') || value.endsWith('%')) {
      return `${prefix}-[${value}]`;
    }

    return null;
  }

  private mapInsetShorthand(value: string): string | null {
    if (value === '0') return 'inset-0';
    if (value === 'auto') return 'inset-auto';
    if (value === '100%') return 'inset-full';

    if (value.endsWith('rem') || value.endsWith('px') || value.endsWith('%')) {
      return `inset-[${value}]`;
    }

    return null;
  }
}
