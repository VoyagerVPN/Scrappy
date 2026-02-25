/**
 * Реэкспорт всех интерфейсов модуля анализа
 */

// Component Detection
export type { IHtmlComponentDetector } from './IHtmlComponentDetector';

// Branding Extraction
export type {
  IBrandingExtractor,
  IColorExtractor,
  IFontExtractor,
  ILogoExtractor,
  IBrandNameExtractor,
} from './IBrandingExtractor';

// CSS Token Extraction
export type { ICssTokenExtractor } from './ICssTokenExtractor';

// Tailwind Mapping
export type {
  ITailwindMapper,
  ITailwindMappingStrategy,
} from './ITailwindMapper';
