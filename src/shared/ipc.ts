/**
 * IPC протокол для Electron main/renderer коммуникации
 */

import type { CrawlResult } from '@core/types/crawler.types';

export type { CrawlResult } from '@core/types/crawler.types';

export const IPC_CHANNELS = {
  CRAWL_START: 'crawl:start',
  CRAWL_CANCEL: 'crawl:cancel',
  CRAWL_PROGRESS: 'crawl:progress',
  CRAWL_COMPLETE: 'crawl:complete',
  CRAWL_ERROR: 'crawl:error',
  CRAWL_LOG: 'crawl:log',
  PREVIEW_START: 'preview:start',
  PREVIEW_STOP: 'preview:stop',
  PREVIEW_READY: 'preview:ready',
  PERFORMANCE_METRICS: 'performance:metrics',
  // Projects management
  PROJECTS_LIST: 'projects:list',
  PROJECTS_CONVERT: 'projects:convert',
  PROJECTS_DELETE: 'projects:delete',
  COMPONENTS_LIST: 'preview:list-components',
} as const;

export interface CrawlStartPayload {
  url: string;
  depth: number;
  output?: string;
}

export type PreviewMode = 'static' | 'react';

export interface PreviewStartPayload {
  outputDir: string;
  mode?: PreviewMode;
}

export interface CrawlProgressPayload {
  current: number;
  total: number;
  message: string;
  percentage: number;
  stage: 'idle' | 'crawling' | 'downloading' | 'processing' | 'complete';
  assetsDiscovered?: number;
  assetsDownloaded?: number;
}

export interface CrawlErrorPayload {
  message: string;
  url?: string;
  code?: string;
}

export interface PreviewReadyPayload {
  url: string;
  port: number;
}

export interface LogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  meta?: Record<string, unknown> | undefined;
}

/**
 * Метрики отдельного браузерного процесса
 */
export interface BrowserProcessMetric {
  pid: number;          // Process ID
  cpu: number;          // % утилизации CPU
  memory: number;       // MB RSS
  name: string;         // Имя процесса
}

/**
 * Агрегированные метрики браузерных процессов
 */
export interface BrowserMetricsPayload {
  processes: BrowserProcessMetric[];  // Детализация по процессам
  totalCpu: number;                   // Суммарный CPU %
  totalMemory: number;                // Суммарная память MB
  processCount: number;               // Количество процессов
}

/**
 * Метрики производительности для UI
 */
export interface PerformanceMetricsPayload {
  // Main process metrics
  cpu: number;          // % утилизации CPU главного процесса
  memory: number;       // MB heap used
  memoryTotal: number;  // MB heap total
  eventLoopDelay: number; // ms
  timestamp: number;    // Unix timestamp

  // Browser processes metrics (Chrome Headless)
  browsers?: BrowserMetricsPayload;
}

export interface CrawlResultWithOutput extends CrawlResult {
  outputDir?: string;
}

/**
 * Информация о компоненте для UI
 */
export interface ComponentInfo {
  name: string;
  path: string;
  size: number;
  modifiedAt: string;
  exports: string[];
  preview?: string;
}

/**
 * Информация о заскрапленном проекте
 */
export interface ScrapedProject {
  id: string;
  path: string;
  createdAt: string;
  size: number;
  pagesCount: number;
  assetsCount: number;
  hasReactComponents: boolean;
  componentsCount: number;
  baseUrl: string | null;
}

/**
 * Опции конвертации в React
 */
export interface ConversionOptions {
  useTailwind?: boolean;
  projectName?: string;
  overwrite?: boolean;
}

/**
 * Результат конвертации в React
 */
export interface ConversionResult {
  success: boolean;
  componentsCount: number;
  outputPath: string;
  error?: string;
}

export interface ElectronAPI {
  startCrawl: (payload: CrawlStartPayload) => Promise<CrawlResultWithOutput>;
  cancelCrawl: () => Promise<void>;
  onCrawlProgress: (callback: (payload: CrawlProgressPayload) => void) => () => void;
  onCrawlComplete: (callback: (result: CrawlResultWithOutput) => void) => () => void;
  onCrawlError: (callback: (error: CrawlErrorPayload) => void) => () => void;
  onCrawlLog: (callback: (entry: LogEntry) => void) => () => void;
  startPreview: (payload: PreviewStartPayload) => Promise<PreviewReadyPayload>;
  stopPreview: () => Promise<void>;
  onPreviewReady: (callback: (payload: PreviewReadyPayload) => void) => () => void;
  onPerformanceMetrics: (callback: (metrics: PerformanceMetricsPayload) => void) => () => void;
  listComponents: (outputDir: string) => Promise<ComponentInfo[]>;
  // Projects management
  listProjects: () => Promise<ScrapedProject[]>;
  convertProject: (projectId: string, options?: ConversionOptions) => Promise<ConversionResult>;
  deleteProject: (projectId: string) => Promise<boolean>;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}
