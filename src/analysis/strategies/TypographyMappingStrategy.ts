/**
 * Стратегия маппинга типографических свойств
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Маппит только typography свойства
 */

import type { ITailwindMappingStrategy } from '../interfaces';

/**
 * Font weight маппинги
 */
const FONT_WEIGHT: Readonly<Record<string, string>> = {
  '100': 'font-thin',
  '200': 'font-extralight',
  '300': 'font-light',
  '400': 'font-normal',
  '500': 'font-medium',
  '600': 'font-semibold',
  '700': 'font-bold',
  '800': 'font-extrabold',
  '900': 'font-black',
  'normal': 'font-normal',
  'bold': 'font-bold',
};

/**
 * Text align маппинги
 */
const TEXT_ALIGN: Readonly<Record<string, string>> = {
  'left': 'text-left',
  'center': 'text-center',
  'right': 'text-right',
  'justify': 'text-justify',
  'start': 'text-start',
  'end': 'text-end',
};

/**
 * Font size маппинги (rem → Tailwind scale)
 */
const FONT_SIZE: Readonly<Record<string, string>> = {
  '0.75rem': 'text-xs',
  '0.875rem': 'text-sm',
  '1rem': 'text-base',
  '1.125rem': 'text-lg',
  '1.25rem': 'text-xl',
  '1.5rem': 'text-2xl',
  '1.875rem': 'text-3xl',
  '2.25rem': 'text-4xl',
  '3rem': 'text-5xl',
  '3.75rem': 'text-6xl',
  '4.5rem': 'text-7xl',
  '6rem': 'text-8xl',
  '8rem': 'text-9xl',
};

/**
 * Line height маппинги
 */
const LINE_HEIGHT: Readonly<Record<string, string>> = {
  '1': 'leading-none',
  '1.25': 'leading-tight',
  '1.375': 'leading-snug',
  '1.5': 'leading-normal',
  '1.625': 'leading-relaxed',
  '2': 'leading-loose',
};

/**
 * Text transform маппинги
 */
const TEXT_TRANSFORM: Readonly<Record<string, string>> = {
  'uppercase': 'uppercase',
  'lowercase': 'lowercase',
  'capitalize': 'capitalize',
  'none': 'normal-case',
};

/**
 * Text decoration маппинги
 */
const TEXT_DECORATION: Readonly<Record<string, string>> = {
  'underline': 'underline',
  'line-through': 'line-through',
  'none': 'no-underline',
};

export class TypographyMappingStrategy implements ITailwindMappingStrategy {
  readonly name = 'typography';

  map(property: string, value: string): string | null {
    const normalized = value.toLowerCase().trim();

    switch (property) {
      case 'font-weight':
        return FONT_WEIGHT[normalized] ?? null;

      case 'text-align':
        return TEXT_ALIGN[normalized] ?? null;

      case 'font-size':
        return FONT_SIZE[normalized] ?? this.mapArbitraryFontSize(normalized);

      case 'line-height':
        return LINE_HEIGHT[normalized] ?? null;

      case 'text-transform':
        return TEXT_TRANSFORM[normalized] ?? null;

      case 'text-decoration':
        return TEXT_DECORATION[normalized] ?? null;

      case 'font-style':
        if (normalized === 'italic') return 'italic';
        if (normalized === 'normal') return 'not-italic';
        return null;

      case 'letter-spacing':
        return this.mapLetterSpacing(normalized);

      case 'white-space':
        return this.mapWhiteSpace(normalized);

      case 'word-break':
        return this.mapWordBreak(normalized);

      default:
        return null;
    }
  }

  private mapArbitraryFontSize(value: string): string | null {
    if (value.endsWith('rem') || value.endsWith('px') || value.endsWith('em')) {
      return `text-[${value}]`;
    }
    return null;
  }

  private mapLetterSpacing(value: string): string | null {
    const SPACING: Readonly<Record<string, string>> = {
      '-0.05em': 'tracking-tighter',
      '-0.025em': 'tracking-tight',
      '0': 'tracking-normal',
      '0.025em': 'tracking-wide',
      '0.05em': 'tracking-wider',
      '0.1em': 'tracking-widest',
    };
    return SPACING[value] ?? null;
  }

  private mapWhiteSpace(value: string): string | null {
    const WHITE_SPACE: Readonly<Record<string, string>> = {
      'normal': 'whitespace-normal',
      'nowrap': 'whitespace-nowrap',
      'pre': 'whitespace-pre',
      'pre-wrap': 'whitespace-pre-wrap',
      'pre-line': 'whitespace-pre-line',
    };
    return WHITE_SPACE[value] ?? null;
  }

  private mapWordBreak(value: string): string | null {
    const WORD_BREAK: Readonly<Record<string, string>> = {
      'normal': 'break-normal',
      'break-all': 'break-all',
      'break-word': 'break-words',
    };
    return WORD_BREAK[value] ?? null;
  }
}
