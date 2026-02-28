/**
 * @deprecated Используйте импорт из '@shared' или '@shared/interfaces'
 *
 * Этот файл оставлен для обратной совместимости.
 * Все интерфейсы теперь находятся в src/shared/interfaces/
 */

// Re-export из единого места
export type {
  ILogger,
  LogEvent,
  IAssetManager,
  IOutputWriter,
  IPageHandler,
  ICrawler,
  IResourceInterceptor,
  IMediaExtractor,
  MediaExtractionResult,
  IAnimationHandler,
  AnimationWaitResult,
  IRequestFilter,
  FilterableResourceType,
} from '@shared';
