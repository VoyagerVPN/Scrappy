/**
 * URL Utilities
 *
 * Общие функции для работы с URL.
 * DRY: вынесено из CssAnalyzer, JsAnalyzer, ResourceInterceptor.
 */

/**
 * Протоколы и префиксы, которые не нужно резолвить
 */
const SKIP_PREFIXES = ['data:', 'blob:', 'javascript:', '#', 'about:'];

/**
 * Резолвит URL относительно baseUrl
 *
 * @param url - URL для резолвинга (может быть относительным или абсолютным)
 * @param baseUrl - Базовый URL для относительных путей
 * @returns Абсолютный URL или null если URL невалидный
 */
export function resolveUrl(url: string, baseUrl: string): string | null {
  // Очищаем от кавычек и whitespace
  const cleaned = url.trim().replace(/['"]/g, '');

  // Пропускаем пустые и слишком короткие
  if (!cleaned || cleaned.length < 2) {
    return null;
  }

  // Пропускаем специальные протоколы
  if (SKIP_PREFIXES.some((prefix) => cleaned.startsWith(prefix))) {
    return null;
  }

  // Пытаемся создать абсолютный URL
  try {
    return new URL(cleaned, baseUrl).href;
  } catch {
    return null;
  }
}

/**
 * Проверяет, является ли строка валидным HTTP/HTTPS URL
 */
export function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Извлекает origin (protocol + hostname + port) из URL
 */
export function extractOrigin(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
