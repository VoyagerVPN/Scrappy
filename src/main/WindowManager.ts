/**
 * Window Manager
 *
 * SOLID: Single Responsibility Principle
 * Управляет созданием и конфигурацией Electron BrowserWindow.
 */

import { app, BrowserWindow } from 'electron';
import { join } from 'path';
import type { WindowConfig } from '@core/types/config.types';
import { DEFAULT_WINDOW_CONFIG } from '@core/types/config.types';

/**
 * Менеджер окна приложения
 *
 * Отвечает за:
 * - Создание главного окна с правильной конфигурацией
 * - Загрузку контента (dev или production)
 * - Управление lifecycle окна
 */
export class WindowManager {
  private window: BrowserWindow | null = null;
  private readonly config: WindowConfig;

  constructor(config: Partial<WindowConfig> = {}) {
    this.config = { ...DEFAULT_WINDOW_CONFIG, ...config };
  }

  /**
   * Создаёт и возвращает главное окно приложения
   */
  create(): BrowserWindow {
    this.window = new BrowserWindow({
      width: this.config.width,
      height: this.config.height,
      minWidth: this.config.minWidth,
      minHeight: this.config.minHeight,
      title: 'Srappy - Web Scraper',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: false,
        // GPU/WebGL acceleration flags
        webgl: true,
        experimentalFeatures: true,
      },
      backgroundColor: this.config.backgroundColor,
      show: false,
    });

    this.setupWindowEvents();
    this.loadContent();

    return this.window;
  }

  /**
   * Возвращает текущее окно
   */
  getWindow(): BrowserWindow | null {
    return this.window;
  }

  /**
   * Отправляет сообщение в renderer
   */
  send(channel: string, data: unknown): void {
    this.window?.webContents.send(channel, data);
  }

  /**
   * Настраивает события окна
   */
  private setupWindowEvents(): void {
    if (!this.window) return;

    this.window.once('ready-to-show', () => {
      this.window?.show();
    });

    this.window.on('closed', () => {
      this.window = null;
    });
  }

  /**
   * Загружает контент в окно
   */
  private loadContent(): void {
    if (!this.window) return;

    // Открываем DevTools в development режиме
    if (!app.isPackaged) {
      this.window.webContents.openDevTools();
    }

    // Загружаем renderer
    if (process.env['ELECTRON_RENDERER_URL']) {
      this.window.loadURL(process.env['ELECTRON_RENDERER_URL']);
    } else {
      this.window.loadFile(join(__dirname, '../renderer/index.html'));
    }
  }
}

/**
 * Фабричная функция для создания окна
 */
export function createMainWindow(config?: Partial<WindowConfig>): BrowserWindow {
  const manager = new WindowManager(config);
  return manager.create();
}
