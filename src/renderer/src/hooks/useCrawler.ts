import { useState, useEffect, useCallback, useRef } from 'react';
import type {
  CrawlStartPayload,
  CrawlProgressPayload,
  CrawlResultWithOutput,
  CrawlErrorPayload,
  PreviewStartPayload,
  PreviewReadyPayload,
  LogEntry,
  ComponentInfo,
} from '@shared/ipc';

interface UseCrawlerReturn {
  isCrawling: boolean;
  progress: CrawlProgressPayload | null;
  error: CrawlErrorPayload | null;
  result: CrawlResultWithOutput | null;
  previewUrl: string | null;
  logs: LogEntry[];
  components: ComponentInfo[];
  startCrawl: (payload: CrawlStartPayload) => Promise<CrawlResultWithOutput>;
  cancelCrawl: () => Promise<void>;
  startPreview: (payload: PreviewStartPayload) => Promise<PreviewReadyPayload>;
  stopPreview: () => Promise<void>;
  listComponents: (outputDir: string) => Promise<ComponentInfo[]>;
  reset: () => void;
  clearLogs: () => void;
}

export function useCrawler(): UseCrawlerReturn {
  const [isCrawling, setIsCrawling] = useState(false);
  const [progress, setProgress] = useState<CrawlProgressPayload | null>(null);
  const [error, setError] = useState<CrawlErrorPayload | null>(null);
  const [result, setResult] = useState<CrawlResultWithOutput | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [components, setComponents] = useState<ComponentInfo[]>([]);

  const cleanupFns = useRef<Array<() => void>>([]);

  useEffect(() => {
    const unsubscribeProgress = window.electronAPI.onCrawlProgress((payload) => {
      setProgress(payload);
      setError(null);
    });

    const unsubscribeComplete = window.electronAPI.onCrawlComplete((crawlResult) => {
      setIsCrawling(false);
      setResult(crawlResult);
      setProgress(null);
    });

    const unsubscribeError = window.electronAPI.onCrawlError((errorPayload) => {
      setIsCrawling(false);
      setError(errorPayload);
      setProgress(null);
    });

    const unsubscribeLog = window.electronAPI.onCrawlLog((entry) => {
      setLogs((prev) => [...prev.slice(-499), entry]);
    });

    const unsubscribePreview = window.electronAPI.onPreviewReady((payload) => {
      setPreviewUrl(payload.url);
    });

    cleanupFns.current = [
      unsubscribeProgress,
      unsubscribeComplete,
      unsubscribeError,
      unsubscribeLog,
      unsubscribePreview,
    ];

    return () => {
      cleanupFns.current.forEach((cleanup) => cleanup());
    };
  }, []);

  const startCrawl = useCallback(async (payload: CrawlStartPayload): Promise<CrawlResultWithOutput> => {
    setIsCrawling(true);
    setProgress(null);
    setError(null);
    setResult(null);
    setLogs([]);

    try {
      const crawlResult = await window.electronAPI.startCrawl(payload);
      return crawlResult;
    } catch (err) {
      const errorPayload: CrawlErrorPayload = {
        message: err instanceof Error ? err.message : 'Unknown error',
      };
      setError(errorPayload);
      setIsCrawling(false);
      throw err;
    }
  }, []);

  const cancelCrawl = useCallback(async (): Promise<void> => {
    await window.electronAPI.cancelCrawl();
    setIsCrawling(false);
    setProgress(null);
  }, []);

  const startPreview = useCallback(
    async (payload: PreviewStartPayload): Promise<PreviewReadyPayload> => {
      const previewResult = await window.electronAPI.startPreview(payload);
      setPreviewUrl(previewResult.url);
      return previewResult;
    },
    [],
  );

  const stopPreview = useCallback(async (): Promise<void> => {
    await window.electronAPI.stopPreview();
    setPreviewUrl(null);
  }, []);

  const listComponents = useCallback(async (outputDir: string): Promise<ComponentInfo[]> => {
    const componentList = await window.electronAPI.listComponents(outputDir);
    setComponents(componentList);
    return componentList;
  }, []);

  const reset = useCallback(() => {
    setIsCrawling(false);
    setProgress(null);
    setError(null);
    setResult(null);
    setPreviewUrl(null);
    setLogs([]);
    setComponents([]);
  }, []);

  const clearLogs = useCallback(() => {
    setLogs([]);
  }, []);

  return {
    isCrawling,
    progress,
    error,
    result,
    previewUrl,
    logs,
    components,
    startCrawl,
    cancelCrawl,
    startPreview,
    stopPreview,
    listComponents,
    reset,
    clearLogs,
  };
}
