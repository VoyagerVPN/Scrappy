/**
 * Browser Process Monitor
 *
 * Мониторинг Chrome Headless процессов через systeminformation.
 * Отслеживает CPU и Memory для каждого процесса браузера.
 *
 * Комбинированный подход:
 * 1. Фильтрация по имени процесса (chrome-headless-shell)
 * 2. Возможность регистрации PIDs через внешний API
 */

import { EventEmitter } from 'events';
import * as si from 'systeminformation';
import type { ILogger } from '@core/interfaces/ILogger';

/**
 * Метрики отдельного браузерного процесса
 */
export interface BrowserProcessMetrics {
  pid: number;
  cpu: number;           // % утилизации CPU
  memory: number;        // MB RSS
  name: string;          // имя процесса
}

/**
 * Агрегированные метрики браузерных процессов
 */
export interface AggregatedBrowserMetrics {
  processes: BrowserProcessMetrics[];
  totalCpu: number;
  totalMemory: number;
  processCount: number;
  timestamp: number;
}

/**
 * Конфигурация монитора браузерных процессов
 */
export interface BrowserProcessMonitorConfig {
  /** Включить мониторинг */
  enabled: boolean;
  /** Интервал сбора метрик в ms (default: 2000) */
  sampleIntervalMs?: number;
  /** Имена процессов для отслеживания */
  processNames?: string[];
  /** CPU warning threshold (default: 80) */
  cpuWarningThreshold?: number;
  /** CPU critical threshold (default: 95) */
  cpuCriticalThreshold?: number;
  /** Memory warning threshold в MB (default: 1500) */
  memoryWarningMb?: number;
}

/**
 * Монитор браузерных процессов
 *
 * Использует systeminformation для получения метрик CPU/Memory
 * процессов Chrome Headless, запущенных Crawlee.
 */
export class BrowserProcessMonitor extends EventEmitter {
  private interval: NodeJS.Timeout | null = null;
  private knownPids: Set<number> = new Set();

  private readonly sampleIntervalMs: number;
  private readonly processNames: string[];
  private readonly cpuWarningThreshold: number;
  private readonly cpuCriticalThreshold: number;
  private readonly memoryWarningMb: number;

  constructor(
    private readonly logger: ILogger,
    private readonly config: BrowserProcessMonitorConfig,
  ) {
    super();

    this.sampleIntervalMs = config.sampleIntervalMs ?? 2000;
    this.processNames = config.processNames ?? [
      'chrome-headless-shell',
      'chrome',
      'chromium',
      'msedge',
    ];
    this.cpuWarningThreshold = config.cpuWarningThreshold ?? 80;
    this.cpuCriticalThreshold = config.cpuCriticalThreshold ?? 95;
    this.memoryWarningMb = config.memoryWarningMb ?? 1500;

    if (config.enabled) {
      this.logger.info('BrowserProcessMonitor initialized', {
        sampleInterval: this.sampleIntervalMs + 'ms',
        processNames: this.processNames,
        cpuWarning: this.cpuWarningThreshold + '%',
        cpuCritical: this.cpuCriticalThreshold + '%',
      });
    }
  }

  /**
   * Регистрирует PID браузерного процесса
   * Используется для комбинированного подхода с Crawlee events
   */
  registerPid(pid: number): void {
    this.knownPids.add(pid);
    if (this.logger.debug) {
      this.logger.debug('Browser PID registered', { pid });
    }
  }

  /**
   * Удаляет PID из списка отслеживаемых
   */
  unregisterPid(pid: number): void {
    this.knownPids.delete(pid);
    if (this.logger.debug) {
      this.logger.debug('Browser PID unregistered', { pid });
    }
  }

  /**
   * Запускает мониторинг
   */
  start(): void {
    if (!this.config.enabled || this.interval) {
      return;
    }

    this.interval = setInterval(async () => {
      await this.collectMetrics();
    }, this.sampleIntervalMs);

    this.logger.info('BrowserProcessMonitor started');
  }

  /**
   * Останавливает мониторинг
   */
  stop(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }

    this.knownPids.clear();

    if (this.config.enabled) {
      this.logger.info('BrowserProcessMonitor stopped');
    }
  }

  /**
   * Получает текущие метрики (без логирования)
   */
  async getMetrics(): Promise<AggregatedBrowserMetrics | null> {
    if (!this.config.enabled) {
      return null;
    }

    return this.collectMetrics(false);
  }

  /**
   * Собирает метрики браузерных процессов
   */
  private async collectMetrics(shouldLog: boolean = true): Promise<AggregatedBrowserMetrics | null> {
    try {
      // Получаем список всех процессов
      const processData = await si.processes();
      const allProcesses = processData.list || [];

      // Фильтруем браузерные процессы
      const browserProcesses: BrowserProcessMetrics[] = [];

      for (const proc of allProcesses) {
        const processName = proc.name.toLowerCase();
        const isBrowserProcess = this.processNames.some(name =>
          processName.includes(name.toLowerCase())
        );

        // Комбинированный подход:
        // 1. Если PID в knownPids — включаем
        // 2. Если имя совпадает — включаем
        const shouldInclude = this.knownPids.has(proc.pid) || isBrowserProcess;

        if (shouldInclude) {
          browserProcesses.push({
            pid: proc.pid,
            cpu: proc.cpu || 0,
            memory: Math.round((proc.mem || 0) * 10) / 10, // MB
            name: proc.name,
          });
        }
      }

      // Сортируем по CPU (наибольшая нагрузка первой)
      browserProcesses.sort((a, b) => b.cpu - a.cpu);

      // Агрегируем метрики
      const totalCpu = browserProcesses.reduce((sum, p) => sum + p.cpu, 0);
      const totalMemory = browserProcesses.reduce((sum, p) => sum + p.memory, 0);

      const metrics: AggregatedBrowserMetrics = {
        processes: browserProcesses,
        totalCpu: Math.round(totalCpu * 10) / 10,
        totalMemory: Math.round(totalMemory),
        processCount: browserProcesses.length,
        timestamp: Date.now(),
      };

      // Emit event для внешних подписчиков
      this.emit('metrics', metrics);

      // Логирование при превышении порогов и периодическое
      if (shouldLog) {
        this.logMetrics(metrics);
      }

      return metrics;

    } catch (error) {
      this.logger.error('Failed to collect browser metrics', error instanceof Error ? error : new Error(String(error)));
      return null;
    }
  }

  /**
   * Логирует метрики в performance.log
   */
  private logMetrics(metrics: AggregatedBrowserMetrics): void {
    const { totalCpu, totalMemory, processCount, processes } = metrics;

    // Всегда пишем детальные метрики в performance.log
    if (this.logger.performance) {
      this.logger.performance('Browser processes snapshot', {
        processCount,
        totalCpu: totalCpu.toFixed(1) + '%',
        totalMemory: totalMemory + 'MB',
        processes: processes.map(p => ({
          pid: p.pid,
          name: p.name,
          cpu: p.cpu.toFixed(1) + '%',
          memory: p.memory + 'MB',
        })),
      });
    }

    // CPU Critical — также в warn
    if (totalCpu >= this.cpuCriticalThreshold) {
      this.logger.warn('Browser CPU CRITICAL', {
        totalCpu: totalCpu.toFixed(1) + '%',
        processCount,
        topProcesses: processes.slice(0, 3).map(p => ({
          pid: p.pid,
          cpu: p.cpu.toFixed(1) + '%',
          mem: p.memory + 'MB',
        })),
        recommendation: 'Consider reducing maxConcurrency or closing heavy tabs',
      });
    }
    // CPU Warning
    else if (totalCpu >= this.cpuWarningThreshold) {
      this.logger.info('Browser CPU warning', {
        totalCpu: totalCpu.toFixed(1) + '%',
        processCount,
        topProcess: processes[0] ? `PID ${processes[0].pid}: ${processes[0].cpu.toFixed(1)}%` : 'N/A',
      });
    }

    // Memory Warning
    if (totalMemory >= this.memoryWarningMb) {
      this.logger.warn('Browser Memory warning', {
        totalMemory: totalMemory + 'MB',
        processCount,
        threshold: this.memoryWarningMb + 'MB',
      });
    }
  }
}
