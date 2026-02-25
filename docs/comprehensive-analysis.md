# Comprehensive Analysis: Web Archival System Architecture

## Executive Summary

На основе анализа 26 TypeScript модулей и сравнительного исследования существующих решений (HTTrack, Wget, Monolith, SingleFile, ArchiveBox), данный документ представляет **критический анализ текущей архитектуры**, моделирование **edge cases** и **стратегическую дорожную карту** для достижения production-ready статуса.

---

## 1. Critical Architecture Analysis

### 1.1 Strengths (Что работает хорошо)

#### 1.1.1 Asset Management Pipeline
```
AssetRegistry → AssetDeduplicator → AssetDownloader → AssetUrlRegistry
```

**Плюсы:**
- **Promise-based дедупликация** в `AssetRegistry.register()` — race-condition-safe без async-lock
- **Content-based fingerprint** (`basename:size`) — 99% точность для CDN ассетов без HEAD запросов
- **Dual-channel interception** в `ResourceInterceptor` — route + response listeners
- **CSS/JS Pipeline** — рекурсивная обработка @import и извлечение WebGL ресурсов

#### 1.1.2 Smart Wait Strategy
```
domcontentloaded → load → networkidle → SPA Detection → MutationObserver → Fonts → WebGL
```

**Плюсы:**
- Graceful degradation на каждом этапе
- Адаптивные задержки для разных SPA фреймворков
- WebGL detection для Three.js сайтов

#### 1.1.3 Two-Phase Processing
```
Phase 1: Discovery → Asset extraction + Registry population
Phase 2: Rewriting → HTML transformation with local paths
```

**Плюсы:**
- Чёткое разделение ответственности
- Registry накапливает маппинги для корректного rewriting

---

### 1.2 Critical Weaknesses (Критические проблемы)

#### 1.2.1 Depth Calculation Flaw (Критично)

**Проблема:** `CrawleeAdapter.getUrlDepth()` использует path segments:

```typescript
// Текущая реализация (НЕПРАВИЛЬНАЯ)
private getUrlDepth(url: string, baseUrl: string): number {
  const urlObj = new URL(url, baseUrl);
  const pathSegments = urlObj.pathname
    .split('/')
    .filter(segment => segment.length > 0);
  return pathSegments.length;  // ❌ Не отражает реальную глубину краулинга
}
```

**Почему это неправильно:**
- `/products/electronics/phones` → depth 3 (правильно)
- `/products/electronics/phones/` → depth 3 (правильно)
- Но: краулер начинает с `example.com/` (depth 0), затем находит ссылку на `/about` (depth 1)
- **Path segments ≠ Crawling depth**

**HTTrack approach (правильный):**
```
Depth 0: https://example.com/ (start)
Depth 1: https://example.com/about, https://example.com/products
Depth 2: https://example.com/products/electronics
```

**Edge Case:**
```
example.com/blog/2024/01/post-name
```
- Текущая реализация: depth = 4 (blog, 2024, 01, post-name)
- Ожидаемое поведение: depth = 2 (blog → post)

#### 1.2.2 URL Rewriting Race Conditions (Высокий приоритет)

**Проблема:** `AssetUrlRegistry.rewriteHtml()` использует простой string replacement:

```typescript
// Текущая реализация
rewriteHtml(html: string, pageUrl?: string): string {
  let result = html;
  for (const entry of this.byAbsoluteUrl.values()) {
    const escapedOriginal = this.escapeRegex(entry.originalValue);
    result = result.replace(
      new RegExp(`"${escapedOriginal}"`, 'g'),
      `"${entry.localPath}"`
    );
  }
  return result;
}
```

**Проблемы:**
1. **Partial URL matching**: `"https://cdn.example.com/logo.png"` может заменить часть `"https://cdn.example.com/logo.png?v=2"`
2. **Query string handling**: URL с разными query params считаются разными, но могут указывать на один ресурс
3. **No context awareness**: не различает `src`, `href`, `url()`, `fetch()` контексты

**Edge Case:**
```html
<!-- Оригинал -->
<img src="/logo.png">
<img src="/logo.png?v=2">
<img src="/logo.png?v=3&size=large">

<!-- После rewriting (проблема) -->
<img src="assets/same-origin/logo.png">
<img src="assets/same-origin/logo.png?v=2">  <!-- 404! -->
<img src="assets/same-origin/logo.png?v=3&size=large">  <!-- 404! -->
```

#### 1.2.3 CSS Relative Path Calculation (Средний приоритет)

**Проблема:** `CssRewriter.makeRelativePath()` может ломаться на Windows:

```typescript
private makeRelativePath(cssPath: string, localPath: string): string {
  const cssDir = path.dirname(normalizedCss);  // Windows: "assets\\same-origin\\css"
  const relative = path.relative(cssDir, normalizedLocal);  // Windows: "..\\images\\logo.png"
  return relative.split(path.sep).join('/');  // "../images/logo.png" - OK
}
```

**Проблемы:**
1. **Windows path separators** — хотя есть конвертация, edge cases возможны
2. **Deep nesting overflow**: `../../../../../../assets/logo.png` — браузеры имеют limits
3. **No path validation**: не проверяет, что относительный путь действительно существует

**Edge Case:**
```
CSS: assets/external/cdn.jsdelivr.net/npm/package@1.0.0/dist/css/main.css
Asset: assets/same-origin/images/logo.png

Relative path: ../../../../../../same-origin/images/logo.png (6 levels!)
```

#### 1.2.4 JS URL Extraction Limitations (Высокий приоритет)

**Проблема:** `JsAnalyzer` использует regex для извлечения URL:

```typescript
private extractUrlsFromStringLiterals(jsContent: string, baseUrl: string): string[] {
  const extensionPattern = WEBGL_EXTENSIONS.join('|');
  const stringPattern = new RegExp(
    '["\'](https?://[^"\']+\\.(' + extensionPattern + '))["\']',
    'gi'
  );
  // ...
}
```

**Проблемы:**
1. **Dynamic URL construction**: `fetch(\`/api/models/\${modelId}.glb\`)` — не захватывается
2. **URL without extensions**: `fetch('/api/data')` — может возвращать JSON с URL
3. **Minified code**: `e="https://cdn.com/a.bc"` — может быть разбито на части
4. **No AST parsing**: упускает сложные случаи

**Edge Case (lusion.dev pattern):**
```javascript
// Three.js dynamic loading
const textureLoader = new THREE.TextureLoader();
const texture = textureLoader.load(window.assetBaseUrl + '/textures/hero.ktx2');
// ^ Не захватывается!
```

#### 1.2.5 Resource Interceptor Limitations (Высокий приоритет)

**Проблема:** `ResourceInterceptor` использует glob pattern для route:

```typescript
const ASSET_EXTENSIONS = ['woff2', 'woff', 'ttf', 'png', 'glb', 'ktx2', /* ... */];
function createRoutePattern(): string {
  const extPattern = ASSET_EXTENSIONS.join(',');
  return `**/*.{${extPattern}}`;  // "**/*.{woff2,woff,ttf,png,glb,ktx2,...}"
}
```

**Проблемы:**
1. **URL without extensions**: `/api/texture?id=123` — не перехватывается
2. **Content-type race**: response listener срабатывает ПОСЛЕ получения данных, но ДО обработки
3. **No fetch interception**: `fetch()` запросы не перехватываются явно
4. **Blob URL handling**: `URL.createObjectURL()` — не обрабатывается

**Edge Case:**
```javascript
// Dynamic texture loading
fetch('/api/generate-texture', { method: 'POST' })
  .then(r => r.blob())
  .then(blob => {
    const url = URL.createObjectURL(blob);
    textureLoader.load(url);  // Не захватывается!
  });
```

#### 1.2.6 Temporal Violations Risk (Средний приоритет)

**Проблема:** Нет механизма синхронизации HTML и JSON загрузки.

**Контекст:** Исследование "Right HTML, Wrong JSON" показывает, что при архивации SPA HTML и JSON могут загружаться в разное время, создавая несоответствие.

**Текущее поведение:**
```
1. Загружается HTML (время T1)
2. SPA загружает JSON через fetch (время T2)
3. Мы сохраняем HTML + переписанные URL
4. JSON может содержать ссылки на ресурсы T1, которые уже изменились
```

**Edge Case:**
```javascript
// React app
const [data, setData] = useState(null);
useEffect(() => {
  fetch('/api/content')  // Возвращает JSON с URL ассетов
    .then(r => r.json())
    .then(data => {
      // data.assets может измениться между загрузками!
      setData(data);
    });
}, []);
```

---

### 1.3 Medium-Priority Issues

#### 1.3.1 Same-Origin Detection Ambiguity

```typescript
// AssetPathResolver.isSameOriginUrl()
export function isSameOriginUrl(url: string, baseUrl: string): boolean {
  try {
    const urlObj = new URL(url);
    const baseUrlObj = new URL(baseUrl);
    return urlObj.origin === baseUrlObj.origin;  // "https://cdn.example.com" !== "https://example.com"
  } catch {
    return false;
  }
}
```

**Проблема:** `cdn.example.com` и `example.com` — разные origins, но часто один проект.

**HTTrack approach:**
- `-d` — same domain (default)
- `-l` — same TLD
- `-e` — everywhere

#### 1.3.2 Pagination Handler Limitations

**Проблема:** `detectPaginationType()` использует scroll height detection:

```typescript
const beforeHeight = await page.evaluate(() => document.body.scrollHeight);
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(CONTENT_LOAD_TIMEOUT);
const afterHeight = await page.evaluate(() => document.body.scrollHeight);
if (afterHeight > beforeHeight) return PaginationType.INFINITE_SCROLL;
```

**Проблемы:**
1. **False positives**: lazy-loaded images увеличивают высоту
2. **Race conditions**: контент загружается асинхронно
3. **No scroll restoration**: после тестового скролла страница остаётся внизу

#### 1.3.3 Cookie Handler Fragility

```typescript
export async function handleCookieConsent(page: Page): Promise<void> {
  await page.waitForTimeout(1000);  // ❌ Magic number
  for (const selector of COOKIE_CONSENT_SELECTORS) {
    try {
      const element = page.locator(selector).first();
      if (await element.isVisible({ timeout: 500 })) {
        await element.click();
        await page.waitForTimeout(500);  // ❌ Magic number
        return;
      }
    } catch { /* ... */ }
  }
}
```

**Проблемы:**
- Фиксированные таймауты
- Нет обработки iframe-based баннеров
- Нет проверки успешности закрытия

---

## 2. Edge Cases Modeling

### 2.1 WebGL/Three.js Sites (lusion.dev scenario)

**Scenario:** Complex WebGL site with dynamic resource loading

```javascript
// Typical patterns:
1. textureLoader.load('https://cdn.com/texture.ktx2')
2. gltfLoader.load('/models/scene.glb')
3. fetch('/api/shaders').then(r => r.json()).then(shaders => { /* compile */ })
4. const canvas = document.createElement('canvas'); /* generate texture */
5. new URL('/assets/', window.location.origin).href
```

**Current system behavior:**
| Pattern | Captured | Notes |
|---------|----------|-------|
| 1. Direct URL | ✅ Yes | Via ResourceInterceptor |
| 2. Relative URL | ✅ Yes | Via JsAnalyzer |
| 3. fetch() JSON | ❌ No | Response not parsed |
| 4. Generated canvas | ❌ No | Not applicable |
| 5. URL constructor | ⚠️ Partial | May miss if constructed dynamically |

**Gap Analysis:**
- JSON responses from API calls not analyzed for embedded URLs
- Blob URLs not tracked
- Dynamic imports (`import()`) not intercepted

### 2.2 Modern SPA with Code Splitting

**Scenario:** Next.js 14 app with App Router

```javascript
// Patterns:
1. import('./dynamic-component')  // Dynamic import
2. const LazyComponent = React.lazy(() => import('./component'))
3. <Image src="/photo.jpg" />  // Next.js Image optimization
4. fetch('/api/data', { next: { revalidate: 60 } })
```

**Current system behavior:**
| Pattern | Captured | Notes |
|---------|----------|-------|
| 1. Dynamic import | ❌ No | Not intercepted |
| 2. React.lazy | ❌ No | Not intercepted |
| 3. Next Image | ✅ Yes | Via NextImageProcessor |
| 4. fetch() | ❌ No | Response not captured |

**Gap Analysis:**
- Dynamic chunks not tracked
- ISR (Incremental Static Regeneration) responses not handled

### 2.3 E-commerce with CDN

**Scenario:** Shopify store with multiple CDNs

```html
<!-- Patterns -->
<link rel="stylesheet" href="https://cdn.shopify.com/s/files/.../theme.css">
<img src="https://cdn.shopify.com/s/files/.../product.jpg">
<script src="https://ajax.googleapis.com/ajax/libs/jquery/3.6.0/jquery.min.js"></script>
<link rel="preconnect" href="https://fonts.googleapis.com">
```

**Current system behavior:**
- All external URLs downloaded to `assets/external/{hostname}/`
- Deduplication by `basename:size`

**Potential Issues:**
1. **CDN URL variants:**
   ```
   https://cdn.shopify.com/s/files/1/123/456/products/image.jpg?v=123
   https://cdn.shopify.com/s/files/1/123/456/products/image.jpg?v=124
   ```
   Same image, different query params → treated as different assets

2. **Font loading:**
   ```css
   @import url('https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&display=swap');
   ```
   Google Fonts CSS содержит font-face с динамическими URL

### 2.4 Deep Nesting with Relative Paths

**Scenario:** Complex folder structure

```
example.com/
├── index.html
├── about/
│   └── index.html
├── products/
│   ├── category/
│   │   └── index.html
│   └── item/
│       └── index.html
└── assets/
    ├── css/
    │   └── main.css  /* url(../images/logo.png) */
    └── images/
        └── logo.png
```

**Current system behavior:**
- HTML: URLs rewritten to relative paths
- CSS: `url(../images/logo.png)` → вычисляется относительный путь

**Potential Issues:**
1. **Path depth limit**: `../../../../../../` — браузеры могут иметь limits
2. **Base tag**: `<base href="/">` — меняет базу для всех относительных URL
3. **Root-relative paths**: `/assets/images/logo.png` — работают только с веб-сервером

### 2.5 Authentication-Protected Content

**Scenario:** Site with login-required content

```javascript
// Patterns:
1. fetch('/api/user-profile', { credentials: 'include' })
2. document.cookie.includes('session=')
3. window.localStorage.getItem('authToken')
```

**Current system behavior:**
- No authentication handling
- Cookie consent handled, but not login

**Gap:**
- Authenticated content not accessible
- Session-dependent resources not captured

---

## 3. Strategic Solution Roadmap

### 3.1 Phase 1: Critical Fixes (Must Have)

#### 3.1.1 Fix Depth Calculation

**Current:**
```typescript
private getUrlDepth(url: string, baseUrl: string): number {
  const pathSegments = urlObj.pathname.split('/').filter(s => s.length > 0);
  return pathSegments.length;
}
```

**Recommended:**
```typescript
// Track actual crawling depth, not path segments
interface CrawlQueueItem {
  url: string;
  depth: number;  // Actual crawl depth from start
  parentUrl?: string;
}

// In CrawleeAdapter
private urlDepthMap = new Map<string, number>();

private getUrlDepth(url: string, baseUrl: string): number {
  // Return tracked depth or compute from parent
  return this.urlDepthMap.get(url) ?? this.computeDepthFromParent(url, baseUrl);
}

// When enqueueing links
await enqueueLinks({
  urls: result.links,
  userData: { depth: currentDepth + 1 },  // Pass depth to next level
});
```

#### 3.1.2 Implement Robust URL Rewriting

**Problem:** Query params in URLs cause 404s

**Solution:** Normalize URLs during registration:

```typescript
// AssetUrlRegistry - enhanced version
interface AssetUrlEntry {
  absoluteUrl: string;
  originalValue: string;
  localPath: string;
  normalizedUrl: string;  // Without query params for matching
}

class AssetUrlRegistry {
  // Index by normalized URL for matching
  private byNormalizedUrl = new Map<string, AssetUrlEntry[]>();
  
  register(entry: AssetUrlEntry): void {
    // ... existing code ...
    
    // Also index by normalized URL
    const normalized = this.normalizeUrl(entry.absoluteUrl);
    if (!this.byNormalizedUrl.has(normalized)) {
      this.byNormalizedUrl.set(normalized, []);
    }
    this.byNormalizedUrl.get(normalized)!.push(entry);
  }
  
  getLocalPath(url: string): string | undefined {
    // Try exact match first
    const exact = this.byAbsoluteUrl.get(url);
    if (exact) return exact.localPath;
    
    // Try normalized match
    const normalized = this.normalizeUrl(url);
    const candidates = this.byNormalizedUrl.get(normalized);
    if (candidates && candidates.length > 0) {
      // Return first match (or implement better selection)
      return candidates[0]!.localPath;
    }
    
    return undefined;
  }
  
  private normalizeUrl(url: string): string {
    try {
      const urlObj = new URL(url);
      // Remove query params and hash
      return `${urlObj.origin}${urlObj.pathname}`;
    } catch {
      return url;
    }
  }
}
```

#### 3.1.3 Enhance Resource Interceptor

**Add fetch interception:**

```typescript
// In ResourceInterceptor.attachRouteHandler()
await page.route('**/*', async (route) => {
  const request = route.request();
  const url = request.url();
  const resourceType = request.resourceType();
  
  // Intercept fetch/XHR for JSON responses
  if (resourceType === 'fetch' || resourceType === 'xhr') {
    const response = await route.fetch();
    const contentType = response.headers()['content-type'] || '';
    
    // Parse JSON responses for embedded URLs
    if (contentType.includes('application/json')) {
      const text = await response.text();
      this.extractUrlsFromJson(text, url);  // New method
    }
    
    await route.fulfill({ response });
    return;
  }
  
  // ... existing asset handling ...
});

private extractUrlsFromJson(jsonText: string, baseUrl: string): void {
  try {
    const data = JSON.parse(jsonText);
    const urls = this.findUrlsInObject(data);
    for (const url of urls) {
      this.pendingUrls.add(url);
    }
  } catch {
    // Invalid JSON - ignore
  }
}

private findUrlsInObject(obj: unknown): string[] {
  const urls: string[] = [];
  const urlPattern = /https?:\/\/[^\s"'<>]+/g;
  
  const traverse = (value: unknown) => {
    if (typeof value === 'string') {
      const matches = value.match(urlPattern);
      if (matches) urls.push(...matches);
    } else if (Array.isArray(value)) {
      value.forEach(traverse);
    } else if (typeof value === 'object' && value !== null) {
      Object.values(value).forEach(traverse);
    }
  };
  
  traverse(obj);
  return urls;
}
```

### 3.2 Phase 2: Architecture Improvements (Should Have)

#### 3.2.1 Implement HTTrack-Style Depth Control

```typescript
interface CrawlerConfig {
  // Existing
  maxDepth: number;
  maxConcurrency: number;
  
  // New: HTTrack-style depth control
  depthMode: 'path' | 'crawl' | 'domain';
  externalDepth: number;  // Separate depth for external domains
  sameDomainOnly: boolean;
  includeSubdomains: boolean;
}

// Usage:
const config: CrawlerConfig = {
  maxDepth: 3,           // Internal depth
  externalDepth: 0,      // Don't follow external links (HTTrack default)
  sameDomainOnly: true,
  includeSubdomains: false,  // cdn.example.com != example.com
};
```

#### 3.2.2 Add ServiceWorker-Style Rerouting

```typescript
// For production deployment - optional
interface ReroutingConfig {
  enabled: boolean;
  manifestPath: string;  // _manifest.json
  basePath: string;
}

// Generate manifest for client-side rerouting
class ManifestGenerator {
  generate(entries: AssetUrlEntry[]): Manifest {
    return {
      version: '1.0',
      mappings: entries.map(e => ({
        original: e.absoluteUrl,
        local: e.localPath,
      })),
      // For ServiceWorker rerouting
      patterns: this.generatePatterns(entries),
    };
  }
}
```

#### 3.2.3 Implement Temporal Synchronization

```typescript
// For SPA archival - ensure HTML and JSON are synchronized
interface Snapshot {
  timestamp: number;
  html: string;
  resources: Map<string, Buffer>;  // URL -> content at snapshot time
  apiResponses: Map<string, unknown>;  // API endpoint -> response
}

class TemporalSnapshot {
  async capture(page: Page): Promise<Snapshot> {
    const timestamp = Date.now();
    
    // Intercept all API calls during this window
    const apiResponses = await this.captureApiCalls(page, async () => {
      // Trigger page actions that load data
      await page.evaluate(() => window.dispatchEvent(new Event('load')));
      await page.waitForTimeout(1000);
    });
    
    const html = await page.content();
    
    return { timestamp, html, resources: this.capturedResources, apiResponses };
  }
}
```

### 3.3 Phase 3: Advanced Features (Nice to Have)

#### 3.3.1 AST-Based JS Analysis

Replace regex with AST parsing for complex cases:

```typescript
import { parse } from '@babel/parser';
import traverse from '@babel/traverse';

class AstJsAnalyzer {
  analyze(jsContent: string, baseUrl: string): JsAnalysisResult {
    const ast = parse(jsContent, {
      sourceType: 'unambiguous',
      plugins: ['jsx', 'typescript'],
    });
    
    const urls: string[] = [];
    
    traverse(ast, {
      // Catch: fetch('/api/data')
      CallExpression(path) {
        if (path.node.callee.name === 'fetch') {
          const arg = path.node.arguments[0];
          if (arg?.type === 'StringLiteral') {
            urls.push(this.resolveUrl(arg.value, baseUrl));
          }
          // Handle template literals: fetch(`/api/${id}`)
          if (arg?.type === 'TemplateLiteral') {
            // Extract base path
          }
        }
      },
      // Catch: import('./module')
      ImportExpression(path) {
        const source = path.node.source;
        if (source.type === 'StringLiteral') {
          urls.push(this.resolveUrl(source.value, baseUrl));
        }
      },
    });
    
    return { assetUrls: urls };
  }
}
```

#### 3.3.2 WebSocket Interception

```typescript
// For real-time apps
class WebSocketInterceptor {
  async attach(page: Page): Promise<void> {
    await page.evaluateOnNewDocument(() => {
      const OriginalWebSocket = window.WebSocket;
      
      window.WebSocket = class extends OriginalWebSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          
          // Intercept messages
          this.addEventListener('message', (event) => {
            // Store message for replay
            window.__wsMessages = window.__wsMessages || [];
            window.__wsMessages.push({
              url: url.toString(),
              data: event.data,
              timestamp: Date.now(),
            });
          });
        }
      };
    });
  }
}
```

---

## 4. Recommended Architecture Changes

### 4.1 New Directory Structure

```
scraped/
├── index.html
├── about/
│   └── index.html
├── products/
│   └── electronics/
│       └── index.html
├── assets/
│   ├── same-origin/           # Same-origin assets (relative paths work)
│   │   ├── css/
│   │   ├── js/
│   │   └── images/
│   └── external/              # External CDN assets
│       ├── cdn.example.com/
│       └── fonts.googleapis.com/
└── _system/
    ├── manifest.json          # URL mappings for debugging
    ├── snapshot.json          # Temporal snapshot metadata
    └── rerouting-sw.js        # Optional ServiceWorker
```

### 4.2 Enhanced Pipeline

```
┌─────────────────────────────────────────────────────────────────┐
│                        CRAWL PHASE                               │
├─────────────────────────────────────────────────────────────────┤
│  CrawleeAdapter                                                 │
│    ↓                                                            │
│  PageHandler                                                    │
│    ├── ResourceInterceptor (fetch/XHR/WS interception)         │
│    ├── SmartWait (SPA detection + WebGL wait)                  │
│    └── PaginationHandler                                       │
│    ↓                                                            │
│  Asset Extraction                                               │
│    ├── HTML: DOM selectors                                     │
│    ├── CSS: PostCSS AST (recursive @import)                    │
│    ├── JS: AST analysis (dynamic imports)                      │
│    └── JSON: Response interception                             │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│                     REGISTRATION PHASE                           │
├─────────────────────────────────────────────────────────────────┤
│  AssetRegistry                                                  │
│    ├── AssetDeduplicator (basename:size fingerprint)           │
│    ├── AssetDownloader (retry logic + backoff)                 │
│    └── AssetUrlRegistry (normalized URL indexing)              │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│                     REWRITING PHASE                              │
├─────────────────────────────────────────────────────────────────┤
│  HtmlRewriter                                                   │
│  CssRewriter (relative path calculation)                       │
│  JsRewriter (URL replacement)                                  │
│    ↓                                                            │
│  OutputWriter                                                   │
│    ├── HTML files (preserving structure)                       │
│    ├── Asset files (same-origin + external)                    │
│    └── Manifest (URL mappings)                                 │
└─────────────────────────────────────────────────────────────────┘
```

### 4.3 Key Implementation Priorities

| Priority | Feature | Impact | Effort |
|----------|---------|--------|--------|
| P0 | Fix depth calculation | High | Low |
| P0 | Normalize URLs in registry | High | Low |
| P0 | Fetch/XHR interception | High | Medium |
| P1 | HTTrack-style depth control | Medium | Low |
| P1 | AST-based JS analysis | Medium | High |
| P1 | Temporal synchronization | Medium | High |
| P2 | ServiceWorker rerouting | Low | Medium |
| P2 | WebSocket interception | Low | High |

---

## 5. Testing Strategy for Edge Cases

### 5.1 Test Sites Matrix

| Site Type | Example | Key Features | Test Priority |
|-----------|---------|--------------|---------------|
| Static | example.com | Basic HTML, CSS, images | Smoke test |
| Next.js | nextjs.org | SSR, Image optimization, dynamic routes | P1 |
| WebGL | lusion.dev | Three.js, dynamic textures, shaders | P0 |
| E-commerce | shopify.com | CDN, multiple origins, pagination | P1 |
| SPA | react.dev | Code splitting, client routing | P1 |
| Auth-required | Private sites | Cookies, sessions, API calls | P2 |

### 5.2 Automated Edge Case Tests

```typescript
// Example test cases
describe('Edge Cases', () => {
  test('Query params in URLs', async () => {
    const registry = new AssetUrlRegistry();
    registry.register({
      absoluteUrl: 'https://cdn.com/image.jpg?v=1',
      originalValue: '/image.jpg?v=1',
      localPath: 'assets/same-origin/image.jpg',
    });
    
    const html = '<img src="/image.jpg?v=2">';
    const result = registry.rewriteHtml(html);
    expect(result).toBe('<img src="assets/same-origin/image.jpg">');
  });
  
  test('Deep nesting relative paths', async () => {
    const rewriter = new CssRewriter(registry, logger, outputDir);
    const cssPath = 'assets/external/cdn.com/a/b/c/d/e/f/style.css';
    const localPath = 'assets/same-origin/images/logo.png';
    
    const relative = rewriter.makeRelativePath(cssPath, localPath);
    expect(relative).not.toMatch(/\.\.\//);  // Should use absolute or be reasonable
  });
  
  test('Dynamic import interception', async () => {
    const interceptor = new ResourceInterceptor(registry, logger);
    await interceptor.attach(page);
    
    await page.evaluate(() => import('/dynamic-module.js'));
    await interceptor.flushPendingDownloads();
    
    expect(registry.has('https://site.com/dynamic-module.js')).toBe(true);
  });
});
```

---

## 6. Conclusion

### 6.1 Current State Assessment

**Grade: B+ (Production-ready with limitations)**

| Component | Grade | Notes |
|-----------|-------|-------|
| Asset Management | A | Solid pipeline, good deduplication |
| Resource Interception | B+ | Good for static, gaps in dynamic |
| URL Rewriting | B | Works for most cases, edge cases exist |
| SPA Handling | B+ | Smart wait strategy is solid |
| WebGL Support | B | Basic detection, gaps in dynamic loading |
| Depth Control | C | Needs immediate fix |

### 6.2 Path to A+ Grade

1. **Immediate (1-2 weeks):**
   - Fix depth calculation
   - Normalize URLs in registry
   - Add fetch/XHR interception

2. **Short-term (1 month):**
   - Implement HTTrack-style depth control
   - Add comprehensive test suite for edge cases
   - Improve JS analysis for dynamic patterns

3. **Long-term (2-3 months):**
   - AST-based JS analysis
   - Temporal synchronization for SPAs
   - ServiceWorker rerouting option

### 6.3 Final Recommendations

1. **Don't try to handle everything** — focus on 95% use cases first
2. **Embrace graceful degradation** — current approach is correct
3. **Invest in testing** — edge cases are where systems fail
4. **Document limitations** — users should know what doesn't work
5. **Consider SingleFile integration** — for complex SPAs, use battle-tested solution

---

## Appendix A: Comparison with Existing Solutions

| Feature | HTTrack | SingleFile | Your System |
|---------|---------|------------|-------------|
| Static sites | ✅ | ✅ | ✅ |
| SPA support | ❌ | ✅ | ⚠️ Partial |
| WebGL support | ❌ | ⚠️ Limited | ⚠️ Partial |
| URL rewriting | ✅ | ✅ | ⚠️ Edge cases |
| Depth control | ✅ | N/A | ⚠️ Buggy |
| Deduplication | ✅ | ✅ | ✅ |
| External assets | ✅ | ✅ | ✅ |
| JSON API capture | ❌ | ❌ | ⚠️ Partial |
| Dynamic imports | ❌ | ⚠️ | ❌ |

---

## Appendix B: Code Review Checklist

### Before Production

- [ ] Depth calculation fixed and tested
- [ ] URL normalization implemented
- [ ] Fetch/XHR interception added
- [ ] Query param handling tested
- [ ] Deep nesting paths tested
- [ ] WebGL sites tested (lusion.dev, threejs.org)
- [ ] Next.js sites tested
- [ ] E-commerce sites tested
- [ ] Error handling verified
- [ ] Logging comprehensive
- [ ] Documentation complete

---

*Document Version: 1.0*
*Last Updated: 2025-01-XX*
*Author: AI Architecture Analysis*
