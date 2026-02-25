import React, { useState, useCallback, useEffect, useRef } from 'react';
import { ConfigPanel } from './components/ConfigPanel';
import { ProgressBar } from './components/ProgressBar';
import { PreviewFrame } from './components/PreviewFrame';
import { HealthCheck } from './components/HealthCheck';
import { PerformancePanel } from './components/PerformancePanel';
import { ProjectsPanel } from './components/ProjectsPanel';
import { Button } from './components/ui/Button';
import { useCrawler } from './hooks/useCrawler';
import type { CrawlResultWithOutput, PreviewMode, ScrapedProject } from '@shared/ipc';
import logoImage from '../assets/logo.png';

export const App: React.FC = () => {
  const [lastResult, setLastResult] = useState<CrawlResultWithOutput | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<PreviewMode>('static');
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [selectedProject, setSelectedProject] = useState<ScrapedProject | null>(null);
  const autoPreviewTriggered = useRef(false);

  const {
    isCrawling,
    progress,
    error,
    result,
    logs,
    startCrawl,
    cancelCrawl,
    startPreview,
    stopPreview,
    listComponents,
    reset,
    clearLogs,
  } = useCrawler();

  // Автоматический запуск preview после завершения краулинга
  // Проверяем lastResult вместо progress.stage для надёжности
  useEffect(() => {
    // Пропускаем если уже запущен или нет результата
    if (autoPreviewTriggered.current || !lastResult?.outputDir) {
      return;
    }

    // Краулинг завершён когда isCrawling = false и есть результат
    if (!isCrawling && lastResult) {
      autoPreviewTriggered.current = true;
      
      console.log('[App] Auto-starting preview for:', lastResult.outputDir);
      
      if (previewMode === 'react') {
        listComponents(lastResult.outputDir).catch((err) => {
          console.error('[App] Failed to list components:', err);
        });
      }
      
      startPreview({ outputDir: lastResult.outputDir, mode: previewMode })
        .then((res) => {
          setPreviewUrl(res.url);
          setPreviewError(null);
          console.log('[App] Preview started:', res.url);
        })
        .catch((err) => {
          const errorMessage = err instanceof Error ? err.message : String(err);
          console.error('[App] Failed to start preview:', err);
          setPreviewError(`Preview failed: ${errorMessage}`);
        });
    }
  }, [isCrawling, lastResult, previewMode, startPreview, listComponents]);

  // Перезапуск preview при смене режима (static ↔ react)
  const prevModeRef = useRef<PreviewMode | null>(null);
  
  useEffect(() => {
    // Пропускаем если нет результата или идёт краулинг
    if (!lastResult?.outputDir || isCrawling) {
      return;
    }

    // Пропускаем первый рендер (когда предыдущий режим null)
    if (prevModeRef.current === null) {
      prevModeRef.current = previewMode;
      return;
    }

    // Пропускаем если режим не изменился
    if (prevModeRef.current === previewMode) {
      return;
    }

    prevModeRef.current = previewMode;
    console.log('[App] Preview mode changed to:', previewMode, '- restarting preview');

    // Определяем правильный путь для выбранного режима
    // ВАЖНО: НЕ изменяем lastResult здесь - это вызывает бесконечный цикл!
    let outputDir = lastResult.outputDir;
    
    // Если выбран проект, используем правильный путь в зависимости от режима
    if (selectedProject) {
      if (previewMode === 'react' && selectedProject.reactPath) {
        outputDir = selectedProject.reactPath;
      } else {
        outputDir = selectedProject.path;
      }
    }

    // Сначала останавливаем текущий preview
    stopPreview()
      .then(() => {
        // Запускаем preview в новом режиме
        return startPreview({ outputDir, mode: previewMode });
      })
      .then((res) => {
        setPreviewUrl(res.url);
        setPreviewError(null);
        console.log('[App] Preview restarted in', previewMode, 'mode:', res.url);
      })
      .catch((err) => {
        const errorMessage = err instanceof Error ? err.message : String(err);
        console.error('[App] Failed to restart preview:', err);
        setPreviewError(`Preview restart failed: ${errorMessage}`);
      });
  // ВАЖНО: НЕ включаем lastResult?.outputDir в зависимости - вызывает цикл!
  }, [previewMode, isCrawling, selectedProject, stopPreview, startPreview]);

  // Обновляем lastResult при получении нового результата
  useEffect(() => {
    if (result) {
      setLastResult(result);
      // Сбрасываем флаг триггера для нового краулинга
      autoPreviewTriggered.current = false;
    }
  }, [result]);

  const handleStartCrawl = useCallback(async (url: string, depth: number, _output: string) => {
    setLastResult(null);
    setPreviewUrl(null);
    setPreviewError(null);
    setSelectedProject(null);

    try {
      await startCrawl({ url, depth });
    } catch {
      // Ошибка обрабатывается в useCrawler
    }
  }, [startCrawl]);

  const handleNewScrape = useCallback(async () => {
    await stopPreview();
    setPreviewUrl(null);
    setLastResult(null);
    setPreviewError(null);
    setSelectedProject(null);
    reset();
  }, [stopPreview, reset]);

  const handleCancelCrawl = useCallback(async () => {
    await cancelCrawl();
  }, [cancelCrawl]);

  const handleRefreshPreview = useCallback(async () => {
    if (lastResult?.outputDir) {
      try {
        await startPreview({ outputDir: lastResult.outputDir, mode: previewMode });
        setPreviewError(null);
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        setPreviewError(`Refresh failed: ${errorMessage}`);
      }
    }
  }, [lastResult, startPreview, previewMode]);

  const handleNewWindow = useCallback(() => {
    if (previewUrl) {
      window.open(previewUrl, '_blank');
    }
  }, [previewUrl]);

  const handleSelectProject = useCallback(async (project: ScrapedProject) => {
    setSelectedProject(project);

    // Определяем правильный путь в зависимости от режима превью
    // React режим: используем reactPath если есть, иначе fallback на статический путь
    const previewDir = previewMode === 'react' && project.reactPath
      ? project.reactPath
      : project.path;

    setLastResult({
      pagesScraped: project.pagesCount,
      assetsDownloaded: project.assetsCount,
      duration: 0,
      errors: [],
      outputDir: previewDir,
    });

    try {
      const previewResult = await startPreview({ 
        outputDir: previewDir, 
        mode: previewMode 
      });
      setPreviewUrl(previewResult.url);
      setPreviewError(null);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.error('[App] Failed to start project preview:', err);
      setPreviewError(`Failed to preview: ${errorMessage}`);
    }
  }, [startPreview, previewMode]);

  const formatDuration = (ms: number): string => {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <header className="sidebar-header">
          <div className="sidebar-logo-wrapper">
            <img src={logoImage} alt="Srappy" className="sidebar-logo" />
            <div className="sidebar-title-group">
              <h1>Srappy</h1>
              <span className="subtitle">Web Scraper</span>
            </div>
          </div>
        </header>

        <div className="sidebar-content">
          <section className="sidebar-section">
            <h2>Settings</h2>
            <ConfigPanel
              onStartCrawl={handleStartCrawl}
              isLoading={isCrawling}
              error={error}
            />
          </section>

          <PerformancePanel isCrawling={isCrawling} />

          <section className="sidebar-section">
            <ProjectsPanel
              onSelectProject={handleSelectProject}
              selectedProjectId={selectedProject?.id ?? null}
            />
          </section>

          {(isCrawling || progress) && (
            <section className="sidebar-section">
              <h2>Progress</h2>
              <ProgressBar
                progress={progress}
                isComplete={!isCrawling && lastResult !== null}
              />
              {isCrawling && (
                <Button
                  variant="outline"
                  size="md"
                  className="btn-block-v2"
                  onClick={handleCancelCrawl}
                  style={{ marginTop: '8px' }}
                >
                  Cancel
                </Button>
              )}
            </section>
          )}

          {lastResult && (
            <section className="sidebar-section">
              <h2>Results</h2>
              <div className="result-stats-v2">
                <div className="stat-card">
                  <span className="stat-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                  </span>
                  <span className="stat-value">{lastResult.pagesScraped}</span>
                  <span className="stat-label">Pages</span>
                </div>
                <div className="stat-card">
                  <span className="stat-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                      <circle cx="8.5" cy="8.5" r="1.5" />
                      <polyline points="21 15 16 10 5 21" />
                    </svg>
                  </span>
                  <span className="stat-value">{lastResult.assetsDownloaded}</span>
                  <span className="stat-label">Assets</span>
                </div>
                <div className="stat-card">
                  <span className="stat-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10" />
                      <polyline points="12 6 12 12 16 14" />
                    </svg>
                  </span>
                  <span className="stat-value">{formatDuration(lastResult.duration)}</span>
                  <span className="stat-label">Duration</span>
                </div>
                {lastResult.errors.length > 0 && (
                  <div className="stat-card stat-card-error">
                    <span className="stat-icon">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10" />
                        <line x1="15" y1="9" x2="9" y2="15" />
                        <line x1="9" y1="9" x2="15" y2="15" />
                      </svg>
                    </span>
                    <span className="stat-value">{lastResult.errors.length}</span>
                    <span className="stat-label">Errors</span>
                  </div>
                )}
              </div>

              {previewError && (
                <div className="error-banner-v2">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <span>{previewError}</span>
                </div>
              )}

              <div className="preview-mode-switch-v2">
                <span className="preview-mode-label-v2">Preview Mode</span>
                <div className="preview-mode-buttons-v2">
                  <Button
                    variant={previewMode === 'static' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setPreviewMode('static')}
                    title="Static HTML preview"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                    Static
                  </Button>
                  <Button
                    variant={previewMode === 'react' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setPreviewMode('react')}
                    title="React components preview"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="2" />
                      <ellipse cx="12" cy="12" rx="10" ry="4" />
                      <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)" />
                      <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)" />
                    </svg>
                    React
                  </Button>
                </div>
              </div>

              <div className="sidebar-actions-v2">
                <Button
                  variant="secondary"
                  size="md"
                  className="btn-block-v2"
                  onClick={handleNewScrape}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                  New Scrape
                </Button>
              </div>
            </section>
          )}
        </div>

        <div className="sidebar-terminal">
          <HealthCheck logs={logs} onClear={clearLogs} />
        </div>
      </aside>

      <main className="main-content">
        {previewUrl ? (
          <PreviewFrame 
            url={previewUrl} 
            mode={previewMode}
            onRefresh={handleRefreshPreview}
            onNewWindow={handleNewWindow}
          />
        ) : (
          <div className="empty-state">
            <div className="empty-icon">
              <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                <line x1="8" y1="21" x2="16" y2="21" />
                <line x1="12" y1="17" x2="12" y2="21" />
              </svg>
            </div>
            <h2>No Preview Available</h2>
            <p>Enter a URL and click "Start Scraping" to begin.</p>
            <p className="hint">Or select an existing project from the list.</p>
            {isCrawling && (
              <p className="status-text">
                <span className="loading-spinner" />
                Scraping in progress...
              </p>
            )}
            {previewError && (
              <p className="status-error">{previewError}</p>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
