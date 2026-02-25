/**
 * Content-Type Resolver
 * 
 * Определяет расширение файла по HTTP Content-Type заголовку.
 * Согласно подходу website-scraper.
 * 
 * @see https://github.com/website-scraper/node-website-scraper/blob/master/lib/config/resource-ext-by-type.js
 */

/**
 * Маппинг Content-Type → расширения файла
 */
const CONTENT_TYPE_EXTENSIONS: Record<string, string[]> = {
  'javascript': ['.js'],
  'ecmascript': ['.js'],
  'json': ['.json'],
  'css': ['.css'],
  'html': ['.html'],
  'xml': ['.xml'],
  'svg': ['.svg'],
  'png': ['.png'],
  'jpeg': ['.jpg', '.jpeg'],
  'gif': ['.gif'],
  'webp': ['.webp'],
  'avif': ['.avif'],
  'ico': ['.ico'],
  'woff': ['.woff'],
  'woff2': ['.woff2'],
  'otf': ['.otf'],
  'ttf': ['.ttf'],
  'eot': ['.eot'],
  'mp4': ['.mp4'],
  'webm': ['.webm'],
  'mp3': ['.mp3'],
  'ogg': ['.ogg'],
  'wav': ['.wav'],
  'pdf': ['.pdf'],
  'zip': ['.zip'],
  'gz': ['.gz'],
  'tar': ['.tar'],
};

/**
 * Нормализует Content-Type заголовок
 * 
 * "application/javascript; charset=utf-8" → "application/javascript"
 */
function normalizeContentType(contentType: string): string {
  return contentType
    .toLowerCase()
    .split(';')[0]?.trim() ?? '';
}

/**
 * Извлекает subtype из Content-Type
 * 
 * "application/javascript" → "javascript"
 */
function extractSubtype(normalizedType: string): string {
  const parts = normalizedType.split('/');
  if (parts.length > 1) {
    return parts[1] ?? '';
  }
  return parts[0] ?? '';
}

/**
 * Определяет расширение файла по Content-Type
 * 
 * @param contentType - HTTP Content-Type заголовок
 * @returns расширение с точкой или пустая строка
 */
export function getExtensionByContentType(contentType: string): string {
  if (!contentType) return '';
  
  const normalizedType = normalizeContentType(contentType);
  if (!normalizedType) return '';
  
  const subtype = extractSubtype(normalizedType);
  if (!subtype) return '';
  
  // ПРИОРИТЕТ: Точное совпадение (woff2 !== woff)
  for (const [key, extensions] of Object.entries(CONTENT_TYPE_EXTENSIONS)) {
    if (subtype === key) {
      return extensions[0] ?? '';
    }
  }
  
  // FALLBACK: Частичное совпадение для variants (x-font-woff, vnd.ms-fontobject)
  for (const [key, extensions] of Object.entries(CONTENT_TYPE_EXTENSIONS)) {
    if (subtype.includes(key) || normalizedType.includes(key)) {
      return extensions[0] ?? '';
    }
  }
  
  return '';
}

/**
 * Получает все расширения для данного content-type
 * 
 * @param contentType - HTTP Content-Type заголовок
 * @returns массив расширений с точками
 */
export function getExtensionsForContentType(contentType: string): string[] {
  if (!contentType) return [];
  
  const normalizedType = normalizeContentType(contentType);
  if (!normalizedType) return [];
  
  const subtype = extractSubtype(normalizedType);
  if (!subtype) return [];
  
  // ПРИОРИТЕТ: Точное совпадение (woff2 !== woff)
  for (const [key, extensions] of Object.entries(CONTENT_TYPE_EXTENSIONS)) {
    if (subtype === key) {
      return extensions;
    }
  }
  
  // FALLBACK: Частичное совпадение для variants (x-font-woff, vnd.ms-fontobject)
  for (const [key, extensions] of Object.entries(CONTENT_TYPE_EXTENSIONS)) {
    if (subtype.includes(key) || normalizedType.includes(key)) {
      return extensions;
    }
  }
  
  return [];
}

/**
 * Проверяет, имеет ли путь расширение СООТВЕТСТВУЮЩЕЕ данному content-type
 * 
 * ВАЖНО: Не проверяем "любую точку" — проверяем только известные расширения!
 * 
 * Примеры:
 * - "globe.gl" + javascript → FALSE (.gl НЕ является JS расширением)
 * - "gsap.min.js" + javascript → TRUE (.js является JS расширением)
 * - "@barba/core" + javascript → FALSE (нет точки)
 * 
 * @param pathname - путь к файлу
 * @param contentType - HTTP Content-Type для определения допустимых расширений
 * @returns true если pathname имеет расширение из маппинга для данного content-type
 */
export function hasExtensionForContentType(pathname: string, contentType: string): boolean {
  const validExtensions = getExtensionsForContentType(contentType);
  
  if (validExtensions.length === 0) {
    // Неизвестный content-type — проверяем наличие любого расширения
    const lastSegment = pathname.split('/').pop() ?? '';
    const dotIndex = lastSegment.lastIndexOf('.');
    return dotIndex > 0 && dotIndex < lastSegment.length - 1;
  }
  
  // Проверяем конкретные расширения для данного content-type
  const lowerPath = pathname.toLowerCase();
  for (const ext of validExtensions) {
    if (lowerPath.endsWith(ext)) {
      return true;
    }
  }
  
  return false;
}
