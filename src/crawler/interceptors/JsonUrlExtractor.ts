/**
 * JSON URL Extractor
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Извлекает URL из JSON responses и объектов.
 * 
 * Вынесено из ResourceInterceptor.ts для уменьшения God Score.
 */

import { resolveUrl } from '@core/utils';

/**
 * URL pattern для поиска asset URLs в JSON
 */
const URL_PATTERN = /https?:\/\/[^\s"\'<>]+\.(png|jpg|jpeg|webp|svg|gif|glb|gltf|ktx2|dds|hdr|bin|buf|woff2?|ttf|otf|mp3|wav|mp4|webm|ogg|m4a|aac|flac|json|exr)/gi;

/**
 * Результат извлечения URL из JSON
 */
export interface JsonExtractionResult {
  /** Количество найденных URL */
  count: number;
  /** Список абсолютных URL */
  urls: string[];
}

/**
 * Извлекает URLs из JSON text
 * 
 * Алгоритм:
 * 1. Прямой поиск URL паттернов в строке
 * 2. Парсинг JSON и рекурсивный обход объекта
 * 
 * @param jsonText - текст JSON для анализа
 * @param baseUrl - базовый URL для резолва относительных путей
 * @param hasAssetFn - функция проверки существования ассета (опционально)
 * @returns результат извлечения с количеством и списком URL
 */
export function extractUrlsFromJson(
  jsonText: string,
  baseUrl: string,
  hasAssetFn?: (url: string) => boolean
): JsonExtractionResult {
  const urls: string[] = [];

  try {
    // 1. Прямой поиск URL паттернов в JSON
    const matches = jsonText.match(URL_PATTERN);

    if (matches) {
      for (const url of matches) {
        const absoluteUrl = resolveUrl(url, baseUrl);

        if (absoluteUrl && !hasAssetFn?.(absoluteUrl)) {
          urls.push(absoluteUrl);
        }
      }
    }

    // 2. Парсинг JSON для более глубокого анализа
    const data = JSON.parse(jsonText);
    const deepUrls = findUrlsInObject(data, baseUrl, hasAssetFn);

    for (const url of deepUrls) {
      if (!urls.includes(url)) {
        urls.push(url);
      }
    }

  } catch {
    // Invalid JSON или ошибка парсинга - возвращаем что нашли
  }

  return {
    count: urls.length,
    urls,
  };
}

/**
 * Рекурсивно ищет URLs в объекте
 * 
 * Поддерживает:
 * - Абсолютные URL (http://, https://)
 * - Относительные пути (/assets/, /images/)
 * 
 * @param obj - объект для обхода
 * @param baseUrl - базовый URL для резолва
 * @param hasAssetFn - функция проверки существования ассета
 * @returns список найденных абсолютных URL
 */
function findUrlsInObject(
  obj: unknown,
  baseUrl: string,
  hasAssetFn?: (url: string) => boolean
): string[] {
  const urls: string[] = [];

  const traverse = (value: unknown): void => {
    if (typeof value === 'string') {
      // Проверяем, выглядит ли строка как URL
      if (value.startsWith('http://') || value.startsWith('https://')) {
        const absoluteUrl = resolveUrl(value, baseUrl);
        if (absoluteUrl && !hasAssetFn?.(absoluteUrl)) {
          urls.push(absoluteUrl);
        }
      } else if (value.startsWith('/assets/') || value.startsWith('/images/')) {
        // Относительные пути к ассетам
        const absoluteUrl = resolveUrl(value, baseUrl);
        if (absoluteUrl && !hasAssetFn?.(absoluteUrl)) {
          urls.push(absoluteUrl);
        }
      }
    } else if (Array.isArray(value)) {
      value.forEach(traverse);
    } else if (typeof value === 'object' && value !== null) {
      Object.values(value).forEach(traverse);
    }
  };

  traverse(obj);
  return urls;
}
