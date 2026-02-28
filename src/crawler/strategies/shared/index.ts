/**
 * Shared модуль для стратегий краулинга
 *
 * Экспортирует утилиты для извлечения ссылок, ассетов и детекции контента.
 */

// Link extraction
export { LinkExtractor, type LinkExtractionResult } from './LinkExtractor';

// Asset extraction
export { AssetExtractor, type AssetExtractionResult, type AssetCategories, type ExtractedAsset } from './AssetExtractor';

// Content detection
export { ContentDetector } from './ContentDetector';
