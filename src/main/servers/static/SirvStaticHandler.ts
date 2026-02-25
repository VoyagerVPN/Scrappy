/**
 * Sirv Static Handler
 *
 * Адаптер для sirv - production-grade static file server.
 * Используется как более надёжная альтернатива NativeStaticHandler.
 *
 * SOLID: Implements IStaticHandlerFactory interface
 */

import sirv from 'sirv';
import type { IncomingMessage, ServerResponse } from 'http';
import type { StaticHandlerOptions, HttpRequestHandler } from './types';

/**
 * Sirv Static Handler Factory
 *
 * Создаёт HTTP handler для отдачи статических файлов используя sirv.
 */
export class SirvStaticHandler {
  /**
   * Создаёт handler для обслуживания статических файлов
   */
  create(root: string, options: StaticHandlerOptions = {}): HttpRequestHandler {
    const sirvHandler = sirv(root, {
      dev: options.dev ?? false,
      etag: options.etag ?? true,
      maxAge: options.maxAge ?? 31536000,
      single: true, // SPA mode - fallback to index.html
      extensions: ['html', 'htm'],
      ignores: false,
      dotfiles: true,
      onNoMatch: (req: IncomingMessage, res: ServerResponse) => {
        // Если файл не найден - возвращаем 404
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Not Found');
        options.logger?.debug?.(`404: ${req.url}`);
      },
    });

    // Оборачиваем sirv handler для добавления кастомных headers
    return (req: IncomingMessage, res: ServerResponse) => {
      // Добавляем CORS header
      res.setHeader('Access-Control-Allow-Origin', '*');

      // Добавляем Service-Worker-Allowed для JS файлов
      const url = req.url?.split('?')[0] || '';
      if (url.endsWith('.js') || url.endsWith('.mjs')) {
        res.setHeader('Service-Worker-Allowed', '/');
      }

      // Вызываем sirv handler
      sirvHandler(req, res);
    };
  }
}

/**
 * Factory instance для удобного использования
 */
export const sirvStaticHandler = new SirvStaticHandler();
