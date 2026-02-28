/**
 * Wix Route Extractor
 * 
 * Извлекает маршруты из Wix JSON API ответов.
 * Согласно ADR-002: Network Layer Extraction.
 */

import type { Page } from 'playwright';
import type { ILogger } from '@core/interfaces/ILogger';

/**
 * Результат извлечения маршрутов
 */
export interface WixRoutesResult {
  routes: string[];
  pageIds: string[];
  jsonUrls: string[];
}

/**
 * Извлекает маршруты Wix из JSON ответа
 */
export function extractWixRoutesFromJson(json: unknown, _baseUrl: string): string[] {
  const routes: string[] = [];
  
  if (!json || typeof json !== 'object') return routes;
  
  const obj = json as Record<string, unknown>;
  
  // Pattern 1: router.routes
  if (obj.router && typeof obj.router === 'object') {
    const router = obj.router as Record<string, unknown>;
    if (router.routes && typeof router.routes === 'object') {
      routes.push(...Object.keys(router.routes));
    }
  }
  
  // Pattern 2: pages object
  if (obj.pages && typeof obj.pages === 'object') {
    routes.push(...Object.keys(obj.pages));
  }
  
  // Pattern 3: pageList
  if (obj.pageList && Array.isArray(obj.pageList)) {
    obj.pageList.forEach((page: unknown) => {
      if (page && typeof page === 'object') {
        const p = page as Record<string, unknown>;
        if (p.url && typeof p.url === 'string') {
          routes.push(p.url);
        }
      }
    });
  }
  
  // Нормализация маршрутов
  return routes
    .map(route => {
      if (route.startsWith('/')) return route;
      if (route.startsWith('http')) return route;
      return `/${route}`;
    })
    .filter(route => route.length > 1 && !route.includes('.'));
}

/**
 * Извлекает маршруты из HTML страницы
 */
export function extractWixRoutesFromHtml(html: string): string[] {
  const routes: string[] = [];
  
  // Pattern 1: Навигационные ссылки
  const hrefMatches = html.matchAll(/href="([^"]+)"/g);
  for (const match of hrefMatches) {
    const href = match[1];
    if (href && href.startsWith('/') && !href.includes('.') && href.length > 1) {
      routes.push(href);
    }
  }
  
  // Pattern 2: JSON в script тегах
  const scriptMatches = html.matchAll(/<script[^>]*>(.*?)<\/script>/gs);
  for (const match of scriptMatches) {
    const content = match[1];
    if (content && (content.includes('"pageUrl"') || content.includes('"route"'))) {
      try {
        // Пытаемся найти URL паттерны
        const urlPatterns = content.match(/"pageUrl"\s*:\s*"([^"]+)"/g);
        if (urlPatterns) {
          urlPatterns.forEach(p => {
            const url = p.replace(/"pageUrl"\s*:\s*"/, '').replace(/"$/, '');
            if (url && url.startsWith('/')) {
              routes.push(url);
            }
          });
        }
      } catch {
        // Ignore parse errors
      }
    }
  }
  
  return [...new Set(routes)];
}

/**
 * Wix Route Extractor class
 */
export class WixRouteExtractor {
  constructor(private readonly logger: ILogger) {}
  
  /**
   * Извлекает маршруты из страницы
   */
  async extractRoutes(page: Page, _baseUrl: string): Promise<WixRoutesResult> {
    const routes: string[] = [];
    const pageIds: string[] = [];
    const jsonUrls: string[] = [];
    
    try {
      // Извлекаем из HTML
      const html = await page.content();
      const htmlRoutes = extractWixRoutesFromHtml(html);
      routes.push(...htmlRoutes);
      
      // Извлекаем из window.__INITIAL_STATE__
      const stateRoutes = await page.evaluate(() => {
        const r: string[] = [];
        
        // @ts-ignore
        const state = window.__INITIAL_STATE__;
        if (state?.router?.routes) {
          r.push(...Object.keys(state.router.routes));
        }
        
        // @ts-ignore
        const pages = window.__PAGES__;
        if (pages) {
          r.push(...Object.keys(pages));
        }
        
        return r;
      });
      
      routes.push(...stateRoutes);
      
      this.logger.info('Wix routes extracted', {
        htmlRoutes: htmlRoutes.length,
        stateRoutes: stateRoutes.length,
        total: routes.length
      });
      
    } catch (error) {
      this.logger.warn('Wix route extraction failed', {
        error: error instanceof Error ? error.message : String(error)
      });
    }
    
    // Уникализация
    const uniqueRoutes = [...new Set(routes)];
    
    return {
      routes: uniqueRoutes,
      pageIds,
      jsonUrls
    };
  }
}
