/**
 * Canonical CDN Strategy
 * 
 * Определяет, какие CDN должны сохраняться как "canonical" (без префикса _external/).
 * Это критично для сайтов типа Lusion, где lusion.dev является CDN для lusion.co,
 * но JS ожидает ресурсы по относительным путям (/assets/...).
 * 
 * SOLID:
 * - Single Responsibility: Определяет только canonical правила
 * - Open/Closed: Можно добавлять новые CDN пары без изменения логики
 * - Liskov Substitution: Можно заменить на другую стратегию
 * - Interface Segregation: Минимальный интерфейс
 * - Dependency Inversion: Зависит от абстракции (конфигурации)
 */

/**
 * Пара "сайт ↔ CDN"
 */
export interface CanonicalCdnPair {
  /** Основной домен сайта (например, lusion.co) */
  siteDomain: string;
  /** CDN домен, который содержит те же ресурсы (например, lusion.dev) */
  cdnDomain: string;
  /** Паттерны путей, которые должны быть canonical (например, /assets/*) */
  pathPatterns?: RegExp[];
}

/**
 * Предустановленные canonical CDN пары
 * 
 * ВАЖНО: Эти CDN используются сайтами как "виртуальное продолжение"
 * того же сайта, поэтому ресурсы должны сохраняться без префикса _external/
 */
export const CANONICAL_CDN_PAIRS: CanonicalCdnPair[] = [
  {
    siteDomain: 'lusion.co',
    cdnDomain: 'lusion.dev',
    // Все пути начинающиеся с /assets/ должны быть canonical
    pathPatterns: [/^\/assets\//],
  },
  // Можно добавить другие пары:
  // { siteDomain: 'example.com', cdnDomain: 'cdn.example.com', pathPatterns: [/^\/assets\//] },
];

/**
 * Проверяет, является ли URL canonical для данного baseUrl
 * 
 * @param url - URL ресурса
 * @param baseUrl - базовый URL сайта
 * @param pairs - список canonical CDN пар (default: CANONICAL_CDN_PAIRS)
 * @returns true если URL должен сохраняться без префикса _external/
 */
export function isCanonicalCdn(
  url: string,
  baseUrl: string,
  pairs: CanonicalCdnPair[] = CANONICAL_CDN_PAIRS
): boolean {
  try {
    const urlObj = new URL(url);
    const baseUrlObj = new URL(baseUrl);
    
    const siteDomain = baseUrlObj.hostname;
    const cdnDomain = urlObj.hostname;
    const pathname = urlObj.pathname;
    
    // Ищем подходящую пару
    for (const pair of pairs) {
      // Проверяем, что мы на сайте из пары
      if (siteDomain !== pair.siteDomain) {
        continue;
      }
      
      // Проверяем, что URL с CDN из пары
      if (cdnDomain !== pair.cdnDomain) {
        continue;
      }
      
      // Проверяем path patterns (если есть)
      if (pair.pathPatterns && pair.pathPatterns.length > 0) {
        const matchesPattern = pair.pathPatterns.some(pattern => pattern.test(pathname));
        if (!matchesPattern) {
          continue;
        }
      }
      
      // Все проверки пройдены - это canonical CDN
      return true;
    }
    
    return false;
  } catch {
    return false;
  }
}

/**
 * Получает список всех canonical CDN доменов для сайта
 * 
 * @param siteDomain - домен сайта
 * @returns список CDN доменов
 */
export function getCanonicalCdnsForSite(siteDomain: string): string[] {
  return CANONICAL_CDN_PAIRS
    .filter(pair => pair.siteDomain === siteDomain)
    .map(pair => pair.cdnDomain);
}
