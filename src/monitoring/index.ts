/**
 * Monitoring Module
 *
 * Лёгкий мониторинг производительности для краулера.
 * Включение: config.enableMonitoring = true
 */

export { PerformanceMonitor } from './PerformanceMonitor';
export type { PerformanceSnapshot, PerformanceMonitorConfig, AggregatedPerformanceSnapshot } from './PerformanceMonitor';

export { BrowserProcessMonitor } from './BrowserProcessMonitor';
export type {
  BrowserProcessMetrics,
  AggregatedBrowserMetrics,
  BrowserProcessMonitorConfig,
} from './BrowserProcessMonitor';
