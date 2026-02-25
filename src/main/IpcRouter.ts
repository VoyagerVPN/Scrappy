/**
 * IPC Router
 *
 * SOLID: Single Responsibility Principle
 * Регистрирует и обрабатывает IPC каналы между main и renderer процессами.
 *
 * Поддерживаемые функции:
 * - Crawl (запуск/отмена)
 * - Preview (static/react)
 * - Projects management (list/convert/delete)
 * - Components scanning
 */

import { ipcMain, BrowserWindow } from 'electron';
import http from 'http';
import { CrawlerRunner } from '@core/CrawlerRunner';
import { PerformanceMonitor } from '@monitoring/PerformanceMonitor';
import { ProgressTracker } from './ProgressTracker';
import { createStaticHandler } from './servers/static';
import { ScrapedProjectsManager, type ScrapedProject, type ConversionResult, type ConversionOptions } from './ScrapedProjectsManager';
import { VitePreviewServer } from './vite-preview-server';
import { ComponentRegistry, type ComponentInfo } from './component-registry';
import type { ILogger, LogEvent } from '@core/interfaces/ILogger';
import type { CrawlResultWithOutput, PerformanceMetricsPayload, PreviewMode } from '@shared/ipc';
import { IPC_CHANNELS } from '@shared/ipc';
import type { PerformanceConfig } from '@core/types/config.types';
import { DEFAULT_PERFORMANCE_CONFIG } from '@core/types/config.types';
import { resolve, join } from 'path';

/**
 * Генерирует имя папки для вывода на основе URL и даты
 * Всегда возвращает АБСОЛЮТНЫЙ путь
 */
function generateOutputFolder(url: string): string {
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname.replace(/\./g, '-');
    const now = new Date();
    const dateStr = now.getDate() + '-' + now.getHours() + now.getMinutes();
    // Используем resolve для получения абсолютного пути
    return resolve(join(process.cwd(), 'scraped', `${hostname}-${dateStr}`));
  } catch {
    return resolve(join(process.cwd(), 'scraped', `unknown-${Date.now()}`));
  }
}

/**
 * Создаёт простой logger для PerformanceMonitor
 */
function createSimpleLogger(): ILogger {
  const self = {
    info: (msg: string, meta?: Record<string, unknown>) => console.log('[INFO] ' + msg, meta ?? ''),
    warn: (msg: string, meta?: Record<string, unknown>) => console.log('[WARN] ' + msg, meta ?? ''),
    error: (msg: string, err?: Error) => console.log('[ERROR] ' + msg, err?.message ?? ''),
    progress: () => {},
    on: () => self,
    off: () => self,
  };
  return self as ILogger;
}

/**
 * IPC Router
 *
 * Управляет регистрацией и обработкой IPC каналов.
 */
export class IpcRouter {
  private isCrawling = false;
  private previewServer: http.Server | null = null;
  
  // Lazy-initialized свойства (создаются при первом обращении)
  private _vitePreviewServer: VitePreviewServer | null = null;
  private _projectsManager: ScrapedProjectsManager | null = null;
  private _componentRegistry: ComponentRegistry | null = null;
  
  private performanceMonitor: PerformanceMonitor | null = null;
  private progressTracker: ProgressTracker;
  private readonly logger: ILogger;

  constructor(
    private readonly window: BrowserWindow,
    private readonly performanceConfig: PerformanceConfig = DEFAULT_PERFORMANCE_CONFIG,
  ) {
    this.progressTracker = new ProgressTracker();
    this.progressTracker.setWindow(window);
    this.logger = createSimpleLogger();
  }

  /**
   * Lazy getter для VitePreviewServer
   */
  private get vitePreviewServer(): VitePreviewServer {
    if (!this._vitePreviewServer) {
      this._vitePreviewServer = new VitePreviewServer({ logger: this.logger });
    }
    return this._vitePreviewServer;
  }

  /**
   * Lazy getter для ScrapedProjectsManager
   */
  private get projectsManager(): ScrapedProjectsManager {
    if (!this._projectsManager) {
      const scrapedDir = resolve(process.cwd(), 'scraped');
      this._projectsManager = new ScrapedProjectsManager(scrapedDir, this.logger);
    }
    return this._projectsManager;
  }

  /**
   * Lazy getter для ComponentRegistry
   */
  private get componentRegistry(): ComponentRegistry {
    if (!this._componentRegistry) {
      this._componentRegistry = new ComponentRegistry({ logger: this.logger });
    }
    return this._componentRegistry;
  }

  /**
   * Регистрирует все IPC handlers
   */
  register(): void {
    this.registerCrawlStart();
    this.registerCrawlCancel();
    this.registerPreviewStart();
    this.registerPreviewStop();
    this.registerProjectsList();
    this.registerProjectsConvert();
    this.registerProjectsDelete();
    this.registerListComponents();
  }

  /**
   * Обработчик запуска краулинга
   */
  private registerCrawlStart(): void {
    ipcMain.handle(IPC_CHANNELS.CRAWL_START, async (_event, payload) => {
      if (this.isCrawling) {
        throw new Error('Crawling is already in progress');
      }

      this.isCrawling = true;

      // Генерируем имя папки если не указано
      const outputDir = payload.output ?? generateOutputFolder(payload.url);

      // Сбрасываем прогресс
      this.progressTracker.reset();
      this.progressTracker.setStage('crawling');

      // Запускаем мониторинг производительности
      this.startPerformanceMonitoring();

      try {
        // Создаём runner
        const runner = new CrawlerRunner({
          url: payload.url,
          depth: payload.depth,
          output: outputDir,
        });

        // Подписываемся на log events
        const logger = runner.getLogger();
        const logHandler = (event: LogEvent) => this.progressTracker.handleLogEvent(event);
        logger.on('log', logHandler);

        // Запускаем краулинг
        const result: CrawlResultWithOutput = await runner.run();

        // Устанавливаем финальное состояние
        this.progressTracker.setComplete(result.pagesScraped, result.assetsDownloaded);

        // Отписываемся от events
        logger.off('log', logHandler);

        this.window.webContents.send(IPC_CHANNELS.CRAWL_COMPLETE, result);
        return result;
      } catch (error) {
        const errorPayload = {
          message: error instanceof Error ? error.message : 'Unknown error',
        };
        this.window.webContents.send(IPC_CHANNELS.CRAWL_ERROR, errorPayload);
        throw error;
      } finally {
        this.isCrawling = false;
        this.stopPerformanceMonitoring();
      }
    });
  }

  /**
   * Обработчик отмены краулинга
   */
  private registerCrawlCancel(): void {
    ipcMain.handle(IPC_CHANNELS.CRAWL_CANCEL, async () => {
      this.isCrawling = false;
      this.stopPerformanceMonitoring();
      this.window.webContents.send(IPC_CHANNELS.CRAWL_ERROR, {
        message: 'Crawling was cancelled',
        code: 'CANCELLED',
      });
    });
  }

  /**
   * Обработчик запуска preview сервера
   * Поддерживает два режима: static (по умолчанию) и react
   * 
   * При ошибке React preview автоматически fallback на static режим
   */
  private registerPreviewStart(): void {
    ipcMain.handle(IPC_CHANNELS.PREVIEW_START, async (_event, payload) => {
      const mode: PreviewMode = payload.mode ?? 'static';

      // React mode - используем Vite preview server с fallback на static
      if (mode === 'react') {
        // Останавливаем static сервер если запущен
        if (this.previewServer) {
          this.previewServer.close();
          this.previewServer = null;
        }

        // Останавливаем предыдущий Vite сервер
        if (this.vitePreviewServer.isRunning()) {
          await this.vitePreviewServer.stop();
        }

        // Сканируем компоненты перед запуском
        await this.componentRegistry.scanDirectory(payload.outputDir);

        try {
          const result = await this.vitePreviewServer.start(payload.outputDir);
          this.window.webContents.send(IPC_CHANNELS.PREVIEW_READY, result);
          return result;
        } catch (error) {
          // Fallback на static режим при ошибке React preview
          const errorMessage = error instanceof Error ? error.message : String(error);
          this.logger.warn('React preview failed, falling back to static:', { error: errorMessage });
          
          // Запускаем static preview
          return this.startStaticPreview(payload.outputDir);
        }
      }

      // Static mode (default)
      return this.startStaticPreview(payload.outputDir);
    });
  }

  /**
   * Запускает static preview сервер
   */
  private startStaticPreview(outputDir: string): Promise<{ url: string; port: number }> {
    if (this.vitePreviewServer.isRunning()) {
      this.vitePreviewServer.stop().catch(() => {});
    }

    if (this.previewServer) {
      this.previewServer.close();
      this.previewServer = null;
    }

    // Используем sirv для статического хостинга
    const handler = createStaticHandler(outputDir, {
      dev: true,
      etag: true,
      maxAge: 0, // Не кэшировать в dev режиме
      logger: this.logger,
    });

    this.previewServer = http.createServer(handler);

    return new Promise((resolve, reject) => {
      this.previewServer!.on('error', reject);
      
      this.previewServer!.listen(0, () => {
        const address = this.previewServer!.address();
        const port = typeof address === 'object' && address ? address.port : 0;
        const url = 'http://localhost:' + port;
        const result = { url, port };
        this.logger.info('Static preview started', { url, outputDir });
        this.window.webContents.send(IPC_CHANNELS.PREVIEW_READY, result);
        resolve(result);
      });
    });
  }

  /**
   * Обработчик остановки preview сервера
   */
  private registerPreviewStop(): void {
    ipcMain.handle(IPC_CHANNELS.PREVIEW_STOP, async () => {
      if (this.previewServer) {
        this.previewServer.close();
        this.previewServer = null;
      }
      if (this.vitePreviewServer.isRunning()) {
        await this.vitePreviewServer.stop();
      }
    });
  }

  /**
   * Обработчик списка проектов
   */
  private registerProjectsList(): void {
    ipcMain.handle('projects:list', async (): Promise<ScrapedProject[]> => {
      return this.projectsManager.listProjects();
    });
  }

  /**
   * Обработчик конвертации проекта в React
   */
  private registerProjectsConvert(): void {
    ipcMain.handle(
      'projects:convert',
      async (_event, projectId: string, options?: ConversionOptions): Promise<ConversionResult> => {
        return this.projectsManager.convertToReact(projectId, options);
      },
    );
  }

  /**
   * Обработчик удаления проекта
   */
  private registerProjectsDelete(): void {
    ipcMain.handle('projects:delete', async (_event, projectId: string): Promise<boolean> => {
      return this.projectsManager.deleteProject(projectId);
    });
  }

  /**
   * Обработчик сканирования компонентов
   */
  private registerListComponents(): void {
    ipcMain.handle('preview:list-components', async (_event, outputDir: string): Promise<ComponentInfo[]> => {
      return this.componentRegistry.scanDirectory(outputDir);
    });
  }

  /**
   * Запускает мониторинг производительности
   */
  private startPerformanceMonitoring(): void {
    if (this.performanceMonitor) return;

    this.performanceMonitor = new PerformanceMonitor(createSimpleLogger(), {
      enabled: true,
      sampleIntervalMs: this.performanceConfig.sampleIntervalMs,
      cpuWarningThreshold: this.performanceConfig.cpuWarningThreshold,
      cpuCriticalThreshold: this.performanceConfig.cpuCriticalThreshold,
      memoryWarningMb: this.performanceConfig.memoryWarningMb,
      enableBrowserMonitoring: true,
    });

    this.performanceMonitor.on('metrics', (snapshot) => {
      const browserPayload = snapshot.browsers ? {
        processes: snapshot.browsers.processes.map((p: { pid: number; cpu: number; memory: number; name: string }) => ({
          pid: p.pid,
          cpu: p.cpu,
          memory: p.memory,
          name: p.name,
        })),
        totalCpu: snapshot.browsers.totalCpu,
        totalMemory: snapshot.browsers.totalMemory,
        processCount: snapshot.browsers.processCount,
      } : undefined;

      const payload: PerformanceMetricsPayload = {
        cpu: snapshot.cpu.process,
        memory: snapshot.memory.heapUsed,
        memoryTotal: snapshot.memory.heapTotal,
        eventLoopDelay: snapshot.eventLoop.delay,
        timestamp: Date.now(),
        ...(browserPayload ? { browsers: browserPayload } : {}),
      };
      this.window.webContents.send(IPC_CHANNELS.PERFORMANCE_METRICS, payload);
    });

    this.performanceMonitor.start();
  }

  /**
   * Останавливает мониторинг производительности
   */
  private stopPerformanceMonitoring(): void {
    if (this.performanceMonitor) {
      this.performanceMonitor.stop();
      this.performanceMonitor = null;
    }
  }

  /**
   * Останавливает preview сервер
   */
  stopPreviewServer(): void {
    if (this.previewServer) {
      this.previewServer.close();
      this.previewServer = null;
    }
    // VitePreviewServer не нужно останавливать синхронно
    // Он будет остановлен через IPC при закрытии окна
  }
}

/**
 * Регистрирует IPC handlers
 *
 * @deprecated Используйте IpcRouter класс
 */
export function registerIpcHandlers(window: BrowserWindow): void {
  const router = new IpcRouter(window);
  router.register();
}
