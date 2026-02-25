/**
 * Static Handler Module
 *
 * SOLID: Dependency Inversion - потребители импортируют интерфейс, не реализацию
 *
 * Текущая реализация: sirv (production-grade)
 * Альтернатива: NativeStaticHandler (встроенный)
 *
 * Пример использования:
 * ```ts
 * import { createStaticHandler } from './servers/static';
 *
 * const handler = createStaticHandler('/path/to/root', { dev: true });
 * http.createServer(handler).listen(3000);
 * ```
 */

export type {
  StaticHandlerOptions,
  StaticHandlerLogger,
  FileStats,
  HttpRequestHandler,
  IStaticHandlerFactory,
} from './types';

// Экспортируем обе реализации для гибкости
export { NativeStaticHandler, nativeStaticHandler } from './NativeStaticHandler';
export { SirvStaticHandler, sirvStaticHandler } from './SirvStaticHandler';

// Используем sirv как основную реализацию (более надёжная)
import { sirvStaticHandler } from './SirvStaticHandler';
import type { StaticHandlerOptions, HttpRequestHandler } from './types';

/**
 * Создаёт HTTP handler для отдачи статических файлов
 *
 * Текущая реализация: sirv
 *
 * @param root - корневая директория для статических файлов
 * @param options - опции конфигурации
 * @returns HTTP request handler
 */
export function createStaticHandler(
  root: string,
  options?: StaticHandlerOptions
): HttpRequestHandler {
  return sirvStaticHandler.create(root, options);
}
