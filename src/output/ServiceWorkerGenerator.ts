/**
 * ServiceWorker Generator
 * 
 * Генерирует ServiceWorker для client-side URL rerouting.
 * Позволяет работать скачанному сайту offline.
 * 
 * Принцип работы:
 * - SW перехватывает fetch запросы
 * - Если URL есть в manifest → возвращает локальный файл
 * - Иначе → продолжает к оригинальному серверу (если онлайн)
 * 
 * SPA Navigation Support:
 * - SW перехватывает navigate requests
 * - Маппит URL paths на статические HTML файлы
 * - Заменяет client-side routing оригинального SPA
 * 
 * Это подход "rerouting instead of rewriting" из pywb.
 */

import type { ILogger } from '@core/interfaces/ILogger';
import type { Manifest } from './ManifestGenerator';
import type { ScrapedPageInfo } from '@core/types/crawler.types';
import { promises as fs } from 'fs';
import path from 'path';

/**
 * Опции генератора
 */
export interface ServiceWorkerGeneratorOptions {
  /** Имя ServiceWorker файла */
  filename?: string;
  /** Путь к manifest */
  manifestPath?: string;
  /** Директория вывода */
  outputDir: string;
  /** Имя кэша */
  cacheName?: string;
  /** Страницы для SPA-навигации (опционально) */
  pages?: ScrapedPageInfo[];
}

/**
 * Default options
 */
const DEFAULT_OPTIONS = {
  filename: 'sw.js',
  manifestPath: '_system/manifest.json',
  cacheName: 'srappy-cache-v1',
  pages: [] as ScrapedPageInfo[],
};

/**
 * ServiceWorker Generator
 */
export class ServiceWorkerGenerator {
  private readonly options: Required<ServiceWorkerGeneratorOptions>;

  constructor(
    options: ServiceWorkerGeneratorOptions,
    private readonly logger: ILogger,
  ) {
    this.options = { 
      ...DEFAULT_OPTIONS, 
      ...options,
    } as Required<ServiceWorkerGeneratorOptions>;
  }

  /**
   * Генерирует ServiceWorker файл
   */
  async generate(manifest: Manifest): Promise<string> {
    const swContent = this.generateServiceWorkerCode(manifest);
    const swPath = path.join(this.options.outputDir, this.options.filename);
    
    await fs.mkdir(path.dirname(swPath), { recursive: true });
    await fs.writeFile(swPath, swContent, 'utf8');
    
    this.logger.info('ServiceWorker generated', {
      path: swPath,
      assetMappingsCount: Object.keys(manifest.mappings).length,
      navigationMappingsCount: this.options.pages.length,
    });
    
    return swPath;
  }

  /**
   * Строит навигационный маппинг для SPA-роутинга
   * 
   * Преобразует список страниц в Record<urlPath, localPath>
   */
  private buildNavigationMap(): Record<string, string> {
    const navigationMap: Record<string, string> = {
      '/': '/index.html',
    };

    for (const page of this.options.pages) {
      try {
        const urlObj = new URL(page.url);
        let urlPath = urlObj.pathname;
        
        // Нормализуем путь: добавляем trailing slash если нет
        if (!urlPath.endsWith('/')) {
          urlPath += '/';
        }
        
        // Нормализуем локальный путь: добавляем ведущий слеш
        let localPath = page.localPath;
        if (!localPath.startsWith('/')) {
          localPath = '/' + localPath;
        }
        
        navigationMap[urlPath] = localPath;
        
        if (this.logger.debug) {
          this.logger.debug('Navigation mapping added', {
            urlPath,
            localPath,
          });
        }
      } catch (error) {
        this.logger.warn('Invalid page URL, skipping navigation mapping', {
          url: page.url,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return navigationMap;
  }

  /**
   * Проверяет, нужен ли SPA-навигация (есть ли страницы кроме корневой)
   */
  private hasSpaNavigation(): boolean {
    return this.options.pages.length > 0;
  }

  /**
   * Генерирует JavaScript код ServiceWorker'а
   */
  private generateServiceWorkerCode(manifest: Manifest): string {
    const assetMappingsJson = JSON.stringify(manifest.mappings, null, 2);
    const hasSpaNav = this.hasSpaNavigation();
    const navigationMapJson = hasSpaNav 
      ? JSON.stringify(this.buildNavigationMap(), null, 2)
      : '{}';
    
    return `/**
 * Srappy ServiceWorker
 * 
 * Автоматически сгенерированный ServiceWorker для offline доступа.
 * Перехватывает запросы и возвращает локальные файлы из manifest.
 * 
 * Версия manifest: ${manifest.version}
 * Asset маппингов: ${Object.keys(manifest.mappings).length}
 * Navigation маппингов: ${hasSpaNav ? this.options.pages.length : 0}
 * 
 * SPA Navigation: ${hasSpaNav ? 'ENABLED' : 'DISABLED'}
 */

const CACHE_NAME = '${this.options.cacheName}';
const MANIFEST_PATH = '${this.options.manifestPath}';

// Asset маппинги: оригинальный URL → локальный путь
const ASSET_MAPPINGS = ${assetMappingsJson};

// Navigation маппинги для SPA: URL path → HTML файл
const NAVIGATION_MAP = ${navigationMapJson};

// Паттерны для игнорирования (не перехватывать)
const IGNORE_PATTERNS = [
  /^chrome-extension:/,
  /^moz-extension:/,
  /\\\\/sw\\\\.js$/,
  /\\\\/manifest\\\\.json$/,
];

/**
 * Установка ServiceWorker
 */
self.addEventListener('install', (event) => {
  console.log('[SW] Installing ServiceWorker');
  
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('[SW] Cache opened');
        // Кэшируем все локальные файлы из маппингов
        const localPaths = [...new Set(Object.values(ASSET_MAPPINGS))];
        // Кэшируем только существующие файлы
        return Promise.allSettled(
          localPaths.map(p => 
            cache.add('/' + p).catch(e => console.warn('[SW] Failed to cache:', p, e))
          )
        );
      })
      .then(() => {
        console.log('[SW] Caching complete');
        return self.skipWaiting();
      })
      .catch((error) => {
        console.error('[SW] Cache failed:', error);
      })
  );
});

/**
 * Активация ServiceWorker
 */
self.addEventListener('activate', (event) => {
  console.log('[SW] Activating ServiceWorker');
  
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => {
            console.log('[SW] Deleting old cache:', name);
            return caches.delete(name);
          })
      );
    }).then(() => {
      console.log('[SW] ServiceWorker activated');
      return self.clients.claim();
    })
  );
});

/**
 * Перехват fetch запросов
 * 
 * Приоритет обработки:
 * 1. Navigation requests (SPA routing) — если есть NAVIGATION_MAP
 * 2. Same-origin requests — пропускаем
 * 3. External asset requests — маппим на локальные файлы
 */
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  
  // 1. SPA Navigation: перехватываем navigate requests для роутинга
  if (request.mode === 'navigate' && Object.keys(NAVIGATION_MAP).length > 0) {
    const targetPath = NAVIGATION_MAP[url.pathname];
    
    if (targetPath) {
      console.log('[SW] SPA Navigation:', url.pathname, '->', targetPath);
      event.respondWith(serveLocal(targetPath, request));
      return;
    }
    
    // Если путь не найден в карте — пробуем добавить trailing slash
    const pathWithSlash = url.pathname.endsWith('/') ? url.pathname : url.pathname + '/';
    const targetWithSlash = NAVIGATION_MAP[pathWithSlash];
    
    if (targetWithSlash) {
      console.log('[SW] SPA Navigation (normalized):', pathWithSlash, '->', targetWithSlash);
      event.respondWith(serveLocal(targetWithSlash, request));
      return;
    }
    
    // Fallback на главную страницу для SPA
    console.log('[SW] SPA Navigation fallback to index.html for:', url.pathname);
    event.respondWith(serveLocal('/index.html', request));
    return;
  }
  
  // 2. Не перехватываем navigation если нет SPA-маппингов
  if (request.mode === 'navigate') {
    return;
  }
  
  // 3. Не перехватываем same-origin requests
  if (url.origin === self.location.origin) {
    return;
  }
  
  // 4. Игнорируем определённые паттерны
  if (IGNORE_PATTERNS.some(pattern => pattern.test(url.href))) {
    return;
  }
  
  // 5. Ищем в asset маппингах
  const localPath = findLocalPath(url.href);
  
  if (localPath) {
    console.log('[SW] Rerouting external:', url.href, '->', localPath);
    event.respondWith(serveLocal(localPath, request));
  }
});

/**
 * Ищет локальный путь для URL в asset маппингах
 */
function findLocalPath(url) {
  // Точное совпадение
  if (ASSET_MAPPINGS[url]) {
    return ASSET_MAPPINGS[url];
  }
  
  // Убираем query params и пробуем снова
  const urlWithoutQuery = url.split('?')[0];
  if (ASSET_MAPPINGS[urlWithoutQuery]) {
    return ASSET_MAPPINGS[urlWithoutQuery];
  }
  
  // Ищем по pathname
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname;
    
    for (const [originalUrl, localPath] of Object.entries(ASSET_MAPPINGS)) {
      try {
        const originalPathname = new URL(originalUrl).pathname;
        if (originalPathname === pathname) {
          return localPath;
        }
      } catch {
        // Невалидный URL в маппинге - пропускаем
      }
    }
  } catch {
    // Невалидный URL - пропускаем
  }
  
  return null;
}

/**
 * Отдаёт локальный файл
 */
async function serveLocal(localPath, request) {
  const cache = await caches.open(CACHE_NAME);
  
  // Сначала проверяем кэш
  const cached = await cache.match(localPath);
  if (cached) {
    return cached;
  }
  
  // Если нет в кэше - загружаем с сервера
  try {
    const response = await fetch(localPath);
    if (response.ok) {
      // Кэшируем для будущего использования
      cache.put(localPath, response.clone());
      return response;
    }
  } catch (error) {
    console.error('[SW] Failed to fetch local:', localPath, error);
  }
  
  // Fallback - возвращаем 404
  return new Response('Not found', { status: 404 });
}

console.log('[SW] ServiceWorker loaded');
`;
  }

  /**
   * Генерирует HTML для регистрации ServiceWorker
   */
  generateRegistrationScript(): string {
    return `
<script>
// ServiceWorker Registration - deferred to not block page load
window.addEventListener('load', function() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/${this.options.filename}')
      .then(function(registration) {
        console.log('SW registered:', registration.scope);
      })
      .catch(function(error) {
        console.log('SW registration failed:', error);
      });
  }
});
</script>
`;
  }

  /**
   * Добавляет регистрацию SW в HTML
   */
  async injectRegistrationIntoHtml(htmlPath: string): Promise<void> {
    let html = await fs.readFile(htmlPath, 'utf8');
    
    // Проверяем, не добавлена ли уже регистрация
    if (html.includes('navigator.serviceWorker.register')) {
      this.logger.info('ServiceWorker registration already exists', { path: htmlPath });
      return;
    }
    
    const registrationScript = this.generateRegistrationScript();
    
    // Добавляем перед </body>
    const bodyCloseIndex = html.lastIndexOf('</body>');
    if (bodyCloseIndex !== -1) {
      html = html.slice(0, bodyCloseIndex) + registrationScript + html.slice(bodyCloseIndex);
    } else {
      // Если нет </body>, добавляем в конец
      html += registrationScript;
    }
    
    await fs.writeFile(htmlPath, html, 'utf8');
    
    this.logger.info('ServiceWorker registration injected', { path: htmlPath });
  }
}
