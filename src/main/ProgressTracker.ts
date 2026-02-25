/**
 * Progress Tracker
 *
 * SOLID: Single Responsibility Principle
 * Отслеживает прогресс краулинга и отправляет обновления в renderer.
 */

import type { BrowserWindow } from 'electron';
import type { LogEvent } from '@core/interfaces/ILogger';
import type { CrawlProgressPayload } from '@shared/ipc';
import { IPC_CHANNELS } from '@shared/ipc';

/**
 * Стадии краулинга
 */
export type CrawlStage = 'idle' | 'crawling' | 'downloading' | 'processing' | 'complete';

/**
 * Внутреннее состояние прогресса
 */
interface CrawlState {
  pagesDiscovered: number;
  pagesProcessed: number;
  assetsDiscovered: number;
  assetsDownloaded: number;
  stage: CrawlStage;
}

/**
 * Трекер прогресса краулинга
 *
 * Отвечает за:
 * - Отслеживание состояния краулинга
 * - Обработку log events для обновления состояния
 * - Отправку прогресса в renderer через IPC
 */
export class ProgressTracker {
  private state: CrawlState = this.createInitialState();
  private window: BrowserWindow | null = null;

  /**
   * Устанавливает целевое окно для отправки прогресса
   */
  setWindow(window: BrowserWindow | null): void {
    this.window = window;
  }

  /**
   * Сбрасывает состояние в начальное
   */
  reset(): void {
    this.state = this.createInitialState();
  }

  /**
   * Возвращает текущую стадию
   */
  getStage(): CrawlStage {
    return this.state.stage;
  }

  /**
   * Устанавливает стадию
   */
  setStage(stage: CrawlStage): void {
    this.state.stage = stage;
    this.sendProgress();
  }

  /**
   * Обрабатывает log event и обновляет состояние
   */
  handleLogEvent(event: LogEvent): void {
    // Отправляем в renderer только errors и warnings
    if (event.level === 'error' || event.level === 'warn') {
      this.window?.webContents.send(IPC_CHANNELS.CRAWL_LOG, {
        timestamp: event.timestamp.toISOString(),
        level: event.level,
        message: event.message,
        meta: event.meta,
      });
    }

    // Обновляем состояние на основе паттернов сообщений
    if (event.message.includes('Page processed')) {
      this.state.pagesProcessed++;
      if (event.meta?.assets) {
        this.state.assetsDiscovered += event.meta.assets as number;
      }
      this.sendProgress();
    }

    if (event.message.includes('Assets discovered')) {
      this.state.assetsDiscovered = (event.meta?.registrySize as number) ?? this.state.assetsDiscovered;
      this.sendProgress();
    }

    if (event.message.includes('Crawlee adapter completed')) {
      this.state.stage = 'processing';
      this.sendProgress();
    }

    if (event.message.includes('HTML saved')) {
      this.sendProgress();
    }
  }

  /**
   * Устанавливает финальное состояние
   */
  setComplete(pagesProcessed: number, assetsDownloaded: number): void {
    this.state.stage = 'complete';
    this.state.pagesProcessed = pagesProcessed;
    this.state.assetsDownloaded = assetsDownloaded;
    this.sendProgress();
  }

  /**
   * Отправляет текущий прогресс в renderer
   */
  private sendProgress(): void {
    const { pagesDiscovered, pagesProcessed, assetsDiscovered, assetsDownloaded, stage } = this.state;
    const percentage = pagesDiscovered > 0
      ? Math.round((pagesProcessed / pagesDiscovered) * 100)
      : 0;

    let message = 'Starting...';
    if (stage === 'crawling') {
      message = `Crawling: ${pagesProcessed} pages, ${assetsDiscovered} assets found`;
    } else if (stage === 'processing') {
      message = `Processing: ${pagesProcessed} pages saved`;
    } else if (stage === 'complete') {
      message = 'Complete!';
    }

    const payload: CrawlProgressPayload = {
      current: pagesProcessed,
      total: pagesDiscovered || pagesProcessed,
      message,
      percentage: Math.min(percentage, 100),
      stage,
      assetsDiscovered,
      assetsDownloaded,
    };

    this.window?.webContents.send(IPC_CHANNELS.CRAWL_PROGRESS, payload);
  }

  /**
   * Создаёт начальное состояние
   */
  private createInitialState(): CrawlState {
    return {
      pagesDiscovered: 0,
      pagesProcessed: 0,
      assetsDiscovered: 0,
      assetsDownloaded: 0,
      stage: 'idle',
    };
  }
}
