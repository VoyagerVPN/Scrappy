/**
 * Скачиватель ассетов
 * 
 * Загрузка файлов с retry логикой через p-retry.
 * 
 * ВАЖНО: Принимает baseUrl для корректного определения canonical CDN
 * Согласно ARCHITECTURE_CANONICAL_CDN.md - canonical CDN ресурсы
 * должны сохраняться в assets/ (не _external/)
 */

import pRetry, { AbortError } from 'p-retry';
import type { AssetDownloadResult, AssetEntry } from '@core/types/asset.types';
import type { AssetPathOptions } from '@core/types/output.types';
import { resolveAssetPath } from './AssetPathResolver';
import type { ILogger } from '@core/interfaces/ILogger';
import type { DomainRateLimiter } from '@core/concurrency/DomainRateLimiter';

/**
 * Опции для скачивания ассета
 */
export interface DownloadOptions extends AssetPathOptions {
  /** Timeout в миллисекундах */
  timeout?: number;
  /** Logger для вывода сообщений */
  logger?: ILogger;
  /** Per-domain rate limiter (опционально) */
  rateLimiter?: DomainRateLimiter;
}

/**
 * Результат успешного скачивания внутри pRetry
 */
interface DownloadSuccess {
  buffer: Buffer;
  contentType: string;
}

/**
 * Скачивает файл по URL с retry логикой через p-retry
 * 
 * @param url - URL файла для скачивания
 * @param options - опции включая baseUrl для canonical CDN detection
 */
export async function downloadAsset(
  url: string,
  options?: DownloadOptions
): Promise<AssetDownloadResult> {
  // Если предоставлен rate limiter, используем его
  if (options?.rateLimiter) {
    return options.rateLimiter.run(url, () => downloadAssetInternal(url, options));
  }
  
  return downloadAssetInternal(url, options);
}

/**
 * Внутренняя функция скачивания (без rate limiting)
 */
async function downloadAssetInternal(
  url: string,
  options?: DownloadOptions
): Promise<AssetDownloadResult> {
  const timeoutMs = options?.timeout ?? 120000; // 2 минуты для больших файлов
  const logger = options?.logger;
  
  try {
    const result = await pRetry<DownloadSuccess>(
      async () => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
        
        try {
          const response = await fetch(url, {
            signal: controller.signal,
            redirect: 'follow',
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept': '*/*',
              'Accept-Language': 'en-US,en;q=0.9',
              'Referer': options?.baseUrl ?? '',
            },
          });
          
          clearTimeout(timeoutId);
          
          // 404 - не retry (AbortError прерывает попытки)
          if (response.status === 404) {
            throw new AbortError(`Not Found: ${url}`);
          }
          
          // 401, 403 - не retry
          if (response.status === 401 || response.status === 403) {
            throw new AbortError(`Access Denied (${response.status}): ${url}`);
          }
          
          // 429, 5xx - retry
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
          }
          
          // Получаем content-type ДО чтения body
          const contentType = response.headers.get('content-type') ?? 'application/octet-stream';
          
          const arrayBuffer = await response.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);
          
          // Проверяем, что не получили HTML вместо ожидаемого контента
          // Некоторые серверы возвращают 200 OK с HTML fallback страницей вместо 404
          if (isHtmlContent(buffer, contentType, url)) {
            throw new AbortError(`HTML fallback received instead of asset: ${url}`);
          }
          
          return { buffer, contentType };
          
        } catch (error) {
          clearTimeout(timeoutId);
          
          // AbortError должен пробрасываться без изменений
          if (error instanceof AbortError) {
            throw error;
          }
          
          // Timeout error
          if (error instanceof Error && error.name === 'AbortError') {
            throw new Error(`Timeout after ${timeoutMs}ms: ${url}`);
          }
          
          throw error;
        }
      },
      {
        retries: 5,
        factor: 2,           // Exponential: 2s, 4s, 8s, 16s, 32s
        minTimeout: 2000,    // Минимум 2 секунды
        maxTimeout: 60000,   // Максимум 60 секунд
        randomize: true,     // Jitter для предотвращения thundering herd
        onFailedAttempt: (failedAttempt) => {
          logger?.warn('Download attempt failed', {
            url: url.substring(0, 100),
            attempt: failedAttempt.attemptNumber,
            retriesLeft: failedAttempt.retriesLeft,
            error: String(failedAttempt),
          });
        },
      }
    );
    
    // Успешное скачивание - используем реальный content-type
    const localPath = resolveAssetPath(url, { ...options, contentType: result.contentType });
    
    const entry: AssetEntry = {
      originalUrl: url,
      localPath,
      contentType: result.contentType,
      size: result.buffer.byteLength,
      downloaded: true,
    };
    
    return {
      success: true,
      entry,
      buffer: result.buffer,
    };
    
  } catch (error) {
    // Создаём failed entry
    const entry = createFailedEntry(url, options);
    
    if (error instanceof AbortError) {
      // 404, 401, 403 - не retryable
      return {
        success: false,
        entry,
        error: new Error(error.message),
      };
    }
    
    // Все попытки исчерпаны
    return {
      success: false,
      entry,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}

/**
 * Создаёт запись о неудачном скачивании
 */
function createFailedEntry(url: string, options?: AssetPathOptions): AssetEntry {
  return {
    originalUrl: url,
    localPath: resolveAssetPath(url, options),
    contentType: '',
    size: 0,
    downloaded: false,
  };
}

/**
 * Проверяет, является ли контент HTML вместо ожидаемого бинарного файла
 * 
 * Некоторые серверы (особенно SPA с fallback) возвращают 200 OK с HTML
 * страницей вместо 404 для несуществующих файлов.
 * 
 * @param buffer - буфер с контентом
 * @param contentType - HTTP Content-Type заголовок
 * @param url - оригинальный URL для проверки расширения
 * @returns true если контент является HTML вместо ожидаемого файла
 */
function isHtmlContent(buffer: Buffer, contentType: string, url: string): boolean {
  // Если content-type явно text/html - это HTML
  if (contentType.toLowerCase().includes('text/html')) {
    // Но если URL заканчивается на .html - это нормально
    if (url.toLowerCase().endsWith('.html') || url.toLowerCase().endsWith('.htm')) {
      return false;
    }
    return true;
  }
  
  // Проверяем первые байты на HTML сигнатуры
  if (buffer.length < 10) return false;
  
  const firstBytes = buffer.slice(0, 100).toString('utf8').toLowerCase();
  
  // Проверяем HTML сигнатуры
  const htmlSignatures = [
    '<!doctype html',
    '<html',
    '<head>',
    '<!doctype>',
  ];
  
  for (const sig of htmlSignatures) {
    if (firstBytes.includes(sig)) {
      // Это HTML, но проверим, что URL не ожидает HTML
      const lowerUrl = url.toLowerCase();
      const isExpectedHtml = lowerUrl.endsWith('.html') || 
                             lowerUrl.endsWith('.htm') ||
                             lowerUrl.endsWith('.xhtml');
      
      if (!isExpectedHtml) {
        return true; // HTML вместо ожидаемого бинарного файла
      }
    }
  }
  
  return false;
}
