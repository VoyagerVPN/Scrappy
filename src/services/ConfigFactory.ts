/**
 * Фабрика конфигурации
 * 
 * Создание конфигурации из CLI опций.
 * Поддерживает HTTrack-style depth control options.
 */

import { resolve } from 'path';
import type { AppConfig, CliOptions, CrawlerConfig, SecurityConfig, OutputConfig } from '@core/types/config.types';
import { DEFAULT_CRAWLER_CONFIG, DEFAULT_WINDOW_CONFIG, DEFAULT_CONCURRENCY_CONFIG, DEFAULT_PERFORMANCE_CONFIG } from '@core/types/config.types';
import { getRandomUserAgent } from '@core/constants/user-agents';

/**
 * Создаёт конфигурацию приложения из CLI опций
 */
export function createConfig(baseUrl: string, cliOptions: CliOptions): AppConfig {
  const security = createDefaultSecurityConfig();
  const output = createOutputConfig(cliOptions);
  const crawler = createCrawlerConfig(baseUrl, cliOptions);

  return {
    crawler,
    security,
    output,
    window: DEFAULT_WINDOW_CONFIG,
    concurrency: DEFAULT_CONCURRENCY_CONFIG,
    performance: DEFAULT_PERFORMANCE_CONFIG,
  };
}

/**
 * Создаёт дефолтный конфиг безопасности
 */
export function createDefaultSecurityConfig(): SecurityConfig {
  return {
    blockPrivateIPs: true,
    maxRequestsPerDomain: 1000,
    allowedProtocols: ['http:', 'https:'],
  };
}

/**
 * Создаёт конфиг вывода
 * Всегда возвращает АБСОЛЮТНЫЙ путь в directory
 */
export function createOutputConfig(cliOptions: CliOptions): OutputConfig {
  // Резолвим в абсолютный путь если путь относительный
  const absoluteDir = resolve(process.cwd(), cliOptions.output);
  
  return {
    directory: absoluteDir,
    cleanUrls: true,
    assetDirectory: 'assets',
  };
}

/**
 * Создаёт конфиг краулера с HTTrack-style options
 */
export function createCrawlerConfig(baseUrl: string, cliOptions: CliOptions): CrawlerConfig {
  // Резолвим в абсолютный путь
  const absoluteOutputDir = resolve(process.cwd(), cliOptions.output);
  
  return {
    baseUrl,
    
    // Depth settings
    maxDepth: cliOptions.depth,
    externalDepth: cliOptions.externalDepth ?? DEFAULT_CRAWLER_CONFIG.externalDepth ?? 0,
    
    // Domain policy (HTTrack-style)
    sameDomainOnly: true,  // По умолчанию остаёмся на том же домене
    includeSubdomains: cliOptions.includeSubdomains ?? false,
    
    // Depth mode
    depthMode: 'crawl',  // Используем crawl depth (не path segments)
    
    // Output - всегда абсолютный путь
    outputDir: absoluteOutputDir,
    
    // Browser settings
    userAgent: getRandomUserAgent() ?? DEFAULT_CRAWLER_CONFIG.userAgent!,
    viewport: {
      width: 1280 + Math.floor(Math.random() * 200),
      height: 800 + Math.floor(Math.random() * 200),
    },
    
    // Rate limiting
    requestDelay: () => 2000 + Math.random() * 3000,
    maxConcurrency: DEFAULT_CRAWLER_CONFIG.maxConcurrency ?? 2,
    
    // Crawler strategy
    strategy: cliOptions.strategy,
  };
}

/**
 * Валидирует URL
 */
export function validateUrl(url: string): void {
  try {
    const urlObj = new URL(url);
    if (!['http:', 'https:'].includes(urlObj.protocol)) {
      throw new Error(`Unsupported protocol: ${urlObj.protocol}`);
    }
  } catch {
    throw new Error(`Invalid URL: ${url}`);
  }
}

/**
 * Валидирует опции CLI
 */
export function validateCliOptions(options: CliOptions): void {
  if (options.depth < 1 || options.depth > 5) {
    throw new Error('Depth must be between 1 and 5');
  }
  
  if (options.externalDepth !== undefined && options.externalDepth < 0) {
    throw new Error('External depth must be 0 or greater');
  }
}
