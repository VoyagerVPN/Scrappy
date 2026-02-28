/**
 * Core Utilities
 * 
 * Реэкспорт всех утилит.
 */

export {
  escapeRegex,
  createExactPattern,
  createQuotedPattern,
} from './regex';

export {
  resolveUrl,
  isValidHttpUrl,
  extractOrigin,
} from './url';

export {
  PathNormalizationService,
  PathFactory,
  isAbsolutePath,
  isUrlPath,
  type AbsolutePath,
  type RelativePath,
  type UrlPath,
  type WebPath,
  type NormalizeOptions,
} from './PathNormalizationService';

export {
  UnifiedPathService,
  toWebPath,
  toCssUrl,
  type PathContext,
  type PathConversionOptions,
} from './UnifiedPathService';
