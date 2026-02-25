/**
 * Preload script - безопасный мост между main и renderer
 */

import { contextBridge, ipcRenderer } from 'electron';
import { 
  IPC_CHANNELS, 
  type ElectronAPI, 
  type CrawlResultWithOutput, 
  type PerformanceMetricsPayload, 
  type ComponentInfo,
  type ScrapedProject,
  type ConversionOptions,
  type ConversionResult,
} from '@shared/ipc';

const electronAPI: ElectronAPI = {
  startCrawl: async (payload) => {
    return ipcRenderer.invoke(IPC_CHANNELS.CRAWL_START, payload) as Promise<CrawlResultWithOutput>;
  },

  cancelCrawl: async () => {
    await ipcRenderer.invoke(IPC_CHANNELS.CRAWL_CANCEL);
  },

  onCrawlProgress: (callback) => {
    const handler = (_event: unknown, payload: unknown) => {
      callback(payload as Parameters<typeof callback>[0]);
    };
    ipcRenderer.on(IPC_CHANNELS.CRAWL_PROGRESS, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.CRAWL_PROGRESS, handler);
    };
  },

  onCrawlComplete: (callback) => {
    const handler = (_event: unknown, result: unknown) => {
      callback(result as CrawlResultWithOutput);
    };
    ipcRenderer.on(IPC_CHANNELS.CRAWL_COMPLETE, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.CRAWL_COMPLETE, handler);
    };
  },

  onCrawlError: (callback) => {
    const handler = (_event: unknown, error: unknown) => {
      callback(error as Parameters<typeof callback>[0]);
    };
    ipcRenderer.on(IPC_CHANNELS.CRAWL_ERROR, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.CRAWL_ERROR, handler);
    };
  },

  onCrawlLog: (callback) => {
    const handler = (_event: unknown, entry: unknown) => {
      callback(entry as Parameters<typeof callback>[0]);
    };
    ipcRenderer.on(IPC_CHANNELS.CRAWL_LOG, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.CRAWL_LOG, handler);
    };
  },

  startPreview: async (payload) => {
    return ipcRenderer.invoke(IPC_CHANNELS.PREVIEW_START, payload) as Promise<
      Parameters<Parameters<ElectronAPI['onPreviewReady']>[0]>[0]
    >;
  },

  stopPreview: async () => {
    await ipcRenderer.invoke(IPC_CHANNELS.PREVIEW_STOP);
  },

  onPreviewReady: (callback) => {
    const handler = (_event: unknown, payload: unknown) => {
      callback(payload as Parameters<typeof callback>[0]);
    };
    ipcRenderer.on(IPC_CHANNELS.PREVIEW_READY, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.PREVIEW_READY, handler);
    };
  },

  onPerformanceMetrics: (callback) => {
    const handler = (_event: unknown, metrics: unknown) => {
      callback(metrics as PerformanceMetricsPayload);
    };
    ipcRenderer.on(IPC_CHANNELS.PERFORMANCE_METRICS, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.PERFORMANCE_METRICS, handler);
    };
  },

  listComponents: async (outputDir: string) => {
    return ipcRenderer.invoke(IPC_CHANNELS.COMPONENTS_LIST, outputDir) as Promise<ComponentInfo[]>;
  },

  // Projects management
  listProjects: async () => {
    return ipcRenderer.invoke(IPC_CHANNELS.PROJECTS_LIST) as Promise<ScrapedProject[]>;
  },

  convertProject: async (projectId: string, options?: ConversionOptions) => {
    return ipcRenderer.invoke(IPC_CHANNELS.PROJECTS_CONVERT, projectId, options) as Promise<ConversionResult>;
  },

  deleteProject: async (projectId: string) => {
    return ipcRenderer.invoke(IPC_CHANNELS.PROJECTS_DELETE, projectId) as Promise<boolean>;
  },
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
