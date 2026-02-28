/**
 * Domain Services - Barrel Export
 *
 * Экспортирует все domain services.
 */

export { AssetDeduplicationService } from './AssetDeduplicationService';
export type { DeduplicationResult, DeduplicationStats } from './AssetDeduplicationService';

export { UrlNormalizationService } from './UrlNormalizationService';
export type { UrlNormalizeOptions, UrlResolveResult } from './UrlNormalizationService';
