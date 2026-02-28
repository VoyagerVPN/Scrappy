/**
 * Типы данных для модуля генерации React компонентов
 *
 * @deprecated Используйте импорт из '@shared' или '@shared/types'
 *
 * Этот файл оставлен для обратной совместимости.
 * Все типы генерации теперь находятся в src/shared/types/
 */

// Re-export из единого места
export type {
  DetectedComponent,
  DesignTokens,
  TransformResult,
  ImportStatement,
  PropDefinition,
  ComponentDefinition,
  ProjectManifest,
  ProjectBundle,
  SanitizationResult,
  ExtractedEvent,
  GenerationOptions,
} from '@shared';
