/**
 * Стратегия маппинга spacing свойств (padding, margin, gap)
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Маппит только spacing свойства
 */

import type { ITailwindMappingStrategy } from '../interfaces';

/**
 * Конвертация rem → Tailwind scale
 */
const REM_TO_SCALE: Readonly<Record<string, string>> = {
  '0': '0',
  '0.125rem': '0.5',
  '0.25rem': '1',
  '0.375rem': '1.5',
  '0.5rem': '2',
  '0.625rem': '2.5',
  '0.75rem': '3',
  '1rem': '4',
  '1.25rem': '5',
  '1.5rem': '6',
  '1.75rem': '7',
  '2rem': '8',
  '2.25rem': '9',
  '2.5rem': '10',
  '2.75rem': '11',
  '3rem': '12',
  '3.5rem': '14',
  '4rem': '16',
  '5rem': '20',
  '6rem': '24',
  '7rem': '28',
  '8rem': '32',
  '9rem': '36',
  '10rem': '40',
  '11rem': '44',
  '12rem': '48',
  '14rem': '56',
  '16rem': '64',
  '20rem': '80',
  '24rem': '96',
};

/**
 * Конвертация px → Tailwind scale (16px = 1rem)
 */
const PX_TO_SCALE: Readonly<Record<string, string>> = {
  '0px': '0',
  '1px': 'px',
  '2px': '0.5',
  '4px': '1',
  '6px': '1.5',
  '8px': '2',
  '10px': '2.5',
  '12px': '3',
  '16px': '4',
  '20px': '5',
  '24px': '6',
  '28px': '7',
  '32px': '8',
  '36px': '9',
  '40px': '10',
  '44px': '11',
  '48px': '12',
  '56px': '14',
  '64px': '16',
  '80px': '20',
  '96px': '24',
  '128px': '32',
  '160px': '40',
  '192px': '48',
  '224px': '56',
  '256px': '64',
  '320px': '80',
  '384px': '96',
};

export class SpacingMappingStrategy implements ITailwindMappingStrategy {
  readonly name = 'spacing';

  map(property: string, value: string): string | null {
    const normalized = value.toLowerCase().trim();

    // Padding
    if (property === 'padding') {
      return this.mapSpacingValue('p', normalized);
    }

    // Margin
    if (property === 'margin') {
      if (normalized === '0 auto' || normalized === 'auto') {
        return 'mx-auto';
      }
      return this.mapSpacingValue('m', normalized);
    }

    // Gap
    if (property === 'gap') {
      return this.mapSpacingValue('gap', normalized);
    }

    // Padding shorthand (padding: 1rem 2rem)
    if (property === 'padding-top') {
      return this.mapSpacingValue('pt', normalized);
    }
    if (property === 'padding-bottom') {
      return this.mapSpacingValue('pb', normalized);
    }
    if (property === 'padding-left') {
      return this.mapSpacingValue('pl', normalized);
    }
    if (property === 'padding-right') {
      return this.mapSpacingValue('pr', normalized);
    }

    // Margin shorthand
    if (property === 'margin-top') {
      return this.mapSpacingValue('mt', normalized);
    }
    if (property === 'margin-bottom') {
      return this.mapSpacingValue('mb', normalized);
    }
    if (property === 'margin-left') {
      return this.mapSpacingValue('ml', normalized);
    }
    if (property === 'margin-right') {
      return this.mapSpacingValue('mr', normalized);
    }

    return null;
  }

  private mapSpacingValue(prefix: string, value: string): string | null {
    // Check rem values
    const remScale = REM_TO_SCALE[value];
    if (remScale) {
      return `${prefix}-${remScale}`;
    }

    // Check px values
    const pxScale = PX_TO_SCALE[value];
    if (pxScale) {
      return `${prefix}-${pxScale}`;
    }

    // Check for 0
    if (value === '0') {
      return `${prefix}-0`;
    }

    // Check for auto
    if (value === 'auto') {
      return `${prefix}-auto`;
    }

    // Fallback: arbitrary value
    if (value.endsWith('rem') || value.endsWith('px') || value.endsWith('em')) {
      return `${prefix}-[${value}]`;
    }

    return null;
  }
}
