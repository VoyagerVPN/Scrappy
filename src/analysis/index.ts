/**
 * Модуль анализа HTML/CSS для генерации React компонентов
 *
 * SOLID Architecture:
 * - S: Каждый класс делает одно (ColorExtractor, FontExtractor, etc.)
 * - O: Новые стратегии маппинга через ITailwindMappingStrategy
 * - L: Все интерфейсы полностью реализованы
 * - I: Разделённые интерфейсы для каждого типа экстрактора
 * - D: Все зависимости через DI контейнер
 */

// Types
export type {
  DetectedComponent,
  ComponentManifest,
  ColorTokens,
  FontTokens,
  LogoInfo,
  DesignTokens,
  CssTokens,
  TailwindConfig,
  TailwindMapping,
  AnalysisResult,
} from './types';

// Interfaces
export type {
  IHtmlComponentDetector,
  IBrandingExtractor,
  IColorExtractor,
  IFontExtractor,
  ILogoExtractor,
  IBrandNameExtractor,
  ICssTokenExtractor,
  ITailwindMapper,
  ITailwindMappingStrategy,
} from './interfaces';

// Implementations
export { HtmlComponentDetector } from './HtmlComponentDetector';
export { BrandingExtractor } from './BrandingExtractor';
export { CssTokenExtractor } from './CssTokenExtractor';
export { TailwindMapper } from './TailwindMapper';

// Extractors
export { ColorExtractor } from './extractors/ColorExtractor';
export { FontExtractor } from './extractors/FontExtractor';
export { LogoExtractor } from './extractors/LogoExtractor';

// Strategies
export { 
  FlexboxMappingStrategy,
  SpacingMappingStrategy,
  TypographyMappingStrategy,
  PositionSizingStrategy,
  DEFAULT_STRATEGIES,
} from './strategies';
