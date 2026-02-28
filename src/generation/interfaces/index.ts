/**
 * @deprecated Используйте импорт из '@shared' или '@shared/interfaces'
 *
 * Этот файл оставлен для обратной совместимости.
 * Все интерфейсы теперь находятся в src/shared/interfaces/
 */

// Re-export из единого места
export type {
  TransformResult,
  SanitizationResult,
  IHtmlTransformer,
  ISanitizer,
  IComponentBuilder,
  IProjectBundler,
  ISectionSplitter,
  HtmlSection,
  SplitOptions,
} from '@shared';
