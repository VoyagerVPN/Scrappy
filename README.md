# Srappy

[![npm version](https://img.shields.io/badge/version-0.1.0-blue.svg)](https://github.com/horggorg88/srappy)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node](https://img.shields.io/badge/Node-%3E%3D18.0.0-green.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue.svg)](https://www.typescriptlang.org/)

**CLI-утилита для скраппинга фронтенда современных веб-сайтов с полной автономностью.**

Скачанные сайты работают **offline** без веб-сервера. Поддержка SPA, WebGL, интерактивных анимаций и сложного JavaScript.

---

## Contents

- [Features](#features)
- [Quick Start](#quick-start)
- [Usage](#usage)
- [Output Structure](#output-structure)
- [Architecture](#architecture)
- [Scraping Pipeline](#scraping-pipeline)
- [Tech Stack](#tech-stack)
- [Comparison](#comparison)
- [Known Limitations](#known-limitations)
- [Contributing](#contributing)
- [License](#license)

---

## Features

| Category | Capabilities |
|----------|-------------|
| **SPA Support** | React, Vue, Next.js, Angular, Svelte, Wix, Tilda, Webflow — full client-side rendering |
| **Offline Ready** | Downloaded sites work without server — just open `index.html` |
| **Clean URLs** | `/about/` → `about/index.html`, relative paths everywhere |
| **Asset Deduplication** | Content-hash based deduplication, each file downloaded once |
| **Tracker Blocking** | Google Analytics, Facebook Pixel, etc. — auto blocked |
| **WebGL/Canvas** | Full support via CDP interception + network capture |
| **Security** | SSRF protection, private IP blocking |
| **Branding Extraction** | Colors, fonts, spacing — automatic design tokens |
| **React Generation** | Optional React component output with Tailwind CSS |

---

## Quick Start

```bash
# Clone repository
git clone https://github.com/horggorg88/srappy.git
cd srappy

# Install dependencies
npm install

# Run CLI scrape (output auto-generated: output/example-com-YYYY-MM-DD-HH-mm-ss)
npx tsx src/cli/index.ts scrape https://example.com --depth 3

# Or with custom output directory
npx tsx src/cli/index.ts scrape https://example.com --output ./my-site

# Convert to React components
npx tsx src/cli/index.ts convert my-site --tailwind
```

**Requirements:** Node.js ≥ 18.0.0, Chromium (auto-installed via `playwright install`)

---

## Usage

### CLI Commands

```bash
Usage: srappy [command] [options]

Commands:
  scrape <url>  Scrape website and save to local folder
  convert <project>  Convert scraped project to React components
  list  List all scraped projects

# Scrape options
srappy scrape https://example.com [options]
  -d, --depth <number>    Crawling depth (default: 5)
  -o, --output <path>     Output directory (auto-generated if not specified)
  -s, --strategy <type>   Strategy: auto | static | spa (default: auto)
  -r, --react             Auto-convert to React after scraping
  --tailwind              Use Tailwind CSS (default: true)

# Convert options
srappy convert <project> [options]
  -o, --output <path>     Base directory with scraped projects (default: ./scraped)
  --tailwind              Use Tailwind CSS (default: true)
  --overwrite             Overwrite existing React components
  --name <name>           Project name (default: folder name)
```

---

## Output Structure

```
scraped/
├── example-com-2026-02-28-12-30-45/     # Оригинальная статика (offline-ready)
│   ├── index.html                        # Main page
│   ├── about/
│   │   └── index.html                    # /about/ page
│   ├── contact/
│   │   └── index.html                    # /contact/ page
│   ├── static/                           # Same-origin assets
│   │   ├── _css/
│   │   │   └── styles.css                # Rewritten CSS
│   │   ├── _img/
│   │   │   └── logo.png
│   │   └── _js/
│   │       └── bundle.js
│   ├── _external/                        # Cross-origin assets
│   │   └── cdn.jsdelivr.net/
│   │       └── npm/react@18/
│   │           └── umd/react.production.min.js
│   ├── _system/
│   │   └── manifest.json                 # URL → localPath mappings
│   ├── sw.js                             # Service Worker for offline
│   └── logs/
│       ├── main.log
│       ├── errors.log
│       └── performance.log
│
└── example-com-2026-02-28-12-30-45-react/  # React версия (отдельно!)
    ├── src/
    │   ├── components/
    │   │   ├── MainHero.tsx
    │   │   ├── MainFeatures.tsx
    │   │   └── MainCta.tsx
    │   ├── App.tsx                        # Главный компонент
    │   ├── main.tsx                       # Entry point
    │   └── index.css                      # CSS variables
    ├── static/                            # Скопированные ассеты
    ├── _external/
    ├── package.json
    ├── vite.config.ts
    ├── tsconfig.json
    └── tailwind.config.js                 # Если --tailwind
```

**Важно:** React версия создаётся в отдельной папке `{projectId}-react/`. Оригинальная статика остаётся неизменной и полностью функциональна для offline использования.

---

## Architecture

### Layer Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              ENTRY POINTS                                    │
│  CLI (scrape/convert/list) → CrawlerRunner → DI Container                   │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
         ┌────────────────────────────┼────────────────────────────┐
         ▼                            ▼                            ▼
┌─────────────────────┐  ┌─────────────────────┐  ┌─────────────────────┐
│   CRAWLER LAYER     │  │    ASSET LAYER      │  │   OUTPUT LAYER      │
│                     │  │                     │  │                     │
│ HybridCrawler       │  │ AssetRegistry       │  │ OutputWriter        │
│ ├─ StaticStrategy   │  │ AssetManager        │  │ ├─ HtmlWriter       │
│ ├─ SpaStrategy      │  │ AssetUrlRegistry    │  │ ├─ UrlRewriter      │
│ └─ SiteTypeDetector │  │ AssetDownloader     │  │ ├─ CssPostProcessor │
│                     │  │ AssetPathResolver   │  │ ├─ ManifestGenerator│
│ Interceptors:       │  │ AssetSkipPatterns   │  │ └─ SwOrchestrator   │
│ ├─ CdpNetworkCapture│  │ AssetDeduplicator   │  │    ├─ SWGenerator   │
│ ├─ ResourceIntercept│  │ AssetContentProcessor│  │    ├─ SwCodeBuilder │
│ ├─ StreamingFilter  │  │                     │  │    └─ NavMapBuilder │
│ └─ TrackerBlocker   │  │ Rewriters:          │  │                     │
│                     │  │ CssAnalyzer         │  │                     │
│ Handlers:           │  │ ContentTypeResolver │  │                     │
│ ├─ PageHandler      │  │ CanonicalCdnStrategy│  │                     │
│ ├─ SmartWait        │  │ PathUtils           │  │                     │
│ ├─ ScrollAnimator   │  │                     │  │                     │
│ ├─ LazyResourceTrig │  │ Rewriters:          │  │                     │
│ ├─ DomCleanup       │  │ ├─ LightningCssRewr │  │                     │
│ ├─ DomStability     │  │ ├─ PostCssRewriter  │  │                     │
│ ├─ CssVariableInj.  │  │ ├─ AssetHtmlRewriter│  │                     │
│ ├─ AnimationWaiter  │  │ └─ CssPathResolver  │  │                     │
│ ├─ AnimationReset   │  │ Processors:         │  │                     │
│ ├─ CookieHandler ✓  │  │ ├─ CssProcessor     │  │                     │
│ ├─ PaginationHand. ✓│  │ ├─ CssInJsExtractor │  │                     │
│ ├─ HtmlCapture      │  │ ├─ NextImageProcessor│  │                     │
│ ├─ AssetExtractor   │  │ └─ TildaCssExtractor│  │                     │
│ ├─ CdpResourceHand. │  │                     │  │                     │
│ ├─ AudioVideoExtr.  │  │                     │  │                     │
│ ├─ LinkExtractor    │  │                     │  │                     │
│ ├─ FontLoader •     │  │                     │  │                     │
│ └─ WixRouteExtr.    │  │                     │  │                     │
└─────────────────────┘  └─────────────────────┘  └─────────────────────┘
         │                        │                        │
         └────────────────────────┼────────────────────────┘
                                  ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                         ANALYSIS LAYER                                       │
│  BrandingExtractor, CssTokenExtractor, TailwindMapper, HtmlComponentDetect  │
│  Extractors: ColorExtractor, FontExtractor, LogoExtractor                    │
│  Strategies: FlexboxMapping, TypographyMapping, SpacingMapping, PositionSize│
└─────────────────────────────────────────────────────────────────────────────┘
                                  │
                                  │ DesignTokenExtractor (bridge)
                                  ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                        GENERATION LAYER                                      │
│  HtmlToReactConverter → ProjectBundler → React Bundle                       │
│  ├─ HtmlToJsxConverter    ├─ ComponentCodeBuilder                           │
│  ├─ SvgToJsxTransformer   ├─ ImportResolver                                 │
│  ├─ StyleToObjectConverter├─ HtmlSanitizer                                  │
│  └─ DomSectionSplitter    └─ EventHandlerExtractor                           │
└─────────────────────────────────────────────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                          DOMAIN LAYER (DDD)                                  │
│  Entities: Asset, Page, Project                                             │
│  Value Objects: AssetFingerprint, FilePath, Url                             │
│  Services: AssetDeduplicationService, UrlNormalizationService               │
│  Ports: IAssetRepository, IProjectRepository                                │
└─────────────────────────────────────────────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                      INFRASTRUCTURE LAYER                                    │
│  DI Container (factory): src/di/container.ts                                │
│  Tokens: Logger, Security, AssetManager, Crawler, OutputWriter, etc.        │
└─────────────────────────────────────────────────────────────────────────────┘

✓ = Integrated in PageHandler/PagePreparationHelper
• = Static/Functional (no instance needed)
•• = Created inline in consumer (not in DI Container)
⚠️ = Async initialization required before use
```

### DI Container

Проект использует **два механизма Dependency Injection**:

**1. Factory-based (src/di/container.ts):** Основной контейнер, используемый в продакшене.

```typescript
const container = createContainer(config);

// Core Services
container.logger           // Логирование
container.security         // SSRF protection

// Asset Layer
container.assetRegistry    // Координация скачивания + дедупликация
container.assetManager     // Batch download facade
container.assetUrlRegistry // URL → localPath маппинг
container.cssAnalyzer      // CSS URL extraction
container.cssRewriter      // CSS post-processing

// Crawler Layer
container.hybridCrawler    // Главный краулер (Strategy pattern)
container.pageHandler      // Обработчик страниц (Coordinator)
container.resourceInterceptor // WebGL/images/fonts interception
container.cdpCapture       // XHR/Fetch/WebSocket capture
container.mediaExtractor   // Audio/video extraction
container.animationHandler // CSS animations handling
container.orchestrator     // Координация пайплайна
container.requestFilter    // Streaming URL filtering

// Analysis Layer
container.componentDetector  // HTML component detection
container.brandingExtractor  // Colors, fonts, logo extraction
container.cssTokenExtractor  // CSS custom properties
container.tailwindMapper     // Tailwind class mapping

// Generation Layer
container.htmlSanitizer      // XSS protection
container.htmlToJsxConverter // HTML → JSX transformation
container.svgTransformer     // SVG → JSX transformation
container.styleConverter     // style="" → style={{}}
container.eventExtractor     // Event handlers extraction
container.componentBuilder   // React component code generation
container.importResolver     // Import statements generation
container.projectBundler     // React project bundling
```

**Inline Creation (не в DI Container):**

Некоторые компоненты создаются inline внутри потребителей для инкапсуляции:

| Компонент | Где создаётся | Причина |
|-----------|---------------|---------|
| `AssetDeduplicator` | `AssetRegistry` constructor | Инкапсуляция fingerprint логики |
| `CssVariableInjector` | `PageHandler` constructor | Tightly coupled с page processing |
| `HtmlCapture` | `PageHandler` constructor | Tightly coupled с page processing |
| `AssetExtractor` | `PageHandler` constructor | Tightly coupled с page processing |
| `CdpResourceHandler` | `PageHandler` constructor | Optional, зависит от cdpCapture |

**Static/Functional Handlers (без инстансов):**

| Функция | Файл | Использование |
|---------|------|---------------|
| `handleCookieConsent()` | CookieHandler.ts | `await handleCookieConsent(page)` |
| `applyTrackerBlocker()` | TrackerBlocker.ts | `await applyTrackerBlocker(page)` |
| `DomCleanup.execute()` | DomCleanup.ts | `await DomCleanup.execute(page)` |
| `AnimationStateReset.apply()` | AnimationStateReset.ts | Static post-processing |
| `waitForPageReady()` | SmartWait.ts | 7-phase wait strategy |
| `waitForFonts()` | FontLoader.ts | CSS Font Loading API |

### Asset Lifecycle (Two-Phase Registration)

AssetUrlRegistry использует двухфазный подход для корректного HTML rewriting:

```
Phase 1: Pre-Registration (до скачивания)
    │
    ├─ AssetExtractor.extractFromPage() → {absoluteUrl, originalValue}
    │
    ├─ AssetUrlRegistry.preRegister({
    │      absoluteUrl: "https://cdn.com/logo.png",
    │      originalValue: "../images/logo.png",  // ← Критично для rewriting!
    │      localPath: "_external/cdn.com/logo.png"
    │  })
    │
    └─ originalValue сохраняется для последующего rewriting

Phase 2: Download & Registration (после скачивания)
    │
    ├─ AssetRegistry.register(url) → download → deduplicate
    │
    ├─ AssetUrlRegistry.markDownloaded(url, size)
    │
    └─ HTML rewriting использует originalValue:
        <img src="../images/logo.png">
                     ↓
        <img src="_external/cdn.com/logo.png">
```

**Зачем две фазы?**

| Проблема | Решение |
|----------|---------|
| Относительные пути в HTML | originalValue сохраняет `../images/logo.png` |
| Абсолютные URLs | originalValue = absoluteUrl |
| Дубликаты путей | Дедупликация по fingerprint |

### CDP Resources Capture (SPA Strategy)

Для SPA сайтов перехват ресурсов через Chrome DevTools Protocol:

```
Pre-Navigation Hooks:
    │
    ├─ CdpNetworkCapture.attach(page)
    │   └─ Перехват XHR/Fetch/WebSocket/JSON API
    │
    └─ ResourceInterceptor.attach(page)
        └─ Перехват images/fonts/CSS/JS/WebGL

Page Processing:
    │
    ├─ getPendingUrls() → URLs из network responses
    │
    ├─ saveCapturedResources(pathResolver)
    │   └─ Сохранение response bodies напрямую на диск
    │
    └─ AssetUrlRegistry.preRegister() без повторного скачивания
```

**Преимущества CDP Capture:**

| Без CDP Capture | С CDP Capture |
|-----------------|---------------|
| WebGL textures не видны в DOM | Захват через network interception |
| XHR/fetch JSON не скачивается | Перехват response body |
| Повторное скачивание для сохранения | Сохранение напрямую из memory |

---

## Scraping Pipeline

### Phase 1: Site Detection

```
SiteTypeDetector.detectFromUrl(url)
  ├─ HTTP Headers Analysis (X-Powered-By, Server)
  ├─ HTML Pattern Matching (framework signatures)
  ├─ Behavioural Analysis (CSR vs SSR detection)
  └─ WebGL Detection (canvas, Three.js, Babylon.js)
```

**Detection Result → Strategy Selection:**
- `static` → StaticCrawlerStrategy (CheerioCrawler, 8-12x faster)
- `spa/*` → SpaCrawlerStrategy (PlaywrightCrawler, JS rendering)
- WebGL/Canvas → Always SPA strategy

### Phase 2: Crawling

**StaticCrawlerStrategy:**
1. Fetch HTML via ImpitHttpClient (TLS fingerprinting)
2. Parse with Cheerio
3. Extract links & assets
4. Download assets in parallel
5. Rewrite URLs in HTML
6. Save to output

**SpaCrawlerStrategy:**
1. Launch Playwright browser
2. Attach interceptors:
   - `CdpNetworkCapture` — XHR/Fetch/WebSocket/JSON API
   - `ResourceInterceptor` — Images, fonts, CSS, JS, WebGL
3. **Handle cookie consent** (CookieHandler)
4. **Apply tracker blocker** (TrackerBlocker)
5. Wait for page ready (7 phases):
   - DOMContentLoaded → Load → NetworkIdle → SPA Delay
   - MutationObserver → Fonts → WebGL Canvas
6. Inject CSS variables (computed values)
7. Trigger lazy resources (aggressive scroll + LazyResourceTrigger)
8. DOM Cleanup (slot-machine fix)
9. Capture pending URLs from CDP
10. Download assets in parallel
11. Save captured CDP resources
12. Rewrite URLs in HTML
13. Save to output

### Phase 3: Finalization

```
OutputWriter.writeHtml() (per page)
  ├─ rewriteHtmlLinks()
  ├─ SwOrchestrator.injectRegistration()
  │   └─ Inject <script>navigator.serviceWorker.register()</script> before </body>
  └─ SwOrchestrator.addPage()
      └─ Register page for SPA Navigation Map

OutputWriter.finalize()
  ├─ CssPostProcessor.processAll()
  │   └─ Find all .css files → Rewrite url() with local paths
  ├─ ManifestGenerator.generate()
  │   └─ _system/manifest.json (URL → localPath mappings for debugging)
  └─ SwOrchestrator.generate()
      ├─ Create SW manifest (in-memory, embedded into sw.js)
      └─ ServiceWorkerGenerator.generate()
          ├─ NavigationMapBuilder.build()
          │   └─ Build { urlPath → localHtmlPath } for SPA routing
          ├─ SwCodeBuilder.build()
          │   └─ Generate sw.js with embedded:
          │       ├─ Asset mappings (original URL → local file)
          │       ├─ Navigation map (SPA routing)
          │       └─ Cache management (install/activate/fetch)
          └─ Write sw.js to output directory
```

### Asset Deduplication

Content-based deduplication via fingerprint (`basename:size`):

```typescript
// AssetDeduplicator
fingerprint = `${basename}:${size}`;

// Duplicate check
if (deduplicator.check(url, size, localPath).isDuplicate) {
  // Skip download, reuse existing file
  return existingLocalPath;
}
```

### URL Rewriting Strategy

**HTML:** AssetUrlRegistry.rewriteHtml()
- Absolute URLs → local paths
- Relative URLs → resolved via originalValue

**CSS:** CssRewriter.rewriteFile()
- PostCSS AST parsing
- url() resolution relative to CSS file location
- Graceful fallback to regex on malformed CSS

**JavaScript:** Service Worker interception (NO rewriting!)
- SW intercepts fetch requests
- Maps original URLs to local files
- Preserves executable code integrity

### SPA Navigation Support

Service Worker обеспечивает **client-side routing** для скачанных SPA сайтов:

```
Navigation Request (/about/)
    │
    ▼
SW fetch interceptor
    │
    ├─ Check NavigationMap: /about/ → /about/index.html
    │
    └─ Return local HTML file (replaces React Router, Vue Router, etc.)
```

**Как это работает:**
1. `NavigationMapBuilder` собирает все страницы в `{ urlPath: localHtmlPath }` map
2. SW перехватывает `request.mode === 'navigate'`
3. Ищет путь в NavigationMap и возвращает локальный HTML
4. Fallback на `/index.html` для неизвестных путей

**Преимущества:**
- Оригинальный JavaScript остаётся нетронутым
- SPA routing работает offline без модификаций
- Поддержка React Router, Vue Router, Next.js, etc.

### React Generation Pipeline

Конвертация заскрапленного проекта в React компоненты:

```
convert <project>
    │
    ▼
ScrapedProjectsManager.convertToReact()
    ├─ 1. Initialize Sanitizer ⚠️
    │      └─ HtmlSanitizer.initialize() (async, DOMPurify setup)
    ├─ 2. Load AssetUrlRegistry from manifest.json
    │      └─ URL mappings for local paths rewriting
    ├─ 3. Scan HTML files (index.html + subpages)
    ├─ 4. Convert HTML → Components
    │      └─ HtmlToReactConverter
    │          ├─ DomSectionSplitter (split into sections)
    │          ├─ HtmlSanitizer.sanitize() (XSS protection)
    │          ├─ HtmlToJsxConverter (HTML → JSX)
    │          └─ SvgToJsxTransformer (SVG → JSX)
    ├─ 5. Extract Design Tokens ✓
    │      └─ DesignTokenExtractor (Analysis → Generation bridge)
    │          ├─ BrandingExtractor (colors, fonts, logo)
    │          └─ CssTokenExtractor (CSS variables)
    ├─ 6. Bundle React Project
    │      └─ ProjectBundler.bundle(components, tokens, options)
    │          ├─ Generate App.tsx, main.tsx
    │          ├─ Generate index.css with CSS custom properties
    │          ├─ Generate tailwind.config.js (optional)
    │          ├─ Generate package.json, vite.config.ts
    │          └─ Create manifest.json
    └─ 7. Write files + copy assets
           └─ ProjectFileOps.writeBundle() + copyAllAssets()

⚠️ = Async initialization required before use
```

**Design Token Flow:**

```
HTML + CSS files
    │
    ▼
DesignTokenExtractor
    ├─ BrandingExtractor.extract(html, css, baseUrl)
    │   ├─ ColorExtractor → primary, secondary, accent, etc.
    │   ├─ FontExtractor → headings, body
    │   └─ LogoExtractor → logo URL
    └─ CssTokenExtractor.extract(css)
        └─ CSS custom properties (--color-primary, --font-body)
    │
    ▼
DesignTokens { colors, fonts, colorScheme, logo? }
    │
    ▼
ProjectBundler.bundle(components, tokens, options)
    ├─ index.css → :root { --color-primary: #xxx; ... }
    └─ tailwind.config.js → theme.extend.colors
```

---

## Key Integrations

### Cookie Handling

Автоматическая обработка cookie consent баннеров:

```typescript
// Integrated in PageHandler.preparePage()
await handleCookieConsent(page);

// Selectors from @core/constants/selectors.ts
COOKIE_CONSENT_SELECTORS = [
  '#onetrust-accept-btn-handler',  // OneTrust
  'button[aria-label*="Accept"]',  // Generic
  '.cc-accept',                     // CookieConsent
  // ... 15+ selectors
];
```

### Pagination Support

Три типа пагинации через `PaginationHandler`:

| Type | Detection | Handling |
|------|-----------|----------|
| **Infinite Scroll** | Height change on scroll | Auto-scroll (max 10 steps) |
| **Load More** | Button detection | Click until exhausted |
| **Classic** | Pagination links | Extract all page URLs |

```typescript
// Integrated in PagePreparationHelper (opt-in)
const result = await detectPaginationType(page);
if (result === PaginationType.INFINITE_SCROLL) {
  await handleInfiniteScroll(page, maxScrollSteps);
}
```

### Tracker Blocking

Автоматическая блокировка аналитики:

```typescript
// Integrated in PageHandler.preparePage()
await applyTrackerBlocker(page);

// Blocked domains
BLOCKED_DOMAINS = [
  'google-analytics.com',
  'googletagmanager.com',
  'facebook.net/tr',
  // ... 20+ domains
];
```

---

## Tech Stack

| Layer | Technologies |
|-------|--------------|
| **Runtime** | Node.js 18+, TypeScript 5.9 |
| **Crawling** | Crawlee 3.16, Playwright 1.58, Cheerio |
| **HTTP Client** | ImpitHttpClient (TLS fingerprinting) |
| **CSS Processing** | PostCSS, LightningCSS, postcss-value-parser |
| **HTML Processing** | jsdom, DOMPurify |
| **Code Analysis** | PostCSS AST, LightningCSS visitor API |
| **React Generation** | React 19, custom JSX transformers |
| **Offline Support** | Service Worker, Manifest |

---

## Comparison

| Feature | Srappy | HTTrack | SingleFile | Puppeteer |
|---------|--------|---------|------------|-----------|
| SPA Support | ✅ Full | ❌ Limited | ✅ Yes | Manual |
| WebGL/Canvas | ✅ Yes | ❌ No | ⚠️ Partial | Manual |
| Offline Mode | ✅ SW | ✅ Yes | ✅ Yes | ❌ No |
| React Output | ✅ Yes | ❌ No | ❌ No | Manual |
| Asset Dedup | ✅ Yes | ⚠️ Basic | ❌ No | Manual |
| Deep Crawling | ✅ Yes | ✅ Yes | ❌ Single page | Manual |
| CLI | ✅ Yes | ✅ Yes | ✅ Extension | ❌ Library |

---

## Known Limitations

- **No proxy support** — Designed for local use
- **No CAPTCHA solving** — Beyond basic scope
- **No robots.txt respect** — Ignores restrictions
- **No source map analysis** — Intentionally avoided
- **No video streaming support** — HLS/DASH partially captured
- **No persistent asset cache** — Assets re-downloaded on each run
- **206 Partial Content** — Service Worker doesn't cache range requests
- **CSS file limit in token extraction** — DesignTokenExtractor limited to 10 CSS files
- **Single-threaded deduplication** — AssetDeduplicator not persisted between runs

---

## Design Decisions

| Решение | Обоснование |
|---------|-------------|
| **SW вместо JS Rewriting** | JS rewriting ломает executable code (пустые строки, паттерны). SW перехватывает fetch без модификации кода. |
| **Inline AssetDeduplicator** | Инкапсуляция fingerprint логики внутри AssetRegistry. Не требуется внешняя координация. |
| **Two-phase registration** | Сохранение `originalValue` для корректного rewriting относительных путей в HTML. |
| **Separate React folder** | Оригинальная статика остаётся неизменной для offline использования. React версия в `{projectId}-react/`. |
| **Tailwind 4.0** | Использование CSS variables для динамической темизации без build-time компиляции. |
| **Behavioural-first detection** | Универсальная детекция CSR vs SSR без whitelist платформ. Platform patterns — optional hints. |
| **CDP resources save** | Сохранение response bodies напрямую из memory, избегая повторного скачивания. |
| **7-phase SmartWait** | Надёжное определение готовности SPA: DOMContentLoaded → Load → NetworkIdle → Delay → MutationObserver → Fonts → WebGL. |

---

## Scripts

```bash
# Development
npx tsx src/cli/index.ts scrape <url>  # CLI scrape
npx tsx src/cli/index.ts convert <project>  # CLI convert
npx tsx src/cli/index.ts list  # List projects

# Build
npm run build            # Build CLI to dist/

# Production
npm run start:dist       # Run built CLI

# Quality
npm test                 # Run tests with vitest
npm run typecheck        # TypeScript validation
npm run knip             # Find unused code
```

---

## Project Structure

```
src/
├── cli/                    # CLI entry point (scrape/convert/list)
│   └── index.ts            # Commander CLI с подкомандами
├── core/                   # Core types, interfaces, constants
│   ├── types/              # Type definitions (config, crawler, output, handler)
│   ├── interfaces/         # Interface contracts (ICrawler, IAssetManager, ILogger)
│   ├── constants/          # Asset extensions, user agents, selectors
│   ├── concurrency/        # DomainRateLimiter, limiters
│   └── utils/              # URL normalization, UnifiedPathService, PathNormalizationService
├── shared/                 # Shared interfaces & types (cross-layer contracts)
│   ├── interfaces/         # IHtmlToReactConverter, IPageHandler, ISectionSplitter
│   │                       #   IDesignTokenExtractor, IProjectScanner, ILogger, etc.
│   └── types/              # Analysis, asset, crawler, generation, project types
├── di/                     # Dependency Injection (factory-based container)
│   ├── container.ts        # createContainer() — основной контейнер
│   └── scopes.ts           # Scoped interfaces (ISP)
├── domain/                 # Domain layer (DDD)
│   ├── entities/           # Asset, Page, Project
│   ├── value-objects/      # AssetFingerprint, FilePath, Url
│   ├── services/           # AssetDeduplicationService, UrlNormalizationService
│   └── ports/              # IAssetRepository, IProjectRepository
├── crawler/                # Crawling logic
│   ├── HybridCrawler.ts    # Facade + Strategy pattern
│   ├── CrawlerOrchestrator.ts # Pipeline coordinator
│   ├── strategies/         # StaticCrawlerStrategy, SpaCrawlerStrategy
│   │   ├── ICrawlerStrategy.ts
│   │   ├── types.ts
│   │   └── shared/         # LinkExtractor, AssetExtractor, ContentDetector
│   ├── interceptors/       # Network interception
│   │   ├── CdpNetworkCapture.ts    # XHR/Fetch/WebSocket
│   │   ├── ResourceInterceptor.ts  # Images, fonts, CSS, JS, WebGL
│   │   ├── StreamingFilter.ts      # Streaming URL filtering
│   │   ├── TrackerBlocker.ts       # Analytics blocking
│   │   ├── ContentTypeDetector.ts  # MIME detection
│   │   └── JsonUrlExtractor.ts     # JSON API URL extraction
│   ├── handlers/           # Page processing handlers
│   │   ├── PageHandler.ts          # Coordinator (DI)
│   │   ├── SmartWait.ts            # 7-phase wait strategy
│   │   ├── HtmlCapture.ts          # HTML capture + cleanup
│   │   ├── DomCleanup.ts           # Hidden duplicates removal
│   │   ├── DomStability.ts         # MutationObserver stability
│   │   ├── AnimationWaiter.ts      # CSS animation waiting
│   │   ├── AnimationStateReset.ts  # Inline transforms reset
│   │   ├── ScrollAnimator.ts       # Scroll-based animations
│   │   ├── LazyResourceTrigger.ts  # Lazy loading trigger
│   │   ├── CookieHandler.ts        # Cookie consent (static)
│   │   ├── PaginationHandler.ts    # Infinite scroll, load more
│   │   ├── CdpResourceHandler.ts   # CDP resource processing
│   │   ├── AssetExtractor.ts       # Asset URL extraction
│   │   ├── AudioVideoExtractor.ts  # Media extraction
│   │   ├── LinkExtractor.ts        # Link extraction
│   │   ├── FontLoader.ts           # Font loading detection
│   │   ├── SPADetector.ts          # SPA detection
│   │   └── WixRouteExtractor.ts    # Wix-specific routing
│   ├── detection/          # Site type detection
│   │   ├── SiteTypeDetector.ts     # Main detector
│   │   ├── types.ts
│   │   ├── patterns/       # FrameworkPatterns, CmsPatterns, BuilderPatterns
│   │   ├── hints/          # PlatformHints (Wix, Tilda, etc.)
│   │   └── utils/          # HttpDetector, HtmlAnalyzer, BehaviouralAnalyzer, FailoverStrategy
│   ├── capture/            # State capture
│   │   ├── AnimationStateCapture.ts
│   │   └── CssVariableInjector.ts  # Computed CSS injection
│   ├── http/               # HttpClientFactory (ImpitHttpClient)
│   ├── helpers/            # PagePreparationHelper
│   ├── types/              # crawlee types
│   └── utils/              # WebGlDetector
├── assets/                 # Asset management
│   ├── AssetRegistry.ts    # Download coordination + inline dedup
│   ├── AssetUrlRegistry.ts # URL → localPath mapping + HTML rewriting
│   ├── AssetManager.ts     # Batch download facade
│   ├── AssetDeduplicator.ts # Content-hash based (basename:size)
│   ├── AssetDownloader.ts  # HTTP download with retry
│   ├── AssetPathResolver.ts # Local path resolution
│   ├── AssetSkipPatterns.ts # Skip patterns for unwanted assets
│   ├── AssetContentProcessor.ts # Content processing facade
│   ├── CapturedAssetSaver.ts # Save CDP-captured resources
│   ├── AssetHtmlRewriter.ts # HTML URL rewriting
│   ├── PathUtils.ts        # Path manipulation utilities
│   ├── CanonicalCdnStrategy.ts # CDN URL normalization
│   ├── ContentTypeResolver.ts # MIME type detection
│   ├── CssRewriter.ts      # CSS url() rewriting (PostCSS/LightningCSS)
│   ├── CssAnalyzer.ts      # CSS URL extraction
│   ├── CssPathResolver.ts  # CSS relative path resolution
│   ├── TildaCssExtractor.ts # Tilda-specific CSS extraction
│   ├── rewriters/          # ICssRewriter, LightningCssRewriter, PostCssRewriter
│   │                       #   CssRewriterFactory
│   └── processors/         # CssProcessor, CssInJsExtractor, NextImageProcessor
├── output/                 # Output generation
│   ├── OutputWriter.ts     # Facade for HTML + SW + manifest
│   ├── HtmlWriter.ts       # HTML file saving
│   ├── UrlRewriter.ts      # HTML link rewriting
│   ├── ManifestGenerator.ts # URL → localPath manifest
│   ├── FileSystem.ts       # File operations utilities
│   ├── css/                # CSS post-processing
│   │   ├── CssPostProcessor.ts
│   │   └── index.ts
│   └── sw/                 # Service Worker generation
│       ├── SwOrchestrator.ts       # SW lifecycle coordinator
│       ├── ServiceWorkerGenerator.ts # SW file generator (Facade)
│       ├── SwCodeBuilder.ts        # SW JavaScript code builder
│       ├── NavigationMapBuilder.ts # SPA routing map builder
│       └── index.ts
├── analysis/               # Design token extraction
│   ├── BrandingExtractor.ts
│   ├── CssTokenExtractor.ts
│   ├── HtmlComponentDetector.ts
│   ├── TailwindMapper.ts
│   ├── extractors/         # ColorExtractor, FontExtractor, LogoExtractor
│   ├── strategies/         # FlexboxMappingStrategy, PositionSizingStrategy
│   │                       #   TypographyMappingStrategy, SpacingMappingStrategy
│   ├── interfaces/         # IBrandingExtractor, ICssTokenExtractor, ITailwindMapper
│   ├── types.ts
│   └── index.ts
├── generation/             # React component generation
│   ├── transformers/       # HtmlToJsxConverter, SvgToJsxTransformer
│   │                       #   StyleToObjectConverter, EventHandlerExtractor
│   ├── parsers/            # DomSectionSplitter
│   ├── builders/           # ComponentCodeBuilder, ImportResolver
│   ├── bundlers/           # ProjectBundler
│   ├── security/           # HtmlSanitizer
│   ├── interfaces/         # IComponentBuilder, IProjectBundler, ISectionSplitter
│   ├── types.ts
│   └── index.ts
└── services/               # Supporting services
    ├── Logger.ts
    ├── SecurityService.ts
    ├── UrlNormalizer.ts
    ├── ConfigFactory.ts
    ├── ProjectManager.ts       # ScrapedProjectsManager (Facade)
    ├── HtmlToReactConverter.ts # HTML → React conversion
    ├── ComponentRegistry.ts    # Component metadata registry
    ├── DesignTokenExtractor.ts # Analysis → Generation bridge ✓
    ├── ProjectScanner.ts       # Project metadata scanner
    ├── ProjectFileOps.ts       # File operations for projects
    └── preview/            # Preview server infrastructure
        ├── PreviewServer.ts
        ├── VitePreviewServer.ts
        └── static/         # NativeStaticHandler, SirvStaticHandler

✓ = Integrated and functional
• = Static/Functional (no instance needed)
•• = Created inline in consumer (not in DI Container)```

---

## Contributing

Contributions are welcome! Please read our contributing guidelines before submitting PRs.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'feat: add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Development Setup

```bash
git clone https://github.com/horggorg88/srappy.git
cd srappy
npm install
```

### Code Style

- Strict TypeScript (no `any` without justification)
- Follow existing patterns in codebase
- Run `npm run typecheck` before committing
- Atomic commits with conventional commit messages
- Max 200 lines per file, max 50 lines per method

---

## License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

---

## Acknowledgments

- [Crawlee](https://crawlee.dev/) — Web scraping framework
- [Playwright](https://playwright.dev/) — Browser automation
- [PostCSS](https://postcss.org/) — CSS processing
- [LightningCSS](https://lightningcss.dev/) — CSS transformations

---

*Last updated: 2026-02-28*
