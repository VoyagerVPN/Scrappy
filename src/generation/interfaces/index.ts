/**
 * Реэкспорт всех интерфейсов модуля генерации
 */

// Типы из types.ts
export type {
  TransformResult,
  SanitizationResult,
} from '../types';

// Интерфейсы
export type { IHtmlTransformer } from './IHtmlTransformer';
export type { ISanitizer } from './ISanitizer';
export type { IComponentBuilder } from './IComponentBuilder';
export type { IProjectBundler } from './IProjectBundler';
