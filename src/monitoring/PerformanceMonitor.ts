/**
 * Performance Monitor
 *
 * Comprehensive CPU/Memory monitoring for crawler.
 * Combines main process metrics with browser process monitoring.
 *
 * Enable: config.enableMonitoring = true
 * Disable: config.enableMonitoring = false (default)
 */

import { EventEmitter } from 'events';
import { performance, monitorEventLoopDelay } from 'perf_hooks';
import type { ILogger } from '@core/interfaces/ILogger';
import {
  BrowserProcessMonitor,
  type AggregatedBrowserMetrics,
  type BrowserProcessMonitorConfig,
} from './BrowserProcessMonitor';

/**
 * Performance metrics snapshot
 */
export interface PerformanceSnapshot {
  timestamp: Date;
  cpu: {
    process: number;      // % process utilization (main)
    system: number;        // % system utilization (approximate)
  };
  memory: {
    heapUsed: number;      // MB
    heapTotal: number;     // MB
    rss: number;           // MB
  };
  eventLoop: {
    delay: number;         // ms - average delay
    maxDelay: number;      // ms - peak delay
  };
  browsers?: AggregatedBrowserMetrics;  // Browser processes metrics
}

/**
 * Monitor configuration
 */
export interface PerformanceMonitorConfig {
  /** Enable monitoring */
  enabled: boolean;
  /** Sample interval in ms (default 2000) */
  sampleIntervalMs?: number;
  /** CPU warning threshold (default 85) */
  cpuWarningThreshold?: number;
  /** CPU critical threshold (default 95) */
  cpuCriticalThreshold?: number;
  /** Memory warning threshold in MB (default 1500) */
  memoryWarningMb?: number;
  /** Enable browser process monitoring */
  enableBrowserMonitoring?: boolean;
}

/**
 * Aggregated performance snapshot for IPC
 */
export interface AggregatedPerformanceSnapshot extends PerformanceSnapshot {
  systemCpu: number;      // Total system CPU (main + browsers)
  systemMemory: number;   // Total system memory (main + browsers)
}

/**
 * Comprehensive performance monitor
 *
 * Usage:
 * ```typescript
 * const monitor = new PerformanceMonitor(logger, { enabled: true });
 * monitor.start();
 * // ... crawling ...
 * monitor.stop();
 * ```
 */
export class PerformanceMonitor extends EventEmitter {
  private interval: NodeJS.Timeout | null = null;
  private eventLoopMonitor: ReturnType<typeof monitorEventLoopDelay> | null = null;
  private lastCpuUsage: NodeJS.CpuUsage | null = null;
  private lastCheckTime: number = 0;
  private browserMonitor: BrowserProcessMonitor | null = null;
  private lastBrowserMetrics: AggregatedBrowserMetrics | null = null;

  private readonly sampleIntervalMs: number;
  private readonly cpuWarningThreshold: number;
  private readonly cpuCriticalThreshold: number;
  private readonly memoryWarningMb: number;
  private readonly enableBrowserMonitoring: boolean;

  constructor(
    private readonly logger: ILogger,
    private readonly config: PerformanceMonitorConfig,
  ) {
    super();

    this.sampleIntervalMs = config.sampleIntervalMs ?? 2000;
    this.cpuWarningThreshold = config.cpuWarningThreshold ?? 85;
    this.cpuCriticalThreshold = config.cpuCriticalThreshold ?? 95;
    this.memoryWarningMb = config.memoryWarningMb ?? 1500;
    this.enableBrowserMonitoring = config.enableBrowserMonitoring ?? true;

    // Create browser process monitor if enabled
    if (this.enableBrowserMonitoring && config.enabled) {
      const browserConfig: BrowserProcessMonitorConfig = {
        enabled: true,
        sampleIntervalMs: this.sampleIntervalMs,
        cpuWarningThreshold: this.cpuWarningThreshold,
        cpuCriticalThreshold: this.cpuCriticalThreshold,
        memoryWarningMb: this.memoryWarningMb,
      };
      this.browserMonitor = new BrowserProcessMonitor(logger, browserConfig);

      // Subscribe to browser metrics
      this.browserMonitor.on('metrics', (metrics: AggregatedBrowserMetrics) => {
        this.lastBrowserMetrics = metrics;
      });
    }

    if (config.enabled) {
      this.logger.info('PerformanceMonitor initialized', {
        sampleInterval: this.sampleIntervalMs + 'ms',
        cpuWarning: this.cpuWarningThreshold + '%',
        cpuCritical: this.cpuCriticalThreshold + '%',
        browserMonitoring: this.enableBrowserMonitoring,
      });
    }
  }

  /**
   * Registers a browser PID for tracking
   */
  registerBrowserPid(pid: number): void {
    if (this.browserMonitor) {
      this.browserMonitor.registerPid(pid);
    }
  }

  /**
   * Unregisters a browser PID
   */
  unregisterBrowserPid(pid: number): void {
    if (this.browserMonitor) {
      this.browserMonitor.unregisterPid(pid);
    }
  }

  /**
   * Starts monitoring
   */
  start(): void {
    if (!this.config.enabled || this.interval) {
      return;
    }

    // Initialize Event Loop monitor
    this.eventLoopMonitor = monitorEventLoopDelay();
    this.eventLoopMonitor.enable();

    // Initial values
    this.lastCpuUsage = process.cpuUsage();
    this.lastCheckTime = performance.now();

    // Start browser monitor
    if (this.browserMonitor) {
      this.browserMonitor.start();
    }

    this.interval = setInterval(() => {
      this.takeSnapshot();
    }, this.sampleIntervalMs);

    this.logger.info('PerformanceMonitor started');
  }

  /**
   * Stops monitoring
   */
  stop(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }

    if (this.eventLoopMonitor) {
      this.eventLoopMonitor.disable();
      this.eventLoopMonitor = null;
    }

    if (this.browserMonitor) {
      this.browserMonitor.stop();
    }

    this.lastBrowserMetrics = null;

    if (this.config.enabled) {
      this.logger.info('PerformanceMonitor stopped');
    }
  }

  /**
   * Returns current metrics snapshot (without logging)
   */
  getSnapshot(): PerformanceSnapshot | null {
    if (!this.config.enabled) {
      return null;
    }
    return this.collectMetrics();
  }

  /**
   * Collects metrics and logs if needed
   */
  private takeSnapshot(): void {
    const snapshot = this.collectMetrics();
    if (!snapshot) {
      return;
    }

    // Emit event for external subscribers
    this.emit('metrics', snapshot);

    // Calculate system totals
    const systemCpu = snapshot.cpu.process + (snapshot.browsers?.totalCpu || 0);
    const systemMemory = snapshot.memory.heapUsed + (snapshot.browsers?.totalMemory || 0);

    // Log only when thresholds are reached
    const isCpuWarning = systemCpu >= this.cpuWarningThreshold;
    const isCpuCritical = systemCpu >= this.cpuCriticalThreshold;
    const isMemoryWarning = systemMemory >= this.memoryWarningMb;

    if (isCpuCritical) {
      this.logger.warn('CPU CRITICAL', {
        mainCpu: snapshot.cpu.process.toFixed(1) + '%',
        browserCpu: (snapshot.browsers?.totalCpu || 0).toFixed(1) + '%',
        systemCpu: systemCpu.toFixed(1) + '%',
        memory: snapshot.memory.heapUsed.toFixed(0) + 'MB',
        browserMemory: (snapshot.browsers?.totalMemory || 0) + 'MB',
        eventLoop: snapshot.eventLoop.delay.toFixed(1) + 'ms',
        browserCount: snapshot.browsers?.processCount || 0,
        recommendation: 'Consider reducing maxConcurrency',
      });
    } else if (isCpuWarning || isMemoryWarning) {
      this.logger.info('Performance warning', {
        mainCpu: snapshot.cpu.process.toFixed(1) + '%',
        browserCpu: (snapshot.browsers?.totalCpu || 0).toFixed(1) + '%',
        systemCpu: systemCpu.toFixed(1) + '%',
        memory: snapshot.memory.heapUsed.toFixed(0) + 'MB',
        browserMemory: (snapshot.browsers?.totalMemory || 0) + 'MB',
      });
    } else {
      // Normal logging every 10 seconds
      const seconds = Math.floor(Date.now() / 1000);
      if (seconds % 10 === 0) {
        this.logger.info('Performance', {
          mainCpu: snapshot.cpu.process.toFixed(1) + '%',
          browserCpu: (snapshot.browsers?.totalCpu || 0).toFixed(1) + '%',
          systemCpu: systemCpu.toFixed(1) + '%',
          memory: snapshot.memory.heapUsed.toFixed(0) + 'MB',
          browserMemory: (snapshot.browsers?.totalMemory || 0) + 'MB',
          browserCount: snapshot.browsers?.processCount || 0,
        });
      }
    }
  }

  /**
   * Collects metrics from Node.js API and browser monitor
   */
  private collectMetrics(): PerformanceSnapshot | null {
    if (!this.eventLoopMonitor) {
      return null;
    }

    const now = performance.now();
    const elapsedMs = now - this.lastCheckTime;

    // CPU utilization (requires base value)
    if (!this.lastCpuUsage) {
      this.lastCpuUsage = process.cpuUsage();
      this.lastCheckTime = now;
      return null;
    }

    const currentCpuUsage = process.cpuUsage(this.lastCpuUsage);
    const cpuPercent = (currentCpuUsage.user + currentCpuUsage.system) / 1000 / elapsedMs * 100;

    // Memory
    const mem = process.memoryUsage();

    // Event Loop delay (nanoseconds to milliseconds)
    const elStats = this.eventLoopMonitor;
    const elDelay = (elStats.mean / 1e6);
    const elMaxDelay = (elStats.max / 1e6);

    // Update base values for next measurement
    this.lastCpuUsage = process.cpuUsage();
    this.lastCheckTime = now;

    return {
      timestamp: new Date(),
      cpu: {
        process: Math.min(cpuPercent, 100),
        system: cpuPercent, // Approximation: on single-core equals process
      },
      memory: {
        heapUsed: mem.heapUsed / 1024 / 1024,
        heapTotal: mem.heapTotal / 1024 / 1024,
        rss: mem.rss / 1024 / 1024,
      },
      eventLoop: {
        delay: elDelay,
        maxDelay: elMaxDelay,
      },
      ...(this.lastBrowserMetrics ? { browsers: this.lastBrowserMetrics } : {}),
    };
  }
}
