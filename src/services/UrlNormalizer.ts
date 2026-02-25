/**
 * Нормализация URL
 * 
 * Утилиты для работы с URL (DRY — единая логика для всего проекта).
 */

/**
 * Нормализует URL (trailing slash, lowercase)
 */
export function normalizeUrl(url: string): string {
  try {
    const urlObj = new URL(url);
    // Убираем trailing slash из pathname
    urlObj.pathname = urlObj.pathname.replace(/\/$/, '') || '/';
    return urlObj.href;
  } catch {
    throw new Error(`Invalid URL: ${url}`);
  }
}

/**
 * Извлекает домен из URL
 */
export function extractDomain(url: string): string {
  try {
    const urlObj = new URL(url);
    // Извлекаем основной домен (без поддоменов)
    const parts = urlObj.hostname.split('.');
    if (parts.length >= 2) {
      return parts.slice(-2).join('.');
    }
    return urlObj.hostname;
  } catch {
    throw new Error(`Invalid URL: ${url}`);
  }
}

/**
 * Проверяет, являются ли URL same-origin
 * 
 * ВАЖНО: Сравнивает основные домены (без поддоменов).
 * quotes.toscrape.com и toscrape.com будут считаться same-domain.
 */
export function isSameDomain(url1: string, url2: string): boolean {
  try {
    const domain1 = extractDomain(url1);
    const domain2 = extractDomain(url2);
    
    // Для отладки
    // console.log(`isSameDomain: ${url1} (${domain1}) vs ${url2} (${domain2}) = ${domain1 === domain2}`);
    
    return domain1 === domain2;
  } catch {
    return false;
  }
}

/**
 * Конвертирует URL в путь к файлу для локального сервера
 * 
 * Структура:
 * - https://example.com/ → index.html (главный домен в корне)
 * - https://sub.example.com/ → sub.example.com/index.html (субдомены в подпапках)
 * - https://example.com/about → about/index.html
 * - https://sub.example.com/page → sub.example.com/page/index.html
 */
export function urlToFilePath(
  urlOrPath: string,
  searchParams?: URLSearchParams,
  options: { includeQueryString: boolean } = { includeQueryString: true },
  originDomain?: string,  // Основной домен для определения субдоменов
): string {
  // Извлекаем pathname и hostname из полного URL
  let pathOnly: string;
  let hostname: string | null = null;
  
  try {
    const urlObj = new URL(urlOrPath);
    pathOnly = urlObj.pathname;
    hostname = urlObj.hostname;
  } catch {
    // Если не полный URL, используем как path (без hostname)
    pathOnly = urlOrPath;
  }
  
  // Удаляем trailing slash для консистентности
  const normalized = pathOnly.replace(/\/$/, '') || '/';
  
  // Определяем, нужен ли префикс hostname
  let hostPrefix = '';
  if (hostname && originDomain) {
    // Извлекаем основной домен из originDomain
    const originHostname = extractOriginHostname(originDomain);
    if (hostname !== originHostname) {
      // Это субдомен - добавляем hostname как префикс
      hostPrefix = `${hostname}/`;
    }
  }
  
  // Базовый путь
  let basePath: string;
  if (normalized === '/') {
    basePath = hostPrefix ? `${hostPrefix}index.html` : 'index.html';
  } else {
    basePath = hostPrefix 
      ? `${hostPrefix}${normalized.slice(1)}/index.html` 
      : `${normalized.slice(1)}/index.html`;
  }
  
  // Обработка query string для избежания коллизий
  if (options.includeQueryString && searchParams && searchParams.toString()) {
    const queryString = searchParams.toString();
    const queryHash = hashQueryString(queryString);
    const lastSlash = basePath.lastIndexOf('/');
    if (lastSlash > 0) {
      const dir = basePath.slice(0, lastSlash);
      return `${dir}/_q${queryHash}/index.html`;
    }
  }
  
  return basePath;
}

/**
 * Извлекает hostname из URL (для сравнения доменов)
 */
function extractOriginHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/**
 * Хеширование query string (6 символов)
 */
export function hashQueryString(queryString: string): string {
  let hash = 0;
  for (let i = 0; i < queryString.length; i++) {
    const char = queryString.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash).toString(36).slice(0, 6);
}
