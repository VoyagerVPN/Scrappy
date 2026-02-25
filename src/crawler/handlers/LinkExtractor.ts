/**
 * Извлечение ссылок из HTML
 * 
 * Извлекает все ссылки из HTML с фильтрацией по same-domain.
 */

import { normalizeUrl, isSameDomain } from '@services/UrlNormalizer';

/**
 * Паттерны для извлечения href атрибутов
 */
const HREF_PATTERN = /href=["']([^"']+)["']/gi;

/**
 * Протоколы, которые пропускаем
 */
const SKIP_PROTOCOLS = [
  'javascript:',
  'mailto:',
  'tel:',
  'ftp:',
  'data:',
];

/**
 * Расширения файлов ассетов (не страницы)
 */
const ASSET_EXTENSIONS = [
  '.css', '.js', '.mjs', '.json', '.webmanifest',
  '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.ico', '.bmp',
  '.woff', '.woff2', '.ttf', '.eot', '.otf',
  '.mp3', '.mp4', '.webm', '.ogg', '.wav',
  '.pdf', '.zip', '.tar', '.gz',
];

/**
 * Проверяет, является ли URL ссылкой на ассет (не страницу)
 */
function isAssetUrl(url: string): boolean {
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname.toLowerCase();
    return ASSET_EXTENSIONS.some(ext => pathname.endsWith(ext));
  } catch {
    return false;
  }
}

/**
 * Извлекает ссылки из HTML
 * 
 * @param html - HTML содержимое
 * @param baseUrl - базовый URL для резолвинга относительных ссылок
 * @param originDomain - основной домен для same-domain фильтрации
 * @returns массив нормализованных URL
 */
export function extractLinks(html: string, baseUrl: string, originDomain?: string): string[] {
  const links: Set<string> = new Set();
  const domainForFilter = originDomain ?? baseUrl;
  
  // Извлекаем все href атрибуты
  let match: RegExpExecArray | null;
  
  // Сбрасываем regex
  HREF_PATTERN.lastIndex = 0;
  
  while ((match = HREF_PATTERN.exec(html)) !== null) {
    const href = match[1];
    
    if (!href) {
      continue;
    }
    
    // Пропускаем пустые ссылки
    if (href.trim() === '' || href === '#') {
      continue;
    }
    
    // Пропускаем нежелательные протоколы
    const lowerHref = href.toLowerCase();
    if (SKIP_PROTOCOLS.some(protocol => lowerHref.startsWith(protocol))) {
      continue;
    }
    
    // Пропускаем якоря
    if (href.startsWith('#')) {
      continue;
    }
    
    // Нормализуем и фильтруем URL
    try {
      const fullUrl = new URL(href, baseUrl).href;
      
      // Проверяем протокол (только http и https)
      const urlObj = new URL(fullUrl);
      if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
        continue;
      }
      
      // Пропускаем ссылки на файлы ассетов
      if (isAssetUrl(fullUrl)) {
        continue;
      }
      
      // Только same-domain ссылки (используем originDomain для фильтрации)
      if (isSameDomain(fullUrl, domainForFilter)) {
        links.add(normalizeUrl(fullUrl));
      }
    } catch {
      // Invalid URL — пропускаем
    }
  }
  
  return Array.from(links);
}

/**
 * Извлекает ссылки из HTML с учётом глубины
 * 
 * @param html - HTML содержимое
 * @param baseUrl - базовый URL
 * @param originDomain - основной домен для фильтрации
 * @param currentDepth - текущая глубина
 * @param maxDepth - максимальная глубина
 * @returns массив нормализованных URL, отфильтрованных по глубине
 */
export function extractLinksFiltered(
  html: string,
  baseUrl: string,
  originDomain: string,
  currentDepth: number,
  maxDepth: number,
): string[] {
  const allLinks = extractLinks(html, baseUrl, originDomain);
  
  // Если достигнута максимальная глубина — возвращаем пустой массив
  if (currentDepth >= maxDepth) {
    return [];
  }
  
  // Фильтруем по глубине
  return allLinks.filter(url => {
    const depth = getUrlDepth(url, baseUrl);
    return depth <= maxDepth;
  });
}

/**
 * Вычисляет глубину URL относительно базового
 */
function getUrlDepth(url: string, baseUrl: string): number {
  try {
    const urlObj = new URL(url, baseUrl);
    const pathSegments = urlObj.pathname
      .split('/')
      .filter(segment => segment.length > 0);
    return pathSegments.length;
  } catch {
    return 0;
  }
}
