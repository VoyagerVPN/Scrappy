/**
 * Asset Skip Patterns
 *
 * Паттерны URL, которые можно безопасно пропустить при скачивании.
 *
 * SOLID: Single Responsibility Principle
 * Отвечает только за определение пропускаемых URL.
 */

/**
 * Проверяет, является ли URL известным проблемным паттерном,
 * который можно безопасно пропустить без ошибки
 */
export function isGracefulSkipUrl(url: string, errorMessage?: string): boolean {
  // Tilda dynamic designs CSS - генерируются на лету, часто 404
  if (url.includes('/t/') && url.includes('/designs/') && url.endsWith('.css')) {
    return true;
  }

  // HTML fallback вместо asset - страница вместо файла
  if (errorMessage?.includes('HTML fallback received')) {
    return true;
  }

  // Wix SPA navigation URLs - это страницы, не assets
  // Проверяем: Wix домен + нет расширения файла = SPA маршрут
  if (isWixSpaNavigation(url)) {
    return true;
  }

  return false;
}

/**
 * Проверяет, является ли URL Wix SPA навигацией
 *
 * Работает для:
 * - Официальных Wix доменов (wix.com, wixsite.com)
 * - Кастомных доменов (проверка по структуре URL)
 */
export function isWixSpaNavigation(url: string): boolean {
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname;

    // Проверяем расширение файла
    const hasExtension = /\.[a-z0-9]{2,4}$/i.test(pathname);
    if (hasExtension) return false;

    // Пустой путь или корень - не SPA navigation
    if (pathname.length <= 1) return false;

    // Официальные Wix домены
    const isWixDomain =
      urlObj.hostname.includes('wix.com') ||
      urlObj.hostname.includes('wixsite.com') ||
      urlObj.hostname.includes('wixstudio.io');

    if (isWixDomain) return true;

    // Для кастомных доменов - проверяем Wix-специфичные паттерны
    // /members-area/, /account/, /settings/ - типичные Wix маршруты
    const wixRoutePatterns = [
      '/members-area/',
      '/account/',
      '/settings/',
      '/profile/',
      '/notifications/',
      '/my-',
      '/_api/',
    ];

    for (const pattern of wixRoutePatterns) {
      if (pathname.includes(pattern)) return true;
    }

    // Общий случай: pathname без расширения файла на Wix сайте
    // Определяем по наличию wixstatic/parastorage в referrer или контексте
    // Для надёжности - возвращаем false для кастомных доменов
    // (ассеты будут обработаны через HTML fallback)

    return false;
  } catch {
    return false;
  }
}
