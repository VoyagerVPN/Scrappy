/**
 * Electron Main Process Entry Point
 *
 * SOLID Architecture:
 * - Single Responsibility: Только lifecycle и оркестрация
 * - Dependency Injection: Модули инжектируются через конструкторы
 *
 * Модули:
 * - WindowManager: Создание и управление окном
 * - IpcRouter: IPC handlers для коммуникации с renderer
 */

import { app, BrowserWindow } from 'electron';
import { rm } from 'fs/promises';
import { join } from 'path';
import { WindowManager } from './WindowManager';
import { IpcRouter } from './IpcRouter';
import { mainLogger } from './DevLogger';

// Важно: GPU acceleration включено по умолчанию для WebGL в preview
// Если возникают проблемы с GPU, раскомментируйте строку ниже:
// app.disableHardwareAcceleration();

// Оптимизация GPU для тяжёлых WebGL сайтов
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

/**
 * Очищает GPU cache для предотвращения ошибок при запуске
 * Решает проблему "Unable to move the cache: Отказано в доступе"
 */
async function cleanupGpuCache(): Promise<void> {
  const gpuCachePath = join(app.getPath('userData'), 'GPUCache');
  try {
    await rm(gpuCachePath, { recursive: true, force: true });
    mainLogger.info('GPU cache cleaned');
  } catch {
    // Игнорируем ошибки - папка может не существовать
  }
}

// Module instances
let windowManager: WindowManager | null = null;
let ipcRouter: IpcRouter | null = null;

/**
 * Инициализирует приложение
 */
function initializeApp(): void {
  // Создаём менеджер окна
  windowManager = new WindowManager();
  const window = windowManager.create();

  // Создаём и регистрируем IPC router
  ipcRouter = new IpcRouter(window);
  ipcRouter.register();

  mainLogger.info('Application initialized');
}

// ============================================================================
// App Lifecycle
// ============================================================================

app.whenReady().then(async () => {
  // Очищаем GPU cache перед запуском
  await cleanupGpuCache();
  
  initializeApp();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      initializeApp();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  ipcRouter?.stopPreviewServer();
});

// ============================================================================
// Global Error Handlers
// ============================================================================

process.on('uncaughtException', (error) => {
  mainLogger.error('Uncaught Exception', error);
});

process.on('unhandledRejection', (reason) => {
  mainLogger.error('Unhandled Rejection', new Error(String(reason)));
});
