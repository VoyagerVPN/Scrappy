/**
 * Стратегия маппинга Flexbox/Grid свойств
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Маппит только flexbox и grid свойства
 */

import type { ITailwindMappingStrategy } from '../interfaces';

/**
 * Маппинги display, flexbox, grid свойств
 */
const MAPPINGS: Readonly<Record<string, string>> = {
  // Display
  'display:flex': 'flex',
  'display:grid': 'grid',
  'display:inline-flex': 'inline-flex',
  'display:inline-block': 'inline-block',
  'display:block': 'block',
  'display:none': 'hidden',
  'display:inline': 'inline',

  // Flex direction
  'flex-direction:column': 'flex-col',
  'flex-direction:row': 'flex-row',
  'flex-direction:column-reverse': 'flex-col-reverse',
  'flex-direction:row-reverse': 'flex-row-reverse',

  // Justify content
  'justify-content:center': 'justify-center',
  'justify-content:space-between': 'justify-between',
  'justify-content:space-around': 'justify-around',
  'justify-content:space-evenly': 'justify-evenly',
  'justify-content:flex-start': 'justify-start',
  'justify-content:flex-end': 'justify-end',

  // Align items
  'align-items:center': 'items-center',
  'align-items:flex-start': 'items-start',
  'align-items:flex-end': 'items-end',
  'align-items:stretch': 'items-stretch',
  'align-items:baseline': 'items-baseline',

  // Align self
  'align-self:center': 'self-center',
  'align-self:flex-start': 'self-start',
  'align-self:flex-end': 'self-end',
  'align-self:stretch': 'self-stretch',

  // Flex wrap
  'flex-wrap:wrap': 'flex-wrap',
  'flex-wrap:nowrap': 'flex-nowrap',
  'flex-wrap:wrap-reverse': 'flex-wrap-reverse',

  // Flex grow/shrink
  'flex-grow:1': 'grow',
  'flex-grow:0': 'grow-0',
  'flex-shrink:1': 'shrink',
  'flex-shrink:0': 'shrink-0',

  // Gap (common values)
  'gap:1rem': 'gap-4',
  'gap:0.5rem': 'gap-2',
  'gap:2rem': 'gap-8',
  'gap:0.25rem': 'gap-1',
  'gap:1.5rem': 'gap-6',

  // Grid
  'grid-template-columns:repeat(1,minmax(0,1fr))': 'grid-cols-1',
  'grid-template-columns:repeat(2,minmax(0,1fr))': 'grid-cols-2',
  'grid-template-columns:repeat(3,minmax(0,1fr))': 'grid-cols-3',
  'grid-template-columns:repeat(4,minmax(0,1fr))': 'grid-cols-4',
  'grid-template-columns:repeat(6,minmax(0,1fr))': 'grid-cols-6',
  'grid-template-columns:repeat(12,minmax(0,1fr))': 'grid-cols-12',
};

export class FlexboxMappingStrategy implements ITailwindMappingStrategy {
  readonly name = 'flexbox';

  map(property: string, value: string): string | null {
    const key = `${property}:${value}`.toLowerCase().replace(/\s+/g, '');
    return MAPPINGS[key] ?? null;
  }
}
