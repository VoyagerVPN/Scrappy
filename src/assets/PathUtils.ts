/**
 * Path Utilities
 * 
 * Утилиты для работы с путями файлов и URL.
 */

import { PathNormalizationService } from '@core/utils/PathNormalizationService';

/**
 * Резолвит путь для страницы (HTML)
 * 
 * Hybrid Structure:
 * - /about → about/index.html
 * - /products/item → products/item/index.html
 * 
 * @param url - URL страницы
 * @param baseUrl - базовый URL сайта
 * @returns локальный путь для HTML файла
 */
export function resolvePagePath(url: string, baseUrl: string): string {
  try {
    const urlObj = new URL(url, baseUrl);
    let pathname = urlObj.pathname;
    
    // Убираем ведущий и trailing слеши
    pathname = pathname.replace(/^\/|\/$/g, '');
    
    // Корневая страница
    if (!pathname || pathname.trim() === '') {
      return 'index.html';
    }
    
    // Нормализуем для FS
    pathname = normalizePathForFs(pathname);
    
    // Добавляем index.html
    return `${pathname}/index.html`;
    
  } catch {
    return 'index.html';
  }
}

/**
 * Резолвит путь для manifest файла
 * 
 * @param outputDir - директория вывода
 * @returns путь к manifest.json
 */
export function resolveManifestPath(outputDir: string): string {
  return `${outputDir}/_system/manifest.json`;
}

/**
 * Извлекает расширение файла
 */
export function getExtension(filename: string): string {
  const parts = filename.split('.');
  if (parts.length > 1) {
    return `.${parts[parts.length - 1]}`;
  }
  return '';
}

/**
 * Проверяет, является ли URL same-origin относительно baseUrl
 * 
 * Расширенная проверка включает сабдомены:
 * - cdn.example.com считается external относительно example.com
 */
export function isSameOriginUrl(url: string, baseUrl: string): boolean {
  try {
    const urlObj = new URL(url);
    const baseUrlObj = new URL(baseUrl);
    return urlObj.origin === baseUrlObj.origin;
  } catch {
    return false;
  }
}

/**
 * Проверяет, является ли URL тем же доменом (включая сабдомены)
 */
export function isSameDomainUrl(url: string, baseUrl: string): boolean {
  try {
    const urlObj = new URL(url);
    const baseUrlObj = new URL(baseUrl);
    
    // Точное совпадение origin
    if (urlObj.origin === baseUrlObj.origin) {
      return true;
    }
    
    // Сабдомен: cdn.example.com -> .example.com
    const baseHostname = baseUrlObj.hostname;
    const urlHostname = urlObj.hostname;
    
    if (urlHostname.endsWith(`.${baseHostname}`)) {
      return true;
    }
    
    return false;
  } catch {
    return false;
  }
}

/**
 * Нормализует путь для файловой системы
 * (заменяет специальные символы, которые могут быть проблематичны)
 * @deprecated Используйте PathNormalizationService.normalizeForFileSystem
 */
export function normalizePathForFs(inputPath: string): string {
  return PathNormalizationService.normalizeForFileSystem(inputPath);
}

/**
 * Определяет тип ресурса по URL
 */
export function getAssetType(url: string): 'page' | 'asset' | 'external' {
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname.toLowerCase();
    
    // HTML pages
    if (pathname.endsWith('.html') || pathname.endsWith('.htm') || 
        !pathname.includes('.') || pathname.endsWith('/')) {
      return 'page';
    }
    
    return 'asset';
  } catch {
    return 'asset';
  }
}
