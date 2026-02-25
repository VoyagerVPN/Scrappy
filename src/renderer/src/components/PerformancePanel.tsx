import React, { useState, useEffect, useCallback } from 'react';
import type { PerformanceMetricsPayload, BrowserProcessMetric } from '@shared/ipc';

interface PerformancePanelProps {
  isCrawling: boolean;
}

export const PerformancePanel: React.FC<PerformancePanelProps> = ({ isCrawling }) => {
  const [metrics, setMetrics] = useState<PerformanceMetricsPayload | null>(null);
  const [history, setHistory] = useState<PerformanceMetricsPayload[]>([]);
  const [expandedBrowsers, setExpandedBrowsers] = useState(false);

  useEffect(() => {
    if (!isCrawling) {
      setMetrics(null);
      setHistory([]);
      return;
    }

    const unsubscribe = window.electronAPI.onPerformanceMetrics((payload) => {
      setMetrics(payload);
      setHistory((prev) => {
        const newHistory = [...prev, payload];
        // Храним последние 60 точек (1 минута при интервале 1с)
        if (newHistory.length > 60) {
          return newHistory.slice(-60);
        }
        return newHistory;
      });
    });

    return unsubscribe;
  }, [isCrawling]);

  const getCpuColor = useCallback((cpu: number): string => {
    if (cpu >= 90) return 'var(--color-error)';
    if (cpu >= 70) return '#fbbf24';
    return 'var(--color-success)';
  }, []);

  const getMemoryColor = useCallback((memory: number): string => {
    if (memory >= 1500) return 'var(--color-error)';
    if (memory >= 1000) return '#fbbf24';
    return 'var(--color-success)';
  }, []);

  const getEventLoopColor = useCallback((delay: number): string => {
    if (delay >= 100) return 'var(--color-error)';
    if (delay >= 50) return '#fbbf24';
    return 'var(--color-success)';
  }, []);

  // Calculate system totals
  const systemCpu = metrics ? metrics.cpu + (metrics.browsers?.totalCpu || 0) : 0;
  const systemMemory = metrics ? metrics.memory + (metrics.browsers?.totalMemory || 0) : 0;
  const browserCount = metrics?.browsers?.processCount || 0;

  if (!isCrawling && !metrics) {
    return null;
  }

  if (!metrics) {
    return (
      <section className="sidebar-section">
        <h2>Performance</h2>
        <div className="perf-panel">
          <div className="perf-loading">Initializing...</div>
        </div>
      </section>
    );
  }

  return (
    <section className="sidebar-section">
      <h2>Performance</h2>
      <div className="perf-panel">
        {/* System CPU (Total) */}
        <div className="perf-item perf-item-system">
          <div className="perf-header">
            <span className="perf-label">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="4" y="4" width="16" height="16" rx="2" />
                <rect x="9" y="9" width="6" height="6" />
                <line x1="9" y1="1" x2="9" y2="4" />
                <line x1="15" y1="1" x2="15" y2="4" />
                <line x1="9" y1="20" x2="9" y2="23" />
                <line x1="15" y1="20" x2="15" y2="23" />
              </svg>
              System CPU
            </span>
            <span className="perf-value" style={{ color: getCpuColor(systemCpu) }}>
              {systemCpu.toFixed(1)}%
            </span>
          </div>
          <div className="perf-track">
            <div
              className="perf-fill"
              style={{
                width: `${Math.min(systemCpu, 100)}%`,
                backgroundColor: getCpuColor(systemCpu),
              }}
            />
          </div>
          <div className="perf-detail">
            Main: {metrics.cpu.toFixed(1)}% | Browsers: {(metrics.browsers?.totalCpu || 0).toFixed(1)}%
          </div>
        </div>

        {/* System Memory */}
        <div className="perf-item perf-item-system">
          <div className="perf-header">
            <span className="perf-label">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M2 17l10-10 10 10" />
                <path d="M2 12l10-10 10 10" />
              </svg>
              System Memory
            </span>
            <span className="perf-value" style={{ color: getMemoryColor(systemMemory) }}>
              {systemMemory.toFixed(0)} MB
            </span>
          </div>
          <div className="perf-track">
            <div
              className="perf-fill"
              style={{
                width: `${Math.min((systemMemory / 2048) * 100, 100)}%`,
                backgroundColor: getMemoryColor(systemMemory),
              }}
            />
          </div>
          <div className="perf-detail">
            Main: {metrics.memory.toFixed(0)} MB | Browsers: {metrics.browsers?.totalMemory || 0} MB
          </div>
        </div>

        {/* Main Process Section */}
        <div className="perf-section-title">Main Process</div>

        {/* Event Loop */}
        <div className="perf-item">
          <div className="perf-header">
            <span className="perf-label">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              Event Loop
            </span>
            <span className="perf-value" style={{ color: getEventLoopColor(metrics.eventLoopDelay) }}>
              {metrics.eventLoopDelay.toFixed(1)} ms
            </span>
          </div>
          <div className="perf-track">
            <div
              className="perf-fill"
              style={{
                width: `${Math.min(metrics.eventLoopDelay, 100)}%`,
                backgroundColor: getEventLoopColor(metrics.eventLoopDelay),
              }}
            />
          </div>
        </div>

        {/* Browser Processes Section */}
        {browserCount > 0 && (
          <>
            <div
              className="perf-section-title perf-section-clickable"
              onClick={() => setExpandedBrowsers(!expandedBrowsers)}
            >
              <span>Browser Processes ({browserCount})</span>
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                style={{ transform: expandedBrowsers ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </div>

            {/* Browser process list */}
            {expandedBrowsers && metrics.browsers?.processes && (
              <div className="perf-browser-list">
                {metrics.browsers.processes.slice(0, 5).map((proc: BrowserProcessMetric) => (
                  <div key={proc.pid} className="perf-browser-item">
                    <div className="perf-browser-header">
                      <span className="perf-browser-pid">PID {proc.pid}</span>
                      <span className="perf-browser-name">{proc.name}</span>
                    </div>
                    <div className="perf-browser-metrics">
                      <span style={{ color: getCpuColor(proc.cpu) }}>
                        {proc.cpu.toFixed(1)}% CPU
                      </span>
                      <span style={{ color: getMemoryColor(proc.memory) }}>
                        {proc.memory.toFixed(0)} MB
                      </span>
                    </div>
                  </div>
                ))}
                {metrics.browsers.processes.length > 5 && (
                  <div className="perf-browser-more">
                    +{metrics.browsers.processes.length - 5} more processes
                  </div>
                )}
              </div>
            )}

            {/* Collapsed summary */}
            {!expandedBrowsers && (
              <div className="perf-browser-summary">
                <span className="perf-browser-count">{browserCount} Chrome processes</span>
                <span className="perf-browser-total">
                  {(metrics.browsers?.totalCpu || 0).toFixed(1)}% CPU, {metrics.browsers?.totalMemory || 0} MB
                </span>
              </div>
            )}
          </>
        )}

        {/* Sparkline graph */}
        {history.length > 1 && (
          <div className="perf-sparkline">
            <svg width="100%" height="40" viewBox="0 0 60 40" preserveAspectRatio="none">
              {/* System CPU line */}
              <polyline
                fill="none"
                stroke="var(--color-accent)"
                strokeWidth="1.5"
                points={history.map((m, i) => {
                  const x = i;
                  const systemCpuHist = m.cpu + (m.browsers?.totalCpu || 0);
                  const y = 40 - (Math.min(systemCpuHist, 100) / 100) * 40;
                  return `${x},${y}`;
                }).join(' ')}
              />
              {/* Main process CPU line (lighter) */}
              <polyline
                fill="none"
                stroke="rgba(16, 185, 129, 0.4)"
                strokeWidth="1"
                strokeDasharray="2,2"
                points={history.map((m, i) => {
                  const x = i;
                  const y = 40 - (m.cpu / 100) * 40;
                  return `${x},${y}`;
                }).join(' ')}
              />
            </svg>
            <span className="perf-sparkline-label">System CPU history</span>
          </div>
        )}
      </div>
    </section>
  );
};
