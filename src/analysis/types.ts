/**
 * @deprecated Используйте импорт из '@shared' или '@shared/types'
 *
 * Этот файл оставлен для обратной совместимости.
 * Все типы анализа теперь находятся в src/shared/types/
 */

// Re-export из единого места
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
} from '@shared';
