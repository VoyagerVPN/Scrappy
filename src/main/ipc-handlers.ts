/**
 * IPC Handlers - обработчики IPC запросов от renderer
 *
 * SOLID: Single Responsibility - каждый handler отвечает за свою команду.
 * DRY: переиспользование существующего DI контейнера.
 */

import { ipcMain, type BrowserWindow } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc';
import type {
  CrawlStartPayload,
  CrawlProgressPayload,
  CrawlErrorPayload,
  PreviewStartPayload,
  CrawlResultWithOutput,
} from '@shared/ipc';
import { createConfig } from '@services/ConfigFactory';
import { createContainer } from '@di/container';
import { PreviewServer } from './preview-server';
import { VitePreviewServer } from './vite-preview-server';
import { ComponentRegistry, type ComponentInfo } from './component-registry';

/**
 * Менеджер IPC handlers
 */
export class IpcHandlerManager {
  private staticPreviewServer: PreviewServer;
  private vitePreviewServer: VitePreviewServer;
  private componentRegistry: ComponentRegistry;
  private mainWindow: BrowserWindow;
  private isCrawling: boolean = false;

  constructor(mainWindow: BrowserWindow) {
    this.staticPreviewServer = new PreviewServer();
    this.vitePreviewServer = new VitePreviewServer();
    this.componentRegistry = new ComponentRegistry();
    this.mainWindow = mainWindow;
  }

  /**
   * Регистрирует все IPC handlers
   */
  register(): void {
    ipcMain.handle(IPC_CHANNELS.CRAWL_START, this.handleCrawlStart.bind(this));
    ipcMain.handle(IPC_CHANNELS.CRAWL_CANCEL, this.handleCrawlCancel.bind(this));
    ipcMain.handle(IPC_CHANNELS.PREVIEW_START, this.handlePreviewStart.bind(this));
    ipcMain.handle(IPC_CHANNELS.PREVIEW_STOP, this.handlePreviewStop.bind(this));
    ipcMain.handle('preview:list-components', this.handleListComponents.bind(this));
  }

  /**
   * Отменяет регистрацию всех handlers
   */
  unregister(): void {
    ipcMain.removeHandler(IPC_CHANNELS.CRAWL_START);
    ipcMain.removeHandler(IPC_CHANNELS.CRAWL_CANCEL);
    ipcMain.removeHandler(IPC_CHANNELS.PREVIEW_START);
    ipcMain.removeHandler(IPC_CHANNELS.PREVIEW_STOP);
    ipcMain.removeHandler('preview:list-components');
  }

  // ============================================================================
  // Crawler Handlers
  // ============================================================================

  private async handleCrawlStart(
    _event: unknown,
    payload: CrawlStartPayload,
  ): Promise<CrawlResultWithOutput> {
    if (this.isCrawling) {
      throw new Error('Crawling is already in progress');
    }

    this.isCrawling = true;
    const outputDir = payload.output ?? './scraped';

    try {
      const config = createConfig(payload.url, {
        depth: payload.depth,
        output: outputDir,
      });

      const container = createContainer(config);

      // Подписываемся на прогресс логгера
      const originalProgress = container.logger.progress.bind(container.logger);
      container.logger.progress = (current, total, message) => {
        this.sendProgress({
          current,
          total,
          message,
          percentage: total > 0 ? Math.round((current / total) * 100) : 0,
          stage: 'crawling',
        });
        return originalProgress(current, total, message);
      };

      // Запускаем краулинг
      const result = await container.orchestrator.crawl(payload.url, config.crawler);

      // Добавляем АБСОЛЮТНЫЙ outputDir в результат (из config, не из payload!)
      const resultWithOutput: CrawlResultWithOutput = {
        ...result,
        outputDir: config.output.directory,
      };

      // Отправляем событие завершения
      this.sendComplete(resultWithOutput);

      return resultWithOutput;
    } catch (error) {
      const errorPayload: CrawlErrorPayload = {
        message: error instanceof Error ? error.message : 'Unknown error',
      };
      this.sendError(errorPayload);
      throw error;
    } finally {
      this.isCrawling = false;
    }
  }

  private async handleCrawlCancel(): Promise<void> {
    if (!this.isCrawling) {
      return;
    }

    // TODO: Реализовать отмену через AbortController
    // Пока просто отправляем ошибку
    this.sendError({
      message: 'Crawling was cancelled',
      code: 'CANCELLED',
    });
  }

  // ============================================================================
  // Preview Handlers
  // ============================================================================

  private async handlePreviewStart(
    _event: unknown,
    payload: PreviewStartPayload,
  ) {
    const mode = payload.mode ?? 'static';

    if (mode === 'react') {
      // Останавливаем static сервер если запущен
      if (this.staticPreviewServer.isRunning()) {
        await this.staticPreviewServer.stop();
      }

      // Останавливаем предыдущий Vite сервер если есть
      if (this.vitePreviewServer.isRunning()) {
        await this.vitePreviewServer.stop();
      }

      // Сканируем компоненты перед запуском
      await this.componentRegistry.scanDirectory(payload.outputDir);

      try {
        const result = await this.vitePreviewServer.start(payload.outputDir);
        this.mainWindow.webContents.send(IPC_CHANNELS.PREVIEW_READY, result);
        return result;
      } catch (error) {
        // Если React режим не сработал, fallback на static
        console.warn('[IpcHandler] React preview failed, falling back to static:', error);
        
        const result = await this.staticPreviewServer.start(payload.outputDir);
        this.mainWindow.webContents.send(IPC_CHANNELS.PREVIEW_READY, result);
        return result;
      }
    }

    // Static mode (default)
    if (this.vitePreviewServer.isRunning()) {
      await this.vitePreviewServer.stop();
    }

    if (this.staticPreviewServer.isRunning()) {
      await this.staticPreviewServer.stop();
    }

    const result = await this.staticPreviewServer.start(payload.outputDir);
    this.mainWindow.webContents.send(IPC_CHANNELS.PREVIEW_READY, result);
    return result;
  }

  private async handlePreviewStop(): Promise<void> {
    if (this.staticPreviewServer.isRunning()) {
      await this.staticPreviewServer.stop();
    }
    if (this.vitePreviewServer.isRunning()) {
      await this.vitePreviewServer.stop();
    }
  }

  /**
   * Возвращает список найденных компонентов
   */
  private async handleListComponents(
    _event: unknown,
    outputDir: string,
  ): Promise<ComponentInfo[]> {
    return this.componentRegistry.scanDirectory(outputDir);
  }

  // ============================================================================
  // Helpers
  // ============================================================================

  private sendProgress(payload: CrawlProgressPayload): void {
    if (!this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(IPC_CHANNELS.CRAWL_PROGRESS, payload);
    }
  }

  private sendComplete(result: CrawlResultWithOutput): void {
    if (!this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(IPC_CHANNELS.CRAWL_COMPLETE, result);
    }
  }

  private sendError(error: CrawlErrorPayload): void {
    if (!this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(IPC_CHANNELS.CRAWL_ERROR, error);
    }
  }
}
