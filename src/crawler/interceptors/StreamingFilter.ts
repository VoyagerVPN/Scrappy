/**
 * Streaming Filter
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Фильтрует streaming и нежелательные запросы.
 * 
 * Проблема: CDP Fetch interceptor пытается перехватить streaming URLs
 * (Vimeo CDN, video adaptive streaming), что приводит к:
 * - TLS errors
 * - 120s timeouts
 * - Накоплению Buffer в памяти
 * 
 * Решение: Пропускать streaming URLs до перехвата.
 */

import type { IRequestFilter } from '@core/interfaces/IRequestFilter';

/**
 * Домены streaming CDN
 */
const STREAMING_DOMAINS: readonly string[] = [
  // Vimeo streaming
  'vod-adaptive-ak.vimeocdn.com',
  'skyfire.vimeocdn.com',
  'vod-progressive-ak.vimeocdn.com',
  // YouTube
  'manifest.googlevideo.com',
  'googlevideo.com',
];

/**
 * Паттерны URL для пропуска
 */
const SKIP_PATTERNS: readonly RegExp[] = [
  /\.m3u8$/i,
  /\.mpd$/i,
  /\/playlist\//i,
  /\/manifest\./i,
  /\/hls\//i,
  /\/dash\//i,
  /vimeocdn\.com\/.*\/playlist\//i,
  /adaptive/i,
  // Google internal scripts (xjs) - динамические сборки с огромными query params
  // Вызывают ENOENT из-за превышения MAX_PATH на Windows
  /\/xjs\/_/i,
];

/**
 * Причины пропуска
 */
const SKIP_REASONS: Record<string, string> = {
  'm3u8': 'HLS playlist (.m3u8)',
  'mpd': 'DASH manifest (.mpd)',
  'playlist': 'Playlist URL',
  'manifest': 'Manifest URL',
  'hls': 'HLS streaming',
  'dash': 'DASH streaming',
  'vimeocdn': 'Vimeo playlist',
  'adaptive': 'Adaptive streaming',
  'xjs': 'Google internal script (xjs)',
};

/**
 * Streaming Filter - фильтрует streaming запросы
 */
export class StreamingFilter implements IRequestFilter {
  /**
   * Проверяет, нужно ли пропустить запрос
   */
  shouldSkip(url: string, resourceType: string): boolean {
    // Проверяем домены streaming CDN
    for (const domain of STREAMING_DOMAINS) {
      if (url.includes(domain)) {
        return true;
      }
    }

    // Проверяем паттерны URL
    for (const pattern of SKIP_PATTERNS) {
      if (pattern.test(url)) {
        return true;
      }
    }

    // Пропускаем video/audio streaming по типу ресурса
    // Но НЕ пропускаем Media, если это не streaming
    if (resourceType === 'Media') {
      // Проверяем, является ли это streaming playlist
      if (url.includes('.m3u8') || url.includes('.mpd') || url.includes('/playlist/')) {
        return true;
      }
    }

    return false;
  }

  /**
   * Возвращает причину пропуска запроса
   */
  getSkipReason(url: string): string | null {
    // Проверяем домены
    for (const domain of STREAMING_DOMAINS) {
      if (url.includes(domain)) {
        return `Streaming CDN domain: ${domain}`;
      }
    }

    // Проверяем паттерны и возвращаем причины
    for (const [key, reason] of Object.entries(SKIP_REASONS)) {
      if (url.toLowerCase().includes(key)) {
        return reason;
      }
    }

    return null;
  }
}
