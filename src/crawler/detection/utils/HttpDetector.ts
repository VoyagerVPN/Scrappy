/**
 * HttpDetector — утилита HTTP детекции
 *
 * SOLID: Single Responsibility — только HTTP запросы для детекции
 */

import type { SiteDetectorConfig, PlatformPatterns, QuickDetectionResult } from '../types';

/**
 * HTTP детектор для быстрой проверки по headers
 */
export class HttpDetector {
  private readonly timeout: number;

  constructor(config: SiteDetectorConfig) {
    this.timeout = config.timeout ?? 10000;
  }

  /**
   * Получает HTML по URL
   */
  async fetchHtml(url: string): Promise<string> {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(this.timeout),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    return response.text();
  }

  /**
   * Быстрая детекция по HTTP headers
   */
  async detectFromHeaders(
    url: string,
    patterns: PlatformPatterns[],
  ): Promise<QuickDetectionResult> {
    try {
      const response = await fetch(url, {
        method: 'HEAD',
        signal: AbortSignal.timeout(this.timeout),
      });

      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headers[key.toLowerCase()] = value;
      });

      // Проверка по headers для каждой платформы
      for (const platform of patterns) {
        for (const [headerName, pattern] of Object.entries(platform.headerPatterns)) {
          const headerValue = headers[headerName.toLowerCase()];
          if (headerValue && pattern.test(headerValue)) {
            return {
              type: platform.name,
              category: platform.category,
              needsFullAnalysis: false,
              confidence: 0.8,
            };
          }
        }
      }

      return {
        type: 'static',
        category: 'static',
        needsFullAnalysis: true,
        confidence: 0.4,
      };
    } catch {
      return {
        type: 'static',
        category: 'static',
        needsFullAnalysis: true,
        confidence: 0.3,
      };
    }
  }
}
