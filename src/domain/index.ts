/**
 * Domain Layer - Barrel Export
 *
 * Экспортирует все компоненты domain layer.
 */

// Value Objects
export { Url, FilePath, AssetFingerprint } from './value-objects';

// Entities
export { Asset, Page, Project } from './entities';
export type { AssetProps, PageProps, ProjectProps } from './entities';

// Services
export { AssetDeduplicationService, UrlNormalizationService } from './services';
export type {
  DeduplicationResult,
  DeduplicationStats,
  UrlNormalizeOptions,
  UrlResolveResult,
} from './services';

// Ports (Repository Interfaces)
export type { IAssetRepository, IProjectRepository, ProjectQueryOptions } from './ports';
