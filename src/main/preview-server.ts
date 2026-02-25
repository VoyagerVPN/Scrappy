/**
 * Preview Server - статический HTTP сервер для предпросмотра результатов
 *
 * Использует собственный static-handler для отдачи статических файлов.
 * Автоматически детектит React/Vite проекты и билдит их.
 * SOLID: Single Responsibility - только запуск/остановка сервера.
 */

import http from 'http';
import type { AddressInfo } from 'net';
import { existsSync } from 'fs';
import { join } from 'path';
import { spawn } from 'child_process';
import { createStaticHandler } from './servers/static';
import type { ILogger } from '@core/interfaces/ILogger';

export interface PreviewServerResult {
  url: string;
  port: number;
}

export interface PreviewServerOptions {
  logger?: ILogger | undefined;
  dev?: boolean;
}

interface ProjectInfo {
  isViteProject: boolean;
  hasReact: boolean;
  needsBuild: boolean;
  distPath: string | null;
}

/**
 * Сервер предпросмотра для отдачи статических файлов
 */
export class PreviewServer {
  private server: http.Server | null = null;
  private port: number = 0;
  private readonly logger: ILogger | undefined;
  private readonly dev: boolean;

  constructor(options: PreviewServerOptions = {}) {
    this.logger = options.logger;
    this.dev = options.dev ?? false;
  }

  /**
   * Анализирует проект и определяет тип
   */
  private analyzeProject(outputDir: string): ProjectInfo {
    const viteConfigPath = join(outputDir, 'vite.config.ts');
    const viteConfigJsPath = join(outputDir, 'vite.config.js');
    const packageJsonPath = join(outputDir, 'package.json');
    const distPath = join(outputDir, 'dist');
    const indexPath = join(outputDir, 'index.html');

    const isViteProject = existsSync(viteConfigPath) || existsSync(viteConfigJsPath);

    let hasReact = false;
    if (existsSync(packageJsonPath)) {
      try {
        const packageJson = require(packageJsonPath);
        const deps = { ...packageJson.dependencies, ...packageJson.devDependencies };
        hasReact = !!(deps['react'] || deps['@types/react']);
      } catch {
        // Ignore parse errors
      }
    }

    // Проверяем если index.html ссылается на TSX файлы
    let needsBuild = false;
    if (existsSync(indexPath)) {
      try {
        const indexContent = require('fs').readFileSync(indexPath, 'utf-8');
        needsBuild = indexContent.includes('.tsx') || indexContent.includes('src/main.tsx');
      } catch {
        // Ignore read errors
      }
    }

    return {
      isViteProject,
      hasReact,
      needsBuild: (isViteProject && hasReact) || needsBuild,
      distPath: existsSync(distPath) ? distPath : null,
    };
  }

  /**
   * Устанавливает зависимости если нужно
   */
  private async ensureDependencies(outputDir: string): Promise<void> {
    const nodeModulesPath = join(outputDir, 'node_modules');
    const packageJsonPath = join(outputDir, 'package.json');

    if (existsSync(nodeModulesPath)) {
      return;
    }

    if (!existsSync(packageJsonPath)) {
      return;
    }

    this.logger?.info('Installing npm dependencies...');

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
          this.logger?.info('npm install completed');
          resolve();
        } else {
          this.logger?.error(`npm install failed: ${stderr}`);
          reject(new Error(`npm install failed: ${stderr}`));
        }
      });

      npmProcess.on('error', (err) => {
        reject(err);
      });
    });
  }

  /**
   * Билдит Vite проект если нужно
   */
  private async buildIfNeeded(outputDir: string): Promise<string> {
    const projectInfo = this.analyzeProject(outputDir);

    if (!projectInfo.needsBuild) {
      this.logger?.debug?.('Project does not need build, serving as static');
      return outputDir;
    }

    this.logger?.info('Detected Vite/React project, building...');

    // Устанавливаем зависимости
    await this.ensureDependencies(outputDir);

    // Проверяем есть уже dist
    const distPath = join(outputDir, 'dist');
    if (existsSync(distPath)) {
      // Проверяем есть ли index.html в dist
      const distIndexPath = join(distPath, 'index.html');
      if (existsSync(distIndexPath)) {
        this.logger?.info('Using existing dist folder');
        return distPath;
      }
    }

    // Запускаем build
    this.logger?.info('Running vite build...');

    await new Promise<void>((resolve, _reject) => {
      const buildProcess = spawn('npm', ['run', 'build'], {
        cwd: outputDir,
        shell: true,
        stdio: 'pipe',
      });

      let stderr = '';
      let stdout = '';

      buildProcess.stdout?.on('data', (data) => {
        stdout += data.toString();
      });

      buildProcess.stderr?.on('data', (data) => {
        stderr += data.toString();
      });

      buildProcess.on('close', (code) => {
        if (code === 0) {
          this.logger?.info('Vite build completed');
          resolve();
        } else {
          this.logger?.error(`Vite build failed: ${stderr}`);
          // Не reject - попробуем отдать исходники
          resolve();
        }
      });

      buildProcess.on('error', (err) => {
        this.logger?.error('Build process error', err);
        resolve();
      });
    });

    // Проверяем результат
    if (existsSync(distPath) && existsSync(join(distPath, 'index.html'))) {
      this.logger?.info('Serving built project from dist/');
      return distPath;
    }

    // Fallback - отдаём исходники
    this.logger?.warn('Build not available, serving source files (preview may not work)');
    return outputDir;
  }

  /**
   * Запускает сервер на случайном свободном порту
   */
  async start(outputDir: string): Promise<PreviewServerResult> {
    if (this.server) {
      await this.stop();
    }

    // Билдим проект если нужно
    const serveDir = await this.buildIfNeeded(outputDir);

    this.logger?.info(`PreviewServer serving: ${serveDir}`);

    const handler = createStaticHandler(serveDir, {
      dev: this.dev,
      etag: true,
      maxAge: this.dev ? 0 : 31536000,
      logger: this.logger,
    });

    this.server = http.createServer(handler);

    return new Promise((resolve, reject) => {
      this.server!.on('error', reject);

      this.server!.listen(0, () => {
        const address = this.server!.address() as AddressInfo;
        this.port = address.port;
        const url = `http://localhost:${this.port}`;

        this.logger?.info(`PreviewServer started at ${url}`);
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
          this.logger?.info('PreviewServer stopped');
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
}
