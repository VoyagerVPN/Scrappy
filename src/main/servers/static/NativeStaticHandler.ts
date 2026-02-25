/**
 * Native Static Handler
 *
 * Улучшенная реализация static file server с поддержкой:
 * - Range requests (для видео/аудио)
 * - Cache-Control header
 * - Last-Modified + If-Modified-Since
 * - ETag + If-None-Match
 * - Gzip/Brotli detection (без сжатия, только headers)
 *
 * SOLID: Single Responsibility - только отдача статических файлов
 * SOLID: Open/Closed - можно заменить на sirv через интерфейс
 */

import { createReadStream, statSync, existsSync } from 'fs';
import { join, extname, normalize } from 'path';
import type { IncomingMessage, ServerResponse } from 'http';
import type {
  StaticHandlerOptions,
  HttpRequestHandler,
  FileStats,
  StaticHandlerLogger,
} from './types';

/**
 * MIME типы для статических файлов
 * Расширенный список по сравнению с оригиналом
 */
const MIME_TYPES: Record<string, string> = {
  // HTML/Text
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jsonld': 'application/ld+json; charset=utf-8',

  // JavaScript
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.map': 'application/json; charset=utf-8',

  // TypeScript (для dev)
  '.ts': 'application/typescript; charset=utf-8',
  '.tsx': 'application/typescript; charset=utf-8',

  // Images
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.tiff': 'image/tiff',
  '.tif': 'image/tiff',

  // Fonts
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',

  // Media
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',

  // Documents
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',

  // Archives
  '.zip': 'application/zip',
  '.gz': 'application/gzip',
  '.tar': 'application/x-tar',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',

  // WebAssembly
  '.wasm': 'application/wasm',

  // Manifests
  '.webmanifest': 'application/manifest+json',
  '.appcache': 'text/cache-manifest',

  // Other
  '.md': 'text/markdown; charset=utf-8',
  '.yaml': 'text/yaml; charset=utf-8',
  '.yml': 'text/yaml; charset=utf-8',
};

/**
 * Расширения файлов, которые должны кэшироваться агрессивно (immutable)
 */
const IMMUTABLE_EXTENSIONS = new Set([
  '.js', '.mjs', '.css', '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.avif', '.ico',
  '.mp4', '.webm', '.mp3', '.wasm',
]);

/**
 * Расширения для медиа файлов (нужен Range support)
 */
const MEDIA_EXTENSIONS = new Set([
  '.mp4', '.webm', '.ogg', '.mp3', '.wav', '.flac', '.m4a', '.m4v', '.mov', '.avi',
]);

/**
 * Дефолтные опции
 */
const DEFAULT_OPTIONS: Required<Omit<StaticHandlerOptions, 'logger' | 'setHeaders'>> & {
  logger: StaticHandlerLogger | undefined;
  setHeaders: StaticHandlerOptions['setHeaders'];
} = {
  dev: false,
  etag: true,
  lastModified: true,
  range: true,
  maxAge: 31536000, // 1 год для production
  logger: undefined,
  setHeaders: undefined,
};

/**
 * Native Static Handler Factory
 *
 * Создаёт HTTP handler для отдачи статических файлов.
 * Реализует интерфейс IStaticHandlerFactory.
 */
export class NativeStaticHandler {
  /**
   * Создаёт handler для обслуживания статических файлов
   */
  create(root: string, options: StaticHandlerOptions = {}): HttpRequestHandler {
    const opts = { ...DEFAULT_OPTIONS, ...options };

    return (req: IncomingMessage, res: ServerResponse): void => {
      this.handleRequest(req, res, root, opts);
    };
  }

  /**
   * Обрабатывает входящий HTTP запрос
   */
  private handleRequest(
    req: IncomingMessage,
    res: ServerResponse,
    root: string,
    opts: typeof DEFAULT_OPTIONS
  ): void {
    const url = req.url?.split('?')[0] || '/';

    // Безопасность: защита от directory traversal
    let pathname = normalize(url);
    if (pathname.startsWith('..') || pathname.startsWith('/..')) {
      this.sendError(res, 403, 'Forbidden');
      return;
    }

    // Определяем путь к файлу
    let filePath = join(root, pathname);

    // Если путь заканчивается на /, добавляем index.html
    if (pathname.endsWith('/')) {
      filePath = join(filePath, 'index.html');
    }

    // Проверяем существование файла
    if (!existsSync(filePath)) {
      // SPA fallback: возвращаем index.html для маршрутов без расширения
      const indexHtmlPath = join(root, 'index.html');
      if (existsSync(indexHtmlPath) && !this.hasExtension(pathname)) {
        filePath = indexHtmlPath;
      } else {
        this.sendError(res, 404, 'Not Found');
        opts.logger?.debug?.(`404: ${pathname}`);
        return;
      }
    }

    try {
      const nodeStat = statSync(filePath);

      // Если это директория, ищем index.html
      if (nodeStat.isDirectory()) {
        filePath = join(filePath, 'index.html');
        if (!existsSync(filePath)) {
          this.sendError(res, 404, 'Not Found');
          return;
        }
      }

      const stat: FileStats = {
        size: nodeStat.size,
        mtime: nodeStat.mtime,
        isFile: nodeStat.isFile(),
        isDirectory: nodeStat.isDirectory(),
      };

      // Определяем Content-Type
      const ext = extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';

      // Устанавливаем базовые заголовки
      res.setHeader('Content-Type', contentType);
      res.setHeader('Access-Control-Allow-Origin', '*');

      // Last-Modified + If-Modified-Since
      if (opts.lastModified) {
        const lastModified = stat.mtime.toUTCString();
        res.setHeader('Last-Modified', lastModified);

        const ifModifiedSince = req.headers['if-modified-since'];
        if (ifModifiedSince === lastModified) {
          res.statusCode = 304;
          res.end();
          opts.logger?.debug?.(`304 (If-Modified-Since): ${pathname}`);
          return;
        }
      }

      // ETag + If-None-Match
      if (opts.etag) {
        const fileETag = this.generateETag(stat);
        res.setHeader('ETag', fileETag);

        const clientETag = req.headers['if-none-match'];
        if (clientETag === fileETag) {
          res.statusCode = 304;
          res.end();
          opts.logger?.debug?.(`304 (ETag): ${pathname}`);
          return;
        }
      }

      // Cache-Control
      this.setCacheControl(res, ext, opts);

      // Service-Worker-Allowed для JS файлов
      if (ext === '.js' || ext === '.mjs') {
        res.setHeader('Service-Worker-Allowed', '/');
      }

      // Range support для медиа файлов
      if (opts.range && MEDIA_EXTENSIONS.has(ext) && req.headers.range) {
        this.handleRangeRequest(req, res, filePath, stat);
        return;
      }

      // Вызываем кастомный setHeaders если есть
      if (opts.setHeaders) {
        opts.setHeaders(res, pathname, stat);
      }

      // Обычная отдача файла
      res.setHeader('Content-Length', stat.size);
      res.statusCode = 200;

      opts.logger?.debug?.(`200: ${pathname} (${stat.size} bytes)`);

      createReadStream(filePath).pipe(res);

    } catch (error) {
      this.sendError(res, 500, 'Internal Server Error');
      const errorMeta = error instanceof Error
        ? { message: error.message, name: error.name }
        : { error: String(error) };
      opts.logger?.error?.(`500: ${pathname}`, error instanceof Error ? error : undefined);
      opts.logger?.debug?.(`500: ${pathname}`, errorMeta);
    }
  }

  /**
   * Обрабатывает Range запрос для стриминга медиа
   */
  private handleRangeRequest(
    req: IncomingMessage,
    res: ServerResponse,
    filePath: string,
    stat: FileStats
  ): void {
    const range = req.headers.range;
    if (!range) {
      return;
    }

    // Парсим Range header: "bytes=start-end"
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0] ?? '0', 10);
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;

    // Валидация range
    if (start >= stat.size || end >= stat.size || start > end) {
      res.setHeader('Content-Range', `bytes */${stat.size}`);
      this.sendError(res, 416, 'Requested Range Not Satisfiable');
      return;
    }

    const chunkSize = end - start + 1;

    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
    res.setHeader('Content-Length', chunkSize);
    res.setHeader('Accept-Ranges', 'bytes');

    createReadStream(filePath, { start, end }).pipe(res);
  }

  /**
   * Устанавливает Cache-Control header
   */
  private setCacheControl(
    res: ServerResponse,
    ext: string,
    opts: typeof DEFAULT_OPTIONS
  ): void {
    if (opts.dev) {
      // В dev режиме - не кэшируем
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return;
    }

    if (opts.maxAge > 0 && IMMUTABLE_EXTENSIONS.has(ext)) {
      // Для immutable assets (js, css, fonts, images) - агрессивное кэширование
      res.setHeader('Cache-Control', `public, max-age=${opts.maxAge}, immutable`);
    } else if (opts.maxAge > 0) {
      // Для остальных файлов - обычное кэширование
      res.setHeader('Cache-Control', `public, max-age=${opts.maxAge}`);
    } else {
      // Кэширование отключено
      res.setHeader('Cache-Control', 'no-cache');
    }
  }

  /**
   * Генерирует ETag для файла
   */
  private generateETag(stat: FileStats): string {
    const mtime = stat.mtime.getTime().toString(16);
    const size = stat.size.toString(16);
    return `"${mtime}-${size}"`;
  }

  /**
   * Проверяет, есть ли расширение у пути (для SPA fallback)
   */
  private hasExtension(pathname: string): boolean {
    const lastSegment = pathname.split('/').pop() ?? '';
    // Если есть точка и после неё есть символы — считаем что это расширение
    const dotIndex = lastSegment.lastIndexOf('.');
    return dotIndex > 0 && dotIndex < lastSegment.length - 1;
  }

  /**
   * Отправляет ошибку
   */
  private sendError(res: ServerResponse, statusCode: number, message: string): void {
    res.statusCode = statusCode;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(message);
  }
}

/**
 * Factory instance для удобного использования
 */
export const nativeStaticHandler = new NativeStaticHandler();
