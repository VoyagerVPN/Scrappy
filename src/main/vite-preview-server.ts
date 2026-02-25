/**
 * Vite Preview Server - сервер для предпросмотра React компонентов
 *
 * Использует Vite dev server для компиляции .tsx файлов на лету.
 * Автоматически устанавливает npm зависимости при отсутствии node_modules.
 *
 * SOLID: Single Responsibility - только запуск/остановка Vite сервера
 */

import { createServer, type ViteDevServer } from 'vite';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { spawn } from 'child_process';
import type { ILogger } from '@core/interfaces/ILogger';

export interface VitePreviewServerResult {
  url: string;
  port: number;
}

export interface VitePreviewServerOptions {
  logger?: ILogger | undefined;
}

/**
 * Vite-based React Preview Server
 *
 * Особенности:
 * - Компиляция .tsx файлов на лету
 * - HMR через WebSocket
 * - Автоматическая установка npm зависимостей
 * - Изоляция через iframe sandbox
 */
export class VitePreviewServer {
  private server: ViteDevServer | null = null;
  private port: number = 0;
  private readonly logger: ILogger | undefined;

  constructor(options: VitePreviewServerOptions = {}) {
    this.logger = options.logger;
  }

  /**
   * Проверяет, является ли проект React/Vite проектом
   */
  private isReactProject(outputDir: string): boolean {
    const srcMainTsx = join(outputDir, 'src', 'main.tsx');
    const srcAppTsx = join(outputDir, 'src', 'App.tsx');
    const viteConfig = join(outputDir, 'vite.config.ts');
    const viteConfigJs = join(outputDir, 'vite.config.js');

    // Должен быть хотя бы main.tsx или App.tsx
    const hasReactEntry = existsSync(srcMainTsx) || existsSync(srcAppTsx);
    const hasViteConfig = existsSync(viteConfig) || existsSync(viteConfigJs);

    // Проверяем index.html - должен ссылаться на TSX
    const indexHtmlPath = join(outputDir, 'index.html');
    let indexHasTsx = false;
    if (existsSync(indexHtmlPath)) {
      try {
        const indexContent = readFileSync(indexHtmlPath, 'utf-8');
        indexHasTsx = indexContent.includes('.tsx') || indexContent.includes('src/main');
      } catch {
        // Ignore
      }
    }

    return hasReactEntry || (hasViteConfig && indexHasTsx);
  }

  /**
   * Проверяет наличие node_modules и устанавливает зависимости если нужно
   */
  private async ensureDependencies(outputDir: string): Promise<void> {
    const nodeModulesPath = join(outputDir, 'node_modules');
    const packageJsonPath = join(outputDir, 'package.json');

    if (existsSync(nodeModulesPath)) {
      this.logger?.debug?.('node_modules already exists, skipping install');
      return;
    }

    if (!existsSync(packageJsonPath)) {
      this.logger?.debug?.('No package.json found, skipping install');
      return;
    }

    this.logger?.info('Installing npm dependencies for preview...');

    await new Promise<void>((resolve, reject) => {
      const npmProcess = spawn('npm', ['install', '--legacy-peer-deps', '--no-audit', '--no-fund'], {
        cwd: outputDir,
        shell: true,
        stdio: 'pipe',
      });

      let stderr = '';

      npmProcess.stderr?.on('data', (data) => {
        stderr += data.toString();
      });

      npmProcess.on('close', (code) => {
        if (code === 0) {
          this.logger?.info('npm install completed successfully');
          resolve();
        } else {
          this.logger?.error(`npm install failed with code ${code}: ${stderr}`);
          reject(new Error(`npm install failed: ${stderr}`));
        }
      });

      npmProcess.on('error', (err) => {
        this.logger?.error('Failed to run npm install', err);
        reject(err);
      });
    });
  }

  /**
   * Запускает Vite dev server для указанной директории
   * Возвращает null если проект не является React проектом
   */
  async start(outputDir: string): Promise<VitePreviewServerResult> {
    if (this.server) {
      await this.stop();
    }

    this.logger?.info(`Starting VitePreviewServer for: ${outputDir}`);

    // Проверяем что это React проект
    if (!this.isReactProject(outputDir)) {
      this.logger?.warn('Not a React/Vite project, VitePreviewServer cannot serve this');
      throw new Error('Not a React/Vite project. Use static preview mode instead.');
    }

    try {
      // Устанавливаем зависимости если нужно
      await this.ensureDependencies(outputDir);

      // ВАЖНО: НЕ добавляем plugins здесь!
      // Vite автоматически загрузит plugins из vite.config.ts проекта.
      // Добавление react() здесь вызовет дублирование React Refresh.
      this.server = await createServer({
        root: outputDir,
        // plugins: [] - НЕ добавляем, используем конфиг проекта
        server: {
          port: 0,
          host: 'localhost',
          strictPort: false,
          hmr: true,
          cors: true,
        },
        build: {
          sourcemap: true,
          minify: false,
        },
        clearScreen: false,
      });

      await this.server.listen();

      const address = this.server.httpServer?.address();
      if (address && typeof address === 'object') {
        this.port = address.port;
      }

      const url = `http://localhost:${this.port}`;
      this.logger?.info(`VitePreviewServer started at ${url}`);

      return { url, port: this.port };
    } catch (error) {
      this.logger?.error('Failed to start VitePreviewServer', error instanceof Error ? error : undefined);
      throw error;
    }
  }

  /**
   * Останавливает Vite сервер
   */
  async stop(): Promise<void> {
    if (!this.server) {
      return;
    }

    this.logger?.info('Stopping VitePreviewServer...');

    return new Promise((resolve, reject) => {
      this.server!.close().then(() => {
        this.server = null;
        this.port = 0;
        this.logger?.info('VitePreviewServer stopped');
        resolve();
      }).catch((error) => {
        this.logger?.error('Error stopping VitePreviewServer', error);
        reject(error);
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
   * Возвращает WebSocket URL для HMR
   */
  getHmrUrl(): string | null {
    if (!this.server || this.port === 0) {
      return null;
    }
    return `ws://localhost:${this.port}`;
  }

  /**
   * Проверяет, запущен ли сервер
   */
  isRunning(): boolean {
    return this.server !== null;
  }

  /**
   * Отправляет команду обновления всем подключённым клиентам HMR
   */
  async sendHmrUpdate(file: string): Promise<void> {
    if (!this.server) {
      return;
    }

    this.server.ws.send({
      type: 'full-reload',
      path: file,
    });
  }
}
