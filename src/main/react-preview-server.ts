/**
 * React Preview Server - сервер для предпросмотра React компонентов
 *
 * SOLID: Single Responsibility - только запуск/остановка React preview.
 * TODO: Интеграция с Vite/ESBuild для компиляции .tsx файлов
 */

import http from 'http';
import type { AddressInfo } from 'net';
import type { ILogger } from '@core/interfaces/ILogger';

export interface ReactPreviewServerResult {
  url: string;
  port: number;
}

export interface ReactPreviewServerOptions {
  logger?: ILogger | undefined;
  dev?: boolean;
}

/**
 * Сервер предпросмотра React компонентов
 *
 * В текущей реализации - заглушка, возвращающая placeholder HTML.
 * Планируется интеграция с Vite для live-компиляции .tsx файлов.
 */
export class ReactPreviewServer {
  private server: http.Server | null = null;
  private port: number = 0;
  private readonly logger: ILogger | undefined;

  constructor(options: ReactPreviewServerOptions = {}) {
    this.logger = options.logger;
  }

  /**
   * Запускает сервер на случайном свободном порту
   */
  async start(outputDir: string): Promise<ReactPreviewServerResult> {
    if (this.server) {
      await this.stop();
    }

    this.server = http.createServer((req, res) => {
      const url = req.url?.split('?')[0] || '/';

      this.logger?.debug?.(`ReactPreviewServer request: ${url}`);

      // Placeholder HTML для React preview
      const html = this.generatePlaceholderHtml(outputDir);

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.statusCode = 200;
      res.end(html);
    });

    return new Promise((resolve, reject) => {
      this.server!.on('error', reject);

      this.server!.listen(0, () => {
        const address = this.server!.address() as AddressInfo;
        this.port = address.port;
        const url = `http://localhost:${this.port}`;

        this.logger?.info(`ReactPreviewServer started at ${url}`);
        resolve({ url, port: this.port });
      });
    });
  }

  /**
   * Останавливает сервер
   */
  async stop(): Promise<void> {
    if (!this.server) {
      return;
    }

    return new Promise((resolve, reject) => {
      this.server!.close((error) => {
        if (error) {
          reject(error);
        } else {
          this.server = null;
          this.port = 0;
          this.logger?.info('ReactPreviewServer stopped');
          resolve();
        }
      });
    });
  }

  /**
   * Возвращает текущий URL сервера
   */
  getUrl(): string | null {
    if (!this.server || this.port === 0) {
      return null;
    }
    return `http://localhost:${this.port}`;
  }

  /**
   * Проверяет, запущен ли сервер
   */
  isRunning(): boolean {
    return this.server !== null;
  }

  /**
   * Генерирует placeholder HTML для React preview
   */
  private generatePlaceholderHtml(outputDir: string): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>React Preview - Srappy</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
    }
    .container {
      text-align: center;
      padding: 40px;
      background: rgba(255,255,255,0.05);
      border-radius: 20px;
      border: 1px solid rgba(255,255,255,0.1);
      max-width: 600px;
    }
    h1 {
      font-size: 2rem;
      margin-bottom: 1rem;
      background: linear-gradient(90deg, #61dafb, #21a0c4);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    .icon {
      width: 80px;
      height: 80px;
      margin: 0 auto 20px;
      animation: spin 20s linear infinite;
    }
    @keyframes spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    p {
      color: #888;
      margin-bottom: 1rem;
      line-height: 1.6;
    }
    .status {
      display: inline-block;
      padding: 8px 16px;
      background: rgba(97, 218, 251, 0.1);
      border: 1px solid rgba(97, 218, 251, 0.3);
      border-radius: 8px;
      color: #61dafb;
      font-size: 0.875rem;
      margin-top: 10px;
    }
    .path {
      font-family: monospace;
      background: rgba(0,0,0,0.3);
      padding: 8px 12px;
      border-radius: 6px;
      margin-top: 15px;
      font-size: 0.75rem;
      color: #aaa;
      word-break: break-all;
    }
  </style>
</head>
<body>
  <div class="container">
    <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="#61dafb" stroke-width="1">
      <circle cx="12" cy="12" r="2" />
      <ellipse cx="12" cy="12" rx="10" ry="4" />
      <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)" />
      <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)" />
    </svg>
    <h1>React Preview</h1>
    <p>
      React component preview is not yet implemented.
      This feature will compile generated .tsx components
      and display them in an interactive preview.
    </p>
    <div class="status">Coming Soon</div>
    <div class="path">${outputDir}</div>
  </div>
</body>
</html>`;
  }
}
