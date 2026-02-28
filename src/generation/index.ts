/**
 * Модуль генерации React компонентов
 *
 * Архитектура: Transform → Build → Output
 *
 * SOLID:
 * - SRP: Каждый класс отвечает за одну задачу
 * - OCP: Расширение через интерфейсы
 * - LSP: Все реализации заменяемы
 * - ISP: Минимальные интерфейсы
 * - DIP: Зависимости через абстракции
 */

// Types
export type {
  TransformResult,
  ImportStatement,
  PropDefinition,
  ComponentDefinition,
  ProjectManifest,
  ProjectBundle,
  SanitizationResult,
  ExtractedEvent,
  GenerationOptions,
  DetectedComponent,
  DesignTokens,
} from './types';

// Interfaces
export type {
  IHtmlTransformer,
  ISanitizer,
  IComponentBuilder,
  IProjectBundler,
} from './interfaces';

// Security
export { HtmlSanitizer } from './security/HtmlSanitizer';

// Transformers
export { HtmlToJsxConverter } from './transformers/HtmlToJsxConverter';
export { SvgToJsxTransformer } from './transformers/SvgToJsxTransformer';
export { StyleToObjectConverter } from './transformers/StyleToObjectConverter';
export { EventHandlerExtractor } from './transformers/EventHandlerExtractor';

// Parsers
export { DomSectionSplitter } from './parsers/DomSectionSplitter';

// Builders
export { ComponentCodeBuilder } from './builders/ComponentCodeBuilder';
export { ImportResolver } from './builders/ImportResolver';

// Bundlers
export { ProjectBundler } from './bundlers/ProjectBundler';
