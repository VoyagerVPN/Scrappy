/**
 * Типы конфигурации приложения
 */

import type { ViewportSize } from 'playwright';

/**
 * Конфигурация окна Electron
 */
export interface WindowConfig {
  /** Ширина окна (default: 1400) */
  width: number;
  /** Высота окна (default: 900) */
  height: number;
  /** Минимальная ширина (default: 1000) */
  minWidth: number;
  /** Минимальная высота (default: 700) */
  minHeight: number;
  /** Фон окна (default: #1a1a2e) */
  backgroundColor: string;
}

/**
 * Конфигурация конкурентности
 */
export interface ConcurrencyConfig {
  /** Лимит параллельных скачиваний ассетов (default: 8) */
  assetDownload: number;
  /** Лимит параллельного CSS парсинга (default: 4) */
  cssParse: number;
  /** Лимит параллельных файловых операций (default: 6) */
  fileIo: number;
}

/**
 * Конфигурация мониторинга производительности
 */
export interface PerformanceConfig {
  /** Интервал сбора метрик в ms (default: 1000) */
  sampleIntervalMs: number;
  /** Порог CPU для предупреждения в % (default: 85) */
  cpuWarningThreshold: number;
  /** Критический порог CPU в % (default: 95) */
  cpuCriticalThreshold: number;
  /** Порог памяти для предупреждения в MB (default: 1500) */
  memoryWarningMb: number;
}

/**
 * Корневой конфиг приложения
 */
export interface AppConfig {
  crawler: CrawlerConfig;
  security: SecurityConfig;
  output: OutputConfig;
  window: WindowConfig;
  concurrency: ConcurrencyConfig;
  performance: PerformanceConfig;
}

/**
 * Режим вычисления глубины
 * 
 * HTTrack-style depth modes:
 * - crawl: фактическая глубина от стартовой страницы (рекомендуется)
 * - path: глубина по path segments (/a/b/c = 3)
 * - domain: глубина по доменам (external vs internal)
 */
export type DepthMode = 'crawl' | 'path' | 'domain';

/**
 * Конфиг краулера
 * 
 * HTTrack-style options:
 * - maxDepth: внутренняя глубина (как -rN в HTTrack)
 * - externalDepth: глубина на внешних доменах (как -%eN в HTTrack)
 * - sameDomainOnly: оставаться только на том же домене (как -d в HTTrack)
 * - includeSubdomains: считать сабдомены тем же сайтом
 */
export interface CrawlerConfig {
  /** Базовый URL для краулинга */
  baseUrl: string;
  
  /** Максимальная глубина краулинга внутри сайта (default: 3) */
  maxDepth: number;
  
  /** Глубина для внешних доменов/CDN (default: 0 - не переходить) */
  externalDepth: number;
  
  /** Оставаться только на том же домене (HTTrack -d flag) */
  sameDomainOnly: boolean;
  
  /** Включать сабдомены (cdn.example.com = example.com) */
  includeSubdomains: boolean;
  
  /** Режим вычисления глубины */
  depthMode: DepthMode;
  
  /** Директория для сохранения результатов */
  outputDir: string;
  
  /** User-Agent строка */
  userAgent: string;
  
  /** Размер viewport */
  viewport: ViewportSize;
  
  /** Функция для получения задержки между запросами */
  requestDelay: () => number;
  
  /** Максимальная конкурентность */
  maxConcurrency: number;
  
  /** Таймаут обработки запроса в секундах (default: 180) */
  requestHandlerTimeoutSecs?: number;
  
  /** Таймаут навигации в секундах (default: 30) */
  navigationTimeoutSecs?: number;
  
  /** Максимальное количество повторных попыток (default: 3) */
  maxRequestRetries?: number;
  
  /** Максимальное количество запросов в минуту (default: 200) */
  maxRequestsPerMinute?: number;

  /** SPA delay: задержка для JS рендеринга в ms */
  spaDelayMs?: number;

  /** Включить мониторинг производительности (default: false) */
  enableMonitoring?: boolean;

  /** Порог CPU для предупреждения в % (default: 85) */
  cpuWarningThreshold?: number;

  /** Оставлять CPU на систему в % (default: 10) */
  cpuReservePercent?: number;

  /** Стратегия краулинга (auto|static|spa) */
  strategy?: 'auto' | 'static' | 'spa' | undefined;
}

/**
 * Настройки безопасности
 */
export interface SecurityConfig {
  /** Блокировать приватные IP (SSRF защита) */
  blockPrivateIPs: boolean;
  /** Максимальное количество запросов на домен */
  maxRequestsPerDomain: number;
  /** Разрешённые протоколы */
  allowedProtocols: readonly string[];
}

/**
 * Настройки вывода
 */
export interface OutputConfig {
  /** Директория для сохранения */
  directory: string;
  /** Использовать чистые URL (/about/ → about/index.html) */
  cleanUrls: boolean;
  /** Директория для ассетов */
  assetDirectory: string;
}

/**
 * Опции командной строки
 */
export interface CliOptions {
  /** Глубина краулинга (1-5) */
  depth: number;
  /** Путь к папке для сохранения */
  output: string;
  /** Включать сабдомены */
  includeSubdomains?: boolean;
  /** Глубина для внешних доменов */
  externalDepth?: number;
  /** Стратегия краулинга */
  strategy?: 'auto' | 'static' | 'spa' | undefined;
}

/**
 * Дефолтные значения конфига краулера
 */
export const DEFAULT_CRAWLER_CONFIG: Partial<CrawlerConfig> = {
  maxDepth: 3,
  externalDepth: 0,
  sameDomainOnly: true,
  includeSubdomains: false,
  depthMode: 'crawl',
  maxConcurrency: 10,  // Увеличено для AutoScaledPool
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  viewport: { width: 1920, height: 1080 },
  requestDelay: () => Math.random() * 1000 + 500, // 500-1500ms
  // Таймауты для PlaywrightCrawler
  requestHandlerTimeoutSecs: 180,  // 3 минуты для сложных WebGL страниц
  navigationTimeoutSecs: 30,
  maxRequestRetries: 3,
  maxRequestsPerMinute: 200,  // Rate limiting для защиты от блокировок
  // Мониторинг производительности
  enableMonitoring: true,  // Включено по умолчанию для отладки CPU/memory
  cpuWarningThreshold: 85,
  cpuReservePercent: 10,    // Оставлять 10% CPU на систему
};

/**
 * Дефолтные значения конфига окна
 */
export const DEFAULT_WINDOW_CONFIG: WindowConfig = {
  width: 1400,
  height: 900,
  minWidth: 1000,
  minHeight: 700,
  backgroundColor: '#1a1a2e',
};

/**
 * Дефолтные значения конфига конкурентности
 */
export const DEFAULT_CONCURRENCY_CONFIG: ConcurrencyConfig = {
  assetDownload: 8,
  cssParse: 4,
  fileIo: 6,
};

/**
 * Дефолтные значения конфига производительности
 */
export const DEFAULT_PERFORMANCE_CONFIG: PerformanceConfig = {
  sampleIntervalMs: 1000,
  cpuWarningThreshold: 85,
  cpuCriticalThreshold: 95,
  memoryWarningMb: 1500,
};
