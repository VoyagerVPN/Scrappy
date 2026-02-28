/**
 * Crawler Runner
 * 
 * Унифицированный запуск краулера для CLI и Electron.
 * Инкапсулирует создание DI контейнера и запуск оркестратора.
 * 
 * Использование:
 * ```typescript
 * const runner = new CrawlerRunner(config);
 * const result = await runner.run(url);
 * ```
 */

import type { AppConfig, CrawlerConfig } from '@core/types/config.types';
import type { CrawlResult } from '@core/types/crawler.types';
import type { Container } from '@di/container';
import { createContainer } from '@di/container';
import { createConfig, validateUrl } from '@services/ConfigFactory';

export interface CrawlerRunnerOptions {
  url: string;
  depth?: number;
  output?: string;
  strategy?: 'auto' | 'static' | 'spa';
}

export interface CrawlerRunnerResult extends CrawlResult {
  outputDir: string;
}

/**
 * Класс для запуска краулера
 * 
 * Предоставляет единый интерфейс для CLI и Electron.
 * Создаёт DI контейнер, конфигурацию и запускает оркестратор.
 * 
 * Graceful Shutdown:
 * - При SIGINT/SIGTERM корректно завершает работу
 * - Выполняет все зарегистрированные cleanup handlers
 * - Сохраняет manifest и pending data
 */
export class CrawlerRunner {
  private container: Container | null = null;
  private config: AppConfig | null = null;
  private isShuttingDown = false;
  private shutdownHandlers: Array<() => Promise<void>> = [];
  private shutdownHandlersSetup = false;

  /**
   * Создаёт экземпляр runner'а
   * @param options Опции запуска или готовая конфигурация
   */
  constructor(options: CrawlerRunnerOptions | AppConfig) {
    if (this.isAppConfig(options)) {
      this.config = options;
    } else {
      this.config = createConfig(options.url, {
        depth: options.depth ?? 5,
        output: options.output ?? './scraped',
        strategy: options.strategy,
      });
    }
    this.setupShutdownHandlers();
  }

  /**
   * Проверяет, является ли объект готовой конфигурацией
   */
  private isAppConfig(options: CrawlerRunnerOptions | AppConfig): options is AppConfig {
    return 'crawler' in options && 'security' in options && 'output' in options;
  }

  /**
   * Возвращает DI контейнер (создаётся при первом вызове)
   */
  getContainer(): Container {
    if (!this.container) {
      this.container = createContainer(this.config!);
    }
    return this.container;
  }

  /**
   * Возвращает конфигурацию
   */
  getConfig(): AppConfig {
    return this.config!;
  }

  /**
   * Возвращает логгер для подписки на события
   */
  getLogger() {
    return this.getContainer().logger;
  }

  /**
   * Настраивает обработчики сигналов завершения (SIGINT/SIGTERM)
   * 
   * На Windows SIGINT работает (Ctrl+C), SIGTERM может не поддерживаться.
   */
  private setupShutdownHandlers(): void {
    if (this.shutdownHandlersSetup) return;
    this.shutdownHandlersSetup = true;

    const handleShutdown = async (signal: string) => {
      if (this.isShuttingDown) return;
      this.isShuttingDown = true;

      // Получаем logger (создаём container если нужно)
      const logger = this.container?.logger;
      logger?.info('Graceful shutdown initiated', { signal });

      // Выполняем все cleanup handlers
      for (const handler of this.shutdownHandlers) {
        try {
          await handler();
        } catch (error) {
          logger?.error('Cleanup handler failed', error instanceof Error ? error : new Error(String(error)));
        }
      }

      // Финальное завершение
      logger?.info('Graceful shutdown completed', { signal });
      process.exit(0);
    };

    // SIGINT — Ctrl+C
    process.on('SIGINT', () => handleShutdown('SIGINT'));
    
    // SIGTERM — kill command, termination signal
    process.on('SIGTERM', () => handleShutdown('SIGTERM'));
  }

  /**
   * Регистрирует обработчик для graceful shutdown
   * 
   * @param handler Асинхронная функция, которая будет вызвана при завершении
   */
  registerShutdownHandler(handler: () => Promise<void>): void {
    this.shutdownHandlers.push(handler);
  }

  /**
   * Запускает краулинг
   * 
   * @param url URL для скраппинга (если не передан в конструктор)
   * @param crawlerConfig Дополнительные настройки краулера
   */
  async run(url?: string, crawlerConfig?: Partial<CrawlerConfig>): Promise<CrawlerRunnerResult> {
    const container = this.getContainer();
    const config = this.config!;
    
    const targetUrl = url ?? config.crawler.baseUrl;
    
    // Валидация URL
    validateUrl(targetUrl);
    
    container.logger.info('Starting crawler', { 
      url: targetUrl, 
      outputDir: config.output.directory,
    });
    
    // Регистрируем cleanup для текущего запуска (сохранение manifest)
    this.registerShutdownHandler(async () => {
      if (this.container) {
        try {
          await this.container.outputWriter.finalize();
        } catch (error) {
          this.container.logger.error('Failed to finalize output during shutdown', 
            error instanceof Error ? error : new Error(String(error)));
        }
      }
    });
    
    // Запуск оркестратора
    const result = await container.orchestrator.crawl(
      targetUrl,
      { ...config.crawler, ...crawlerConfig },
    );
    
    container.logger.info('Crawler finished', {
      pages: result.pagesScraped,
      assets: result.assetsDownloaded,
      duration: `${result.duration}ms`,
    });
    
    return {
      ...result,
      outputDir: config.output.directory,
    };
  }
}

/**
 * Фабричная функция для создания runner'а
 */
export function createRunner(options: CrawlerRunnerOptions): CrawlerRunner {
  return new CrawlerRunner(options);
}
