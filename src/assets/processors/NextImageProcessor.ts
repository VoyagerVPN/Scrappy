/**
 * Обработчик Next.js изображений
 * 
 * Обработка /_next/image?url=... паттернов.
 */

/**
 * Извлекает оригинальный URL из /_next/image
 */
export function extractOriginalUrl(nextImageUrl: string, baseUrl: string): string | null {
  try {
    const urlObj = new URL(nextImageUrl);
    
    // Проверяем, что это /_next/image
    if (!urlObj.pathname.includes('/_next/image')) {
      return null;
    }
    
    // Извлекаем параметр url
    const originalPath = urlObj.searchParams.get('url');
    if (!originalPath) {
      return null;
    }
    
    // Формируем полный URL
    return new URL(originalPath, baseUrl).toString();
  } catch {
    return null;
  }
}
