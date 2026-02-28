/**
 * Site Detection Module
 *
 * Паттерн: Strategy (GoF)
 * Принцип: Single Responsibility (SOLID)
 *
 * Экспортирует:
 * - SiteTypeDetector — основной детектор
 * - types — все типы данных
 * - patterns — паттерны детекции по платформам
 * - utils — утилиты анализа
 * - hints — конфигурация обработчиков
 */

// Main detector
export { SiteTypeDetector } from './SiteTypeDetector';

// Types
export type {
  SiteCategory,
  SiteType,
  SiteDetectionResult,
  SiteDetectionMetadata,
  SiteDetectorConfig,
  DetectionHeaders,
  PlatformPatterns,
  QuickDetectionResult,
  PatternMatchResult,
  DetectionStats,
  PlatformHandlerHints,
} from './types';

// Patterns (для кастомизации)
export {
  ALL_PLATFORM_PATTERNS,
  FRAMEWORK_PATTERNS,
  BUILDER_PATTERNS,
  CMS_PATTERNS,
} from './patterns';

// Utils (для прямого использования)
export { HtmlAnalyzer } from './utils/HtmlAnalyzer';
export { HttpDetector } from './utils/HttpDetector';

// Hints (для handlers)
export { PLATFORM_HINTS, getPlatformHints } from './hints';
