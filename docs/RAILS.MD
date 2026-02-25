# RAILS.MD — Спецификация проекта Srappy

---

## 1. Что за проект?

**Srappy** — CLI утилита для скраппинга фронтенда современных веб-сайтов с сохранением всех ассетов, необходимых для локальной работы offline.

### Технический стек

```
┌─────────────────────────────────────────────────────────────┐
│                      CLI Layer                               │
│  commander — парсинг аргументов командной строки            │
└─────────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────────┐
│                    Crawler Core                              │
│  crawlee + @crawlee/playwright — ядро краулера              │
│  playwright — браузерная автоматизация для SPA              │
└─────────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────────┐
│                   Processing Layer                           │
│  postcss + postcss-value-parser — обработка CSS             │
└─────────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────────┐
│                    Output Layer                              │
│  File System — сохранение HTML + ассетов                    │
└─────────────────────────────────────────────────────────────┘
```

### Зависимости (оптимизированный стек)

| Пакет | Версия | Назначение | Примечание |
|-------|--------|------------|------------|
| `crawlee` | 3.16.0 | Ядро краулера (request queue, retry logic, deduplication) | Покрывает URL дедупликацию |
| `@crawlee/playwright` | 3.16.0 | PlaywrightCrawler для SPA | |
| `playwright` | 1.58.2 | Headless browser, network interception | |
| `commander` | 14.0.3 | CLI аргументы | |
| `postcss` | ^8.5.6 | Парсинг CSS | |
| `postcss-value-parser` | ^4.2.0 | Извлечение url() из CSS | Замена postcss-values-parser (легче) |
| `typescript` | 5.9.3 | Строгая типизация | |
| `vitest` | ^4.0.18 | Тестирование | |

### Исключённые зависимости

| Пакет | Причина исключения |
|-------|-------------------|
| `async-lock` | AssetRegistry редизайн через Promise-pattern — race condition невозможен |
| `postcss-values-parser` | Заменён на postcss-value-parser (5KB vs 50KB, достаточно функционала) |

---

## 2. Цель проекта

Создать надёжный CLI-инструмент для локального скраппинга современных SPA (React, Vite, Next.js) с:

- **Полной автономностью** — скачанный сайт работает offline без сервера
- **Поддержкой SPA** — корректная обработка client-side rendering
- **Сохранением структуры** — чистые URL, относительные пути
- **Блокировкой трекеров** — отсутствие рекламных и аналитических скриптов
- **Дедупликацией** — отсутствие дубликатов ассетов

---

## 3. Сценарий использования

### Установка

```bash
npm install
npm run build
```

### Базовое использование

```bash
# Скраппинг сайта с глубиной по умолчанию (5)
node dist/cli/index.js https://example.com

# С указанием параметров
node dist/cli/index.js https://example.com --depth 3 --output ./my-site

# Минимальная глубина (только главная страница)
node dist/cli/index.js https://example.com --depth 1
```

### CLI интерфейс

```
Usage: scrappy <url> [options]

Arguments:
  url                    URL сайта для скраппинга (обязательно)

Options:
  -d, --depth <number>   Глубина краулинга по URL (1-5, по умолчанию: 5)
  -o, --output <path>    Папка для сохранения (по умолчанию: ./scraped/{domain})
  -h, --help             Справка
```

### Результат

```
./scraped/example.com/
├── index.html                    # Главная страница
├── about/
│   └── index.html                # /about/ → чистый URL
├── products/
│   ├── index.html                # /products/
│   └── item-123/
│       └── index.html            # /products/item-123/
└── assets/
    ├── css/
    │   ├── main.a1b2c3.css
    │   └── vendor.x9y8z7.css
    ├── js/
    │   ├── main.a1b2c3.js
    │   └── chunk.1a2b3c.js
    ├── images/
    │   ├── banner.png
    │   └── logo.svg
    └── fonts/
        └── inter-regular.woff2
```

---

## 4. Существующие аналоги

### Сравнительная таблица

| Решение | SPA | Offline | CLI | Бесплатно | Активно |
|---------|-----|---------|-----|-----------|---------|
| **HTTrack** | ❌ | ✅ | ✅ | ✅ | ⚠️ Медленно |
| **wget** | ❌ | ✅ | ✅ | ✅ | ✅ |
| **SingleFile** | ✅ | ✅ | ⚠️ Extension | ✅ | ✅ |
| **ScrapingBee** | ✅ | ❌ | ❌ API | ❌ | ✅ |
| **Bright Data** | ✅ | ❌ | ❌ API | ❌ | ✅ |
| **Srappy** | ✅ | ✅ | ✅ | ✅ | ✅ |

### Чему учимся у аналогов

| Паттерн | Источник | Применение в Srappy |
|---------|----------|---------------------|
| **Wait strategies** | ScrapingBee | `waitForSelector`, `networkidle` |
| **Pagination auto-detect** | ScrapingBee | 3 паттерна: scroll, load-more, classic |
| **Asset deduplication** | Scrapy Media Pipeline | По пути запроса |
| **URL normalization** | crawlee | Единый формат для avoid duplicates |
| **Request interception** | Playwright docs | Блокировка трекеров |

---

## 5. Детальные спецификации

### 5.1. Обработка HTML

#### Решение: Рендеренный HTML

**Обоснование:**
- SPA (React/Vite) отдают пустую оболочку: `<div id="root"></div>`
- Оригинальный HTML бесполезен для offline-использования
- SingleFile и платные сервисы используют рендеренный HTML

**Реализация:**

```typescript
// После загрузки страницы
await page.waitForLoadState('networkidle'); // Ожидание завершения сети
const renderedHtml = await page.content();  // Получение рендеренного DOM
```

#### Чистые URL (Trailing Slash)

**Правило:** Все пути сохраняются как папки с `index.html`

| URL | Файл |
|-----|------|
| `/` | `index.html` |
| `/about` | `about/index.html` |
| `/about/` | `about/index.html` |
| `/products/item-123` | `products/item-123/index.html` |
| `/products/item-123/` | `products/item-123/index.html` |

**Нормализация URL:**

```typescript
interface UrlToFilePathOptions {
  includeQueryString: boolean; // Добавлять ли хеш query string в путь
}

function urlToFilePath(
  urlPath: string, 
  searchParams?: URLSearchParams,
  options: UrlToFilePathOptions = { includeQueryString: true }
): string {
  // Удаляем trailing slash для консистентности
  const normalized = urlPath.replace(/\/$/, '') || '/';
  
  // Базовый путь
  let basePath: string;
  if (normalized === '/') {
    basePath = 'index.html';
  } else {
    basePath = `${normalized.slice(1)}/index.html`;
  }
  
  // Обработка query string для избежания коллизий
  // /product?id=123 → products/_q7a8f9/index.html (хеш от query)
  // /product?id=456 → products/_q3b2c1/index.html
  if (options.includeQueryString && searchParams && searchParams.toString()) {
    const queryString = searchParams.toString();
    const queryHash = hashQueryString(queryString); // Короткий хеш (6 символов)
    const dir = path.dirname(basePath);
    const ext = path.extname(basePath);
    return `${dir}/_q${queryHash}${ext}`;
  }
  
  return basePath;
}

// Простая хеш-функция для query string (6 символов)
function hashQueryString(queryString: string): string {
  let hash = 0;
  for (let i = 0; i < queryString.length; i++) {
    const char = queryString.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash).toString(36).slice(0, 6);
}
```

**Примеры с query string:**

| URL | Файл |
|-----|------|
| `/product?id=123` | `product/_q7a8f9/index.html` |
| `/product?id=456` | `product/_q3b2c1/index.html` |
| `/search?q=test&page=1` | `search/_q9x2m4/index.html` |
| `/about` (без query) | `about/index.html` |

### 5.2. Глубина краулинга

#### Определение: По структуре URL

**Правило:** Глубина = количество сегментов пути

```
https://site.com/                    → depth 0
https://site.com/about               → depth 1
https://site.com/products/item       → depth 2
https://site.com/catalog/category/sub/item → depth 4
```

**Реализация:**

```typescript
function getUrlDepth(url: string, baseUrl: string): number {
  const urlObj = new URL(url, baseUrl);
  const pathSegments = urlObj.pathname
    .split('/')
    .filter(segment => segment.length > 0);
  return pathSegments.length;
}
```

### 5.3. Извлечение ассетов

#### Типы ассетов

| Категория | Расширения | Источник |
|-----------|------------|----------|
| **CSS** | `.css` | `<link rel="stylesheet">`, `@import` |
| **JS** | `.js`, `.mjs` | `<script src>`, dynamic import |
| **Images** | `.png`, `.jpg`, `.svg`, `.webp`, `.gif` | `<img>`, `srcset`, `background-image` |
| **Fonts** | `.woff2`, `.woff`, `.ttf`, `.eot` | `@font-face` |
| **Media** | `.mp4`, `.webm`, `.mp3` | `<video>`, `<audio>` |
| **JSON** | `.json` | XHR/Fetch запросы (опционально) |

#### Источники извлечения

**1. HTML элементы:**

```typescript
const assetSelectors = {
  css: 'link[rel="stylesheet"]',
  js: 'script[src]:not([type="module"])', // Обычные скрипты
  jsModule: 'script[type="module"][src]',
  images: 'img[src], img[srcset]',
  picture: 'picture source[srcset]',
  video: 'video[src], video source[src]',
  audio: 'audio[src], audio source[src]',
  favicon: 'link[rel*="icon"]',
};
```

**2. CSS (url()):**

```typescript
// postcss-value-parser для извлечения url() из CSS
// Примеры:
// background-image: url('/images/bg.png');
// @font-face { src: url('/fonts/inter.woff2'); }

import postcss from 'postcss';
import valueParser from 'postcss-value-parser';

function extractUrlsFromCss(cssContent: string): string[] {
  const urls: string[] = [];
  const root = postcss.parse(cssContent);
  
  root.walkDecls((decl) => {
    const parsed = valueParser(decl.value);
    
    parsed.walk((node) => {
      if (node.type === 'function' && node.value === 'url') {
        // node.nodes[0] содержит значение внутри url()
        const urlValue = node.nodes[0]?.value;
        if (urlValue && typeof urlValue === 'string') {
          urls.push(urlValue);
        }
      }
    });
  });
  
  return urls;
}
```

**3. Network interception:**

```typescript
// Перехват всех запросов для ассетов
page.on('response', async (response) => {
  const url = response.url();
  const contentType = response.headers()['content-type'];
  
  if (isAssetContentType(contentType)) {
    const buffer = await response.body();
    await saveAsset(url, buffer);
  }
});
```

### 5.4. Дедупликация ассетов

#### Стратегия: По пути запроса с сохранением оригинальной структуры

**Правило:** Один URL = один файл. Сохраняем оригинальную структуру путей.

**Обоснование:**
- Универсальность для всех типов сайтов (Next.js, Vite, React, SPA)
- Предотвращение конфликтов имён
- Сохранение структуры Next.js `/_next/`, Vite `/assets/`

**Структура выходной директории:**

```
./scraped/example.com/
├── assets/
│   ├── same-origin/                     # Ассеты с того же домена
│   │   ├── css/
│   │   │   └── theme/dark/main.css      # /css/theme/dark/main.css
│   │   ├── _next/static/                # Next.js структура сохраняется!
│   │   │   └── chunks/main-a1b2c3.js
│   │   └── assets/index-a1b2c3.js       # Vite структура сохраняется!
│   └── external/                        # Внешние CDN
│       ├── cdn.jsdelivr.net/
│       │   └── npm/bootstrap@5/dist/css/bootstrap.min.css
│       └── fonts.googleapis.com/
│           └── css2?family=Inter
```

**Реализация (Promise-pattern без async-lock):**

```typescript
/**
 * AssetRegistry с race-condition-safe дизайном
 * 
 * Ключевая идея: храним Promise вместо значения
 * Это гарантирует, что все параллельные вызовы для одного URL
 * получат один и тот же Promise и дождутся одного результата
 */
class AssetRegistry {
  // url → Promise<localPath> (не просто localPath!)
  private pending = new Map<string, Promise<string>>();
  
  constructor(
    private readonly downloader: AssetDownloaderFunction,
    private readonly pathResolver: (url: string, options?: { baseUrl: string }) => string,
    private readonly outputWriter: IOutputWriter,
    private readonly logger: ILogger,
    private readonly baseUrl: string,  // Для определения same-origin
  ) {}
  
  /**
   * Регистрирует ассет и возвращает Promise с локальным путём
   * Гарантирует: один URL → один download → один localPath
   */
  register(assetUrl: string): Promise<string> {
    // Синхронная проверка — если Promise уже есть, возвращаем тот же
    const existing = this.pending.get(assetUrl);
    if (existing) {
      return existing;
    }
    
    // Создаём Promise и сохраняем СИНХРОННО (до await!)
    const promise = this.processAsset(assetUrl);
    this.pending.set(assetUrl, promise);
    
    return promise;
  }
  
  private async processAsset(assetUrl: string): Promise<string> {
    // Передаём baseUrl для определения same-origin
    const localPath = this.pathResolver(assetUrl, { baseUrl: this.baseUrl });
    await this.downloadAsset(assetUrl, localPath);
    return localPath;
  }
}

/**
 * Резолвер путей с сохранением оригинальной структуры
 */
function resolveAssetPath(url: string, options?: { baseUrl: string }): string {
  const urlObj = new URL(url);
  let pathname = urlObj.pathname;
  
  if (pathname.startsWith('/')) {
    pathname = pathname.slice(1);
  }
  
  // Проверяем same-origin
  if (options?.baseUrl) {
    const baseUrlObj = new URL(options.baseUrl);
    const isSameOrigin = urlObj.origin === baseUrlObj.origin;
    
    if (isSameOrigin) {
      // Same-origin: сохраняем оригинальную структуру
      // /css/theme/main.css → assets/same-origin/css/theme/main.css
      // /_next/static/chunks/main.js → assets/same-origin/_next/static/chunks/main.js
      return `assets/same-origin/${pathname}`;
    }
  }
  
  // External CDN: добавляем префикс домена
  // https://cdn.jsdelivr.net/npm/bootstrap.css
  // → assets/external/cdn.jsdelivr.net/npm/bootstrap.css
  const hostname = urlObj.hostname;
  return `assets/external/${hostname}/${pathname}`;
}
```

**Почему это работает без async-lock:**

```
Временная линия параллельных вызовов:

t0: register('/image.png') → Map пуст → создаём Promise A → сохраняем в Map
t1: register('/image.png') → Map содержит Promise A → возвращаем Promise A
t2: await Promise A → оба вызова получают один результат

Race condition невозможна, потому что Map.set() происходит синхронно ДО await
```
```

### 5.5. Обработка CDN и внешних доменов

#### Правило: Same-origin + известные CDN

**Логика:**

```typescript
function shouldDownloadAsset(assetUrl: string, baseUrl: string): boolean {
  const assetOrigin = new URL(assetUrl).origin;
  const baseOrigin = new URL(baseUrl).origin;
  
  // Same-origin — всегда скачиваем
  if (assetOrigin === baseOrigin) return true;
  
  // Поддомены — скачиваем (cdn.site.com для site.com)
  const baseDomain = extractDomain(baseOrigin);
  const assetDomain = extractDomain(assetOrigin);
  if (assetDomain === baseDomain) return true;
  
  // Известные CDN шрифтов — скачиваем для автономности
  const fontCdns = [
    'fonts.googleapis.com',
    'fonts.gstatic.com',
    'cdn.jsdelivr.net',
    'unpkg.com',
  ];
  if (fontCdns.some(cdn => assetOrigin.includes(cdn))) return true;
  
  // Внешние домены (analytics, social widgets) — НЕ скачиваем
  // Но заменяем ссылки на локальные заглушки или оставляем как есть?
  return false;
}
```

#### Обработка `/_next/image` (Next.js)

**Проблема:**
```
/_next/image?url=/banner.png&w=1920&q=75
```
На сервере — динамический ресайз. В статике — нужен готовый файл.

**Решение:**

```typescript
async function handleNextImage(route: Route, baseUrl: string): Promise<void> {
  const request = route.request();
  const url = new URL(request.url());
  
  // Извлекаем оригинальный путь изображения
  const originalPath = url.searchParams.get('url'); // /banner.png
  
  if (!originalPath) {
    route.abort();
    return;
  }
  
  // Скачиваем оригинал
  const originalUrl = new URL(originalPath, baseUrl).toString();
  const localPath = await downloadAsset(originalUrl);
  
  // Формируем ответ с локальным файлом
  const fileBuffer = await fs.readFile(localPath);
  route.fulfill({
    body: fileBuffer,
    headers: { 'Content-Type': getMimeType(localPath) },
  });
  
  // Регистрируем для подмены в HTML
  rewriteMap.set(request.url(), localPath);
}

// Применение
page.route('**/_next/image**', (route) => handleNextImage(route, baseUrl));
```

### 5.6. Блокировка трекеров и рекламы

#### Playwright route interception

**Список блокируемых паттернов:**

```typescript
const blockedPatterns = [
  // Аналитика
  '**/google-analytics.com/**',
  '**/googletagmanager.com/**',
  '**/analytics.js',
  '**/gtag.js',
  '**/hotjar.com/**',
  '**/mixpanel.com/**',
  '**/amplitude.com/**',
  
  // Реклама
  '**/doubleclick.net/**',
  '**/googleadservices.com/**',
  '**/googleads.g.doubleclick.net/**',
  '**/ads.js',
  '**/adsystem/**',
  
  // Трекеры
  '**/facebook.com/tr/**',
  '**/connect.facebook.net/**',
  '**/pixel.facebook.com/**',
  '**/ads.twitter.com/**',
  '**/static.ads-twitter.com/**',
  '**/bat.bing.com/**',
  '**/linkedin.com/li/**',
  
  // Отслеживание
  '**/newrelic.com/**',
  '**/nr-data.net/**',
  '**/sentry.io/**',
  '**/datadog.com/**',
  
  // Cookie consent (опционально)
  '**/cookielaw.org/**',
  '**/onetrust.com/**',
  '**/cookiebot.com/**',
];

async function applyBlocklist(page: Page): Promise<void> {
  await page.route('**/*', (route) => {
    const url = route.request().url();
    
    if (blockedPatterns.some(pattern => matchGlob(pattern, url))) {
      route.abort('blockedbyclient');
      return;
    }
    
    route.continue();
  });
}
```

### 5.7. Cookie Consent

#### Стратегия: Автоматический "Accept All"

**Обоснование:**
- Стандартная практика в индустрии (ScrapingBee, Bright Data)
- Этические вопросы — на совести пользователя
- Не блокирует краулинг

**Реализация:**

```typescript
const consentSelectors = [
  // Общие паттерны
  'button[id*="accept"]',
  'button[class*="accept"]',
  'button:has-text("Accept")',
  'button:has-text("Accept All")',
  'button:has-text("Accept all")',
  'button:has-text("I accept")',
  'button:has-text("Agree")',
  'button:has-text("Allow")',
  'button:has-text("Allow all")',
  'a[id*="accept"]',
  'a[class*="accept"]',
  
  // Популярные CMP
  '#onetrust-accept-btn-handler',           // OneTrust
  '.cc-accept',                              // CookieConsent
  '#cookie-accept',                          // Кастомные
  '[data-cookie-accept]',                    // Data атрибуты
  '.cookie-banner button.primary',           // Общий паттерн
];

async function handleCookieConsent(page: Page): Promise<void> {
  // Ждём появления баннера
  await page.waitForTimeout(1000);
  
  for (const selector of consentSelectors) {
    try {
      const element = page.locator(selector).first();
      if (await element.isVisible({ timeout: 500 })) {
        await element.click();
        await page.waitForTimeout(500);
        return;
      }
    } catch {
      // Селектор не найден — продолжаем
    }
  }
}
```

### 5.8. Пагинация (E-commerce)

#### Три паттерна + авто-детект

**Алгоритм:**

```typescript
enum PaginationType {
  INFINITE_SCROLL = 'infinite_scroll',
  LOAD_MORE = 'load_more',
  CLASSIC = 'classic',
  NONE = 'none',
}

async function detectPaginationType(page: Page): Promise<PaginationType> {
  // 1. Проверка Load More кнопки
  const loadMoreSelectors = [
    'button:has-text("Load more")',
    'button:has-text("Load More")',
    'button:has-text("Show more")',
    'button:has-text("Показать ещё")',
    'a:has-text("Load more")',
    '[class*="load-more"]',
    '[class*="loadMore"]',
  ];
  
  for (const selector of loadMoreSelectors) {
    if (await page.locator(selector).count() > 0) {
      return PaginationType.LOAD_MORE;
    }
  }
  
  // 2. Проверка Infinite Scroll
  const beforeHeight = await page.evaluate(() => document.body.scrollHeight);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(1500);
  const afterHeight = await page.evaluate(() => document.body.scrollHeight);
  
  if (afterHeight > beforeHeight) {
    return PaginationType.INFINITE_SCROLL;
  }
  
  // 3. Проверка классической пагинации
  const paginationSelectors = [
    'nav[aria-label*="pagination"]',
    '.pagination',
    '[class*="pagination"]',
    'a[href*="page="]',
    'a[href*="/page/"]',
  ];
  
  for (const selector of paginationSelectors) {
    if (await page.locator(selector).count() > 0) {
      return PaginationType.CLASSIC;
    }
  }
  
  return PaginationType.NONE;
}
```

**Обработка Infinite Scroll:**

```typescript
async function handleInfiniteScroll(page: Page, maxScrolls: number = 10): Promise<void> {
  let previousHeight = 0;
  let scrollCount = 0;
  
  while (scrollCount < maxScrolls) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(1500);
    
    const newHeight = await page.evaluate(() => document.body.scrollHeight);
    
    // Контент перестал загружаться
    if (newHeight === previousHeight) break;
    
    previousHeight = newHeight;
    scrollCount++;
  }
}
```

**Обработка Load More:**

```typescript
async function handleLoadMore(page: Page, maxClicks: number = 10): Promise<void> {
  let clickCount = 0;
  
  while (clickCount < maxClicks) {
    const button = page.locator('button:has-text("Load more"), button:has-text("Show more")').first();
    
    if (!(await button.isVisible({ timeout: 1000 }))) break;
    
    await button.scrollIntoViewIfNeeded();
    await button.click();
    await page.waitForTimeout(1500);
    clickCount++;
  }
}
```

### 5.9. CSS-in-JS (styled-components, emotion)

#### Подход: CSSOM extraction

**Обоснование:**
- CSS-in-JS инъектирует стили в `<style>` теги после рендера
- CSSOM (`document.styleSheets`) даёт доступ к этим стилям
- Универсально для всех библиотек (styled-components, emotion, etc.)

**Реализация:**

```typescript
async function extractInjectedStyles(page: Page): Promise<string> {
  return await page.evaluate(() => {
    const styles: string[] = [];
    
    // Итерируем по всем styleSheets
    for (const sheet of document.styleSheets) {
      try {
        // Пропускаем внешние (cross-origin) таблицы
        if (sheet.href && !sheet.href.startsWith(window.location.origin)) {
          continue;
        }
        
        let cssText = '';
        for (const rule of sheet.cssRules) {
          cssText += rule.cssText + '\n';
        }
        styles.push(cssText);
      } catch {
        // Cross-origin restriction — пропускаем
      }
    }
    
    return styles.join('\n');
  });
}
```

### 5.10. Защита от блокировок

#### Стратегия без прокси

**Параметры:**

```typescript
interface CrawlerConfig {
  // Случайная задержка между запросами
  delay: () => number; // 2000-5000ms
  
  // Ограничение конкурентности
  maxConcurrency: 2;
  
  // Перезапуск браузера
  retireBrowserAfterRequests: 15;
  
  // User-Agent
  userAgent: string; // Ротация из списка современных UA
  
  // Viewport
  viewport: { width: number; height: number }; // Случайный размер
}
```

**Реализация:**

```typescript
function getRandomDelay(): number {
  return 2000 + Math.random() * 3000; // 2-5 секунд
}

function getRandomUserAgent(): string {
  const userAgents = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15',
  ];
  return userAgents[Math.floor(Math.random() * userAgents.length)];
}

function getRandomViewport(): { width: number; height: number } {
  return {
    width: 1280 + Math.floor(Math.random() * 200),  // 1280-1480
    height: 800 + Math.floor(Math.random() * 200),  // 800-1000
  };
}
```

### 5.11. Обработка ошибок

#### Стратегия retry

| Код/Ошибка | Действие |
|------------|----------|
| 404 | Логировать + пропустить |
| 429 (Rate limit) | Exponential backoff: 1s → 2s → 4s → skip |
| Timeout (30s) | Retry × 3, затем skip |
| 5xx | Retry × 2 с задержкой |
| CAPTCHA | Логировать + skip |
| Network error | Retry × 2 |

**Crawlee конфигурация:**

```typescript
const crawler = new PlaywrightCrawler({
  requestHandlerTimeoutSecs: 60,
  navigationTimeoutSecs: 30,
  maxRequestRetries: 3,
  retryOnBlocked: true,
  
  failedRequestHandler: async ({ request, error }) => {
    console.error(`[ERROR] ${request.url}: ${error.message}`);
  },
});
```

---

## 6. Архитектура проекта (SOLID)

### Принципы архитектуры

| Принцип | Применение в проекте |
|---------|---------------------|
| **S** — Single Responsibility | Один класс = одна задача |
| **O** — Open/Closed | Константы вынесены в config, расширяем без правки кода |
| **L** — Liskov Substitution | Composition over inheritance (нет наследования) |
| **I** — Interface Segregation | Узкие интерфейсы для каждого слоя |
| **D** — Dependency Inversion | Зависимость от абстракций (interfaces) |

### Структура папок

```
src/
│
├── cli/
│   └── index.ts                    # Точка входа, парсинг аргументов
│
├── core/                           # ЯДРО: абстракции, типы, константы
│   │                               # (НЕ зависит от других слоёв!)
│   ├── interfaces/
│   │   ├── ICrawler.ts             # Контракт краулера
│   │   ├── IAssetManager.ts        # Контракт управления ассетами
│   │   ├── IOutputWriter.ts        # Контракт записи файлов
│   │   ├── IPageHandler.ts         # Контракт обработчика страницы
│   │   └── ILogger.ts              # Контракт логирования
│   │
│   ├── types/
│   │   ├── index.ts                # Реэкспорт типов
│   │   ├── crawler.types.ts        # CrawlerConfig, CrawlResult, etc.
│   │   ├── asset.types.ts          # AssetEntry, AssetCategory, etc.
│   │   ├── output.types.ts         # PathMapping, RewriteRule, etc.
│   │   └── config.types.ts         # AppConfig, SecurityConfig, etc.
│   │
│   └── constants/
│       ├── index.ts                # Реэкспорт констант
│       ├── selectors.ts            # CSS selectors (cookie, pagination)
│       ├── blocklist.ts            # Tracker/ads patterns
│       ├── cdn-whitelist.ts        # Известные CDN домены
│       ├── asset-extensions.ts     # Категории расширений
│       └── user-agents.ts          # Список User-Agent строк
│
├── crawler/                        # СЛОЙ КРАУЛЕРА: реализация
│   ├── CrawlerOrchestrator.ts      # Координация (инжектит зависимости)
│   ├── CrawleeAdapter.ts           # Адаптер Crawlee (implements ICrawler)
│   │
│   ├── handlers/
│   │   ├── PageHandler.ts          # Обработка страницы (implements IPageHandler)
│   │   ├── LinkExtractor.ts        # Извлечение ссылок из HTML
│   │   ├── PaginationHandler.ts    # Обработка пагинации (3 типа)
│   │   └── CookieHandler.ts        # Cookie consent auto-accept
│   │
│   └── interceptors/
│       └── TrackerBlocker.ts       # Блокировка трекеров/рекламы
│
├── assets/                         # СЛОЙ АССЕТОВ: управление файлами
│   ├── AssetManager.ts             # Фасад (implements IAssetManager)
│   ├── AssetRegistry.ts            # Дедупликация (Promise-pattern!)
│   ├── AssetDownloader.ts          # Скачивание файлов
│   ├── AssetPathResolver.ts        # URL → localPath конвертация
│   │
│   └── processors/
│       ├── CssProcessor.ts         # CSS → url() извлечение
│       └── NextImageProcessor.ts   # /_next/image обработка
│
├── output/                         # СЛОЙ ВЫВОДА: сохранение результатов
│   ├── OutputWriter.ts             # Фасад (implements IOutputWriter)
│   ├── HtmlWriter.ts               # Запись HTML файлов
│   ├── UrlRewriter.ts              # Переписывание ссылок в HTML
│   └── FileSystem.ts               # Абстракция над fs/promises
│
├── services/                       # СЕРВИСЫ: общие утилиты
│   ├── Logger.ts                   # Централизованное логирование
│   ├── UrlNormalizer.ts            # URL normalization (DRY!)
│   ├── ConfigFactory.ts            # Создание конфигурации
│   └── SecurityService.ts          # SSRF защита (blockPrivateIPs)
│
└── di/
    └── container.ts                # Dependency Injection setup
```

### Карта зависимостей

```
┌─────────────────────────────────────────────────────────────────────┐
│                           CLI Layer                                  │
│  cli/index.ts                                                       │
│  └── импортирует: di/container.ts                                   │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                         DI Container                                 │
│  di/container.ts                                                    │
│  └── создаёт и инжектит все зависимости                             │
│  └── НЕ содержит бизнес-логики                                      │
└─────────────────────────────────────────────────────────────────────┘
                                    │
        ┌───────────────────────────┼───────────────────────────┐
        ▼                           ▼                           ▼
┌───────────────┐         ┌───────────────┐         ┌───────────────┐
│   Crawler     │         │    Assets     │         │    Output     │
│   Layer       │         │    Layer      │         │    Layer      │
│               │         │               │         │               │
│ Orchestrator  │────────▶│ AssetManager  │◀────────│ OutputWriter  │
│ CrawleeAdapter│         │ Registry      │         │ UrlRewriter   │
│ PageHandler   │         │ Downloader    │         │ FileSystem    │
│ Handlers/*    │         │ PathResolver  │         │               │
└───────────────┘         └───────────────┘         └───────────────┘
        │                           │                           │
        └───────────────────────────┼───────────────────────────┘
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                         Core Layer                                   │
│  core/interfaces/  core/types/  core/constants/                     │
│  └── Чистые абстракции, НЕ зависят от реализаций                    │
│  └── Экспортирует контракты для всех слоёв                          │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        Services Layer                                │
│  Logger  UrlNormalizer  ConfigFactory  SecurityService              │
│  └── Stateless утилиты (чистые функции или singleton)               │
└─────────────────────────────────────────────────────────────────────┘
```

### Поток данных

```
┌─────────────────────────────────────────────────────────────────────┐
│                           CLI Input                                  │
│  srappy https://site.com --depth 3 --output ./output                │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                      DI Container                                    │
│  Создаёт: Logger, Config, все сервисы                               │
│  Инжектит: зависимости через конструкторы                           │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                   CrawlerOrchestrator                                │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐              │
│  │ CrawleeAdapter│→ │ PageHandler  │→ │ LinkExtractor│              │
│  │ (ICrawler)   │  │(IPageHandler)│  │              │              │
│  └──────────────┘  └──────────────┘  └──────────────┘              │
│                           │                                          │
│                           ▼                                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐              │
│  │CookieHandler │  │TrackerBlocker│  │ Pagination   │              │
│  │              │  │              │  │ Handler      │              │
│  └──────────────┘  └──────────────┘  └──────────────┘              │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                       AssetManager                                   │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐              │
│  │ AssetRegistry│  │AssetDownloader│ │ PathResolver │              │
│  │ (dedup)      │→ │              │→ │              │              │
│  └──────────────┘  └──────────────┘  └──────────────┘              │
│                           │                                          │
│                           ▼                                          │
│  ┌──────────────┐  ┌──────────────┐                                 │
│  │ CssProcessor │  │NextImageProc │                                 │
│  │              │  │              │                                 │
│  └──────────────┘  └──────────────┘                                 │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                       OutputWriter                                   │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐              │
│  │ HtmlWriter   │→ │ UrlRewriter  │→ │ FileSystem   │              │
│  │              │  │              │  │              │              │
│  └──────────────┘  └──────────────┘  └──────────────┘              │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                       ./output/{domain}/                             │
│  index.html, about/index.html, assets/css/..., assets/js/..., etc.  │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 7. Интерфейсы и типы (SOLID Contracts)

### Core Interfaces

```typescript
// core/interfaces/ICrawler.ts
interface ICrawler {
  crawl(baseUrl: string, config: CrawlerConfig): Promise<CrawlResult>;
}

// core/interfaces/IAssetManager.ts
interface IAssetManager {
  register(url: string): Promise<string>;      // → localPath
  download(url: string): Promise<AssetEntry>;
  resolveLocalPath(url: string): string;
  has(url: string): boolean;
}

// core/interfaces/IOutputWriter.ts
interface IOutputWriter {
  writeHtml(url: string, content: string): Promise<void>;
  writeAsset(localPath: string, content: Buffer): Promise<void>;
  finalize(): Promise<void>;
}

// core/interfaces/IPageHandler.ts
interface IPageHandler {
  handle(page: Page, context: PageContext): Promise<PageResult>;
}

// core/interfaces/ILogger.ts
interface ILogger {
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, error?: Error): void;
  progress(current: number, total: number, message: string): void;
}
```

### Core Types

```typescript
// core/types/config.types.ts
interface AppConfig {
  crawler: CrawlerConfig;
  security: SecurityConfig;
  output: OutputConfig;
}

interface CrawlerConfig {
  baseUrl: string;
  maxDepth: number;
  outputDir: string;
  userAgent: string;
  viewport: ViewportSize;
  requestDelay: () => number;
  maxConcurrency: number;
}

interface SecurityConfig {
  blockPrivateIPs: boolean;      // SSRF защита
  maxRequestsPerDomain: number;  // Rate limiting
  allowedProtocols: string[];    // ['http:', 'https:']
}

interface OutputConfig {
  directory: string;
  cleanUrls: boolean;            // /about/ → about/index.html
  assetDirectory: string;        // assets/
}

// core/types/crawler.types.ts
interface CrawlResult {
  pagesScraped: number;
  assetsDownloaded: number;
  errors: CrawlError[];
  duration: number;
}

interface PageContext {
  baseUrl: string;
  currentDepth: number;
  maxDepth: number;
}

interface PageResult {
  html: string;
  links: string[];
  assets: string[];
  depth: number;
}

interface CrawlError {
  url: string;
  code: string;
  message: string;
  timestamp: Date;
}

// core/types/asset.types.ts
interface AssetEntry {
  originalUrl: string;
  localPath: string;
  contentType: string;
  size: number;
  downloaded: boolean;
}

type AssetCategory = 
  | 'css' 
  | 'js' 
  | 'images' 
  | 'fonts' 
  | 'media' 
  | 'other';

// core/types/output.types.ts
interface PathMapping {
  url: string;
  filePath: string;
  depth: number;
  hasQueryString: boolean;
}

interface RewriteRule {
  from: string;  // Оригинальный URL
  to: string;    // Локальный путь
  type: 'html' | 'css' | 'js';
}
```

### Core Constants

```typescript
// core/constants/selectors.ts
export const COOKIE_CONSENT_SELECTORS = [
  // Общие паттерны
  'button[id*="accept"]',
  'button[class*="accept"]',
  'button:has-text("Accept")',
  'button:has-text("Accept All")',
  // ... (полный список из секции 5.7)
] as const;

export const PAGINATION_SELECTORS = {
  loadMore: [
    'button:has-text("Load more")',
    'button:has-text("Show more")',
    // ...
  ],
  classic: [
    'nav[aria-label*="pagination"]',
    '.pagination',
    // ...
  ],
} as const;

// core/constants/blocklist.ts
export const TRACKER_PATTERNS = [
  '**/google-analytics.com/**',
  '**/googletagmanager.com/**',
  '**/doubleclick.net/**',
  // ... (полный список из секции 5.6)
] as const;

// core/constants/cdn-whitelist.ts
export const CDN_WHITELIST = [
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdn.jsdelivr.net',
  'unpkg.com',
] as const;

// core/constants/asset-extensions.ts
export const ASSET_CATEGORIES: Record<AssetCategory, string[]> = {
  css: ['.css'],
  js: ['.js', '.mjs'],
  images: ['.png', '.jpg', '.jpeg', '.svg', '.webp', '.gif', '.ico'],
  fonts: ['.woff2', '.woff', '.ttf', '.eot', '.otf'],
  media: ['.mp4', '.webm', '.mp3', '.wav'],
  other: [],
};

// core/constants/user-agents.ts
export const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ...',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ...',
  // ...
] as const;
```

---

## 8. Dependency Injection

### Стратегия: Constructor Injection

Все зависимости передаются через конструктор — это обеспечивает:
- Тестируемость (можно подставить mock)
- Явные зависимости (видно, что нужно классу)
- DIP (зависимость от интерфейсов, а не реализаций)

### Пример реализации

```typescript
// di/container.ts
import { Logger } from '../services/Logger';
import { UrlNormalizer } from '../services/UrlNormalizer';
import { SecurityService } from '../services/SecurityService';
import { AssetManager } from '../assets/AssetManager';
import { AssetRegistry } from '../assets/AssetRegistry';
import { OutputWriter } from '../output/OutputWriter';
import { CrawlerOrchestrator } from '../crawler/CrawlerOrchestrator';
import type { AppConfig } from '../core/types/config.types';

export function createContainer(config: AppConfig) {
  // 1. Создаём singleton сервисы
  const logger = new Logger();
  const urlNormalizer = new UrlNormalizer();
  const securityService = new SecurityService(config.security);
  
  // 2. Создаём asset layer
  const assetRegistry = new AssetRegistry(
    logger,
    urlNormalizer,
    securityService
  );
  const assetManager = new AssetManager(
    assetRegistry,
    logger,
    securityService
  );
  
  // 3. Создаём output layer
  const outputWriter = new OutputWriter(
    config.output,
    logger,
    urlNormalizer
  );
  
  // 4. Создаём crawler layer (верхний уровень)
  const orchestrator = new CrawlerOrchestrator(
    config.crawler,
    assetManager,
    outputWriter,
    logger,
    securityService
  );
  
  return {
    orchestrator,
    logger,
    assetManager,
    outputWriter,
  };
}
```

### Пример класса с DI

```typescript
// crawler/CrawlerOrchestrator.ts
import type { ICrawler } from '../core/interfaces/ICrawler';
import type { IAssetManager } from '../core/interfaces/IAssetManager';
import type { IOutputWriter } from '../core/interfaces/IOutputWriter';
import type { ILogger } from '../core/interfaces/ILogger';
import type { SecurityService } from '../services/SecurityService';
import type { CrawlerConfig, CrawlResult } from '../core/types/crawler.types';

export class CrawlerOrchestrator implements ICrawler {
  constructor(
    private readonly config: CrawlerConfig,
    private readonly assetManager: IAssetManager,    // ← Интерфейс!
    private readonly outputWriter: IOutputWriter,    // ← Интерфейс!
    private readonly logger: ILogger,                // ← Интерфейс!
    private readonly security: SecurityService,
  ) {}
  
  async crawl(baseUrl: string): Promise<CrawlResult> {
    // Проверка безопасности перед запуском
    if (!this.security.isUrlAllowed(baseUrl)) {
      throw new Error(`URL blocked by security policy: ${baseUrl}`);
    }
    
    this.logger.info('Starting crawler', { baseUrl, config: this.config });
    
    // ... бизнес-логика
  }
}
```

---

## 9. Логирование

### Формат

```
[INFO] Starting crawler for https://example.com
[INFO] Depth: 5 | Output: ./scraped/example.com
[INFO] Page 1: https://example.com (depth 0)
[INFO]   Found 12 links, 24 assets
[INFO] Page 2: https://example.com/about (depth 1)
[INFO]   Found 3 links, 8 assets
[INFO] Asset: /images/banner.png → assets/images/banner.png
[WARN] Cookie consent detected, accepting...
[ERROR] Failed to load https://example.com/broken (404)
[INFO] Completed: 15 pages, 47 assets
[INFO] Output saved to: ./scraped/example.com
```

---

## 10. Что НЕ делаем

| Функция | Обоснование |
|---------|-------------|
| `--stealth` флаг | Лишние зависимости (playwright-extra) |
| Source maps анализ | Overengineering, не всегда доступны |
| Хеш-дедупликация | Сложность > пользы |
| Proxy support | CLI для локального использования |
| CAPTCHA solving | За пределами базового функционала |
| robots.txt parsing | Явно указано — игнорировать |
| Конфиг-файл (`.scrappyrc`) | Все параметры через CLI |

---

## 11. Чеклист SOLID/DRY для разработки

### Перед созданием файла

- [ ] Есть ли интерфейс в `core/interfaces/`?
- [ ] Есть ли константы в `core/constants/`?
- [ ] Есть ли типы в `core/types/`?
- [ ] Не дублирует ли существующий функционал?

### При написании класса

- [ ] **SRP**: Одна ответственность?
- [ ] **OCP**: Можно расширить без изменения?
- [ ] **DIP**: Зависит от интерфейсов, а не реализаций?
- [ ] Зависимости через конструктор?
- [ ] Файл < 200 строк?
- [ ] Функции < 50 строк?

### При добавлении новой функциональности

- [ ] Селекторы вынесены в `core/constants/selectors.ts`?
- [ ] Patterns вынесены в `core/constants/blocklist.ts`?
- [ ] Типы определены в `core/types/`?
- [ ] Нет дублирования URL/file логики (использовать services)?
- [ ] Обработка edge cases (пустые массивы, null, undefined)?

### Code Quality

- [ ] Строгая типизация (no `any`, no `unknown`)
- [ ] Русские комментарии в коде
- [ ] Commit messages на английском
- [ ] Unit тесты для критических функций

---

## 12. Референсы

### Документация

- [Crawlee Docs](https://crawlee.dev/js/docs/introduction)
- [Playwright Docs](https://playwright.dev/docs/intro)
- [ScrapingBee Blog](https://www.scrapingbee.com/blog/)

### Open Source

- [SingleFile](https://github.com/gildas-lormeau/SingleFile) — инлайн всего в HTML
- [crawlee-playwright](https://github.com/briangershon/crawlee-playwright) — template project

### Платные сервисы (для понимания функционала)

- ScrapingBee — pagination, JS rendering
- Bright Data — anti-bot, proxy rotation
- ScrapFly — unified API

---

*Документ обновлён: 2026-02-13*

**Изменения в этом обновлении:**
- Оптимизирован стек: исключён `async-lock`, `postcss-values-parser` заменён на `postcss-value-parser`
- Добавлена обработка query string в `urlToFilePath`
- Архитектура переработана под SOLID принципы
- Добавлен слой `core/` с интерфейсами, типами и константами
- Добавлен раздел Dependency Injection
- Расширен чеклист для разработки
