/**
 * Реэкспорт стратегий маппинга
 */

export type { ITailwindMappingStrategy } from '../interfaces';

export { FlexboxMappingStrategy } from './FlexboxMappingStrategy';
export { SpacingMappingStrategy } from './SpacingMappingStrategy';
export { TypographyMappingStrategy } from './TypographyMappingStrategy';
export { PositionSizingStrategy } from './PositionSizingStrategy';

/**
 * Все доступные стратегии (для DI)
 */
import { FlexboxMappingStrategy } from './FlexboxMappingStrategy';
import { SpacingMappingStrategy } from './SpacingMappingStrategy';
import { TypographyMappingStrategy } from './TypographyMappingStrategy';
import { PositionSizingStrategy } from './PositionSizingStrategy';
import type { ITailwindMappingStrategy } from '../interfaces';

export const DEFAULT_STRATEGIES: readonly ITailwindMappingStrategy[] = [
  new FlexboxMappingStrategy(),
  new SpacingMappingStrategy(),
  new TypographyMappingStrategy(),
  new PositionSizingStrategy(),
];
