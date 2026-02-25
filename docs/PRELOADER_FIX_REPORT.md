# Srappy Preloader Fix Report

## Выполненные изменения

### 1. CdpNetworkCapture Integration (КРИТИЧЕСКОЕ ИСПРАВЛЕНИЕ)

**Проблема**: CdpNetworkCapture был создан, но НЕ интегрирован в PageHandler и DI Container.

**Исправление**:
- Обновлён `PageHandler.ts` для принятия и использования `CdpNetworkCapture`
- Обновлён `container.ts` для создания и инъекции `cdpCapture`

```typescript
// PageHandler.ts - constructor
constructor(
  private readonly assetManager: IAssetManager,
  private readonly logger: ILogger,
  private readonly registry: AssetUrlRegistry,
  private readonly resourceInterceptor: IResourceInterceptor,
  private readonly cdpCapture?: CdpNetworkCapture,  // NEW!
) {}

// PageHandler.ts - handle()
if (this.cdpCapture) {
  await this.cdpCapture.attach(page);
}

// container.ts - DI
const cdpCapture = new CdpNetworkCapture(assetRegistry, logger);

const pageHandler = new PageHandler(
  assetManager,
  logger,
  assetUrlRegistry,
  resourceInterceptor,
  cdpCapture,  // NEW!
);
```

### 2. Ранее выполненные изменения

| Компонент | Статус | Описание |
|-----------|--------|----------|
| ResourceInterceptor | COMPLETED | Audio/Video content-type detection |
| CdpNetworkCapture | COMPLETED | CDP Fetch domain для полного network capture |
| JsAnalyzer | COMPLETED | Path concatenation, relative paths, settings detection |
| ServiceWorkerGenerator | COMPLETED | Интегрирован в OutputWriter |
| AssetUrlRegistry | COMPLETED | URL normalization с query params |
| JsRewriter | COMPLETED | Query params URL rewriting |
| OutputWriter | COMPLETED | SW generation + registration injection |

---

## Архитектура после исправлений

```
User Request
     │
     ▼
┌─────────────────────────────────────────────────────────┐
│                    CrawlerOrchestrator                   │
└─────────────────────────────────────────────────────────┘
     │
     ▼
┌─────────────────────────────────────────────────────────┐
│                     CrawleeAdapter                       │
└─────────────────────────────────────────────────────────┘
     │
     ▼
┌─────────────────────────────────────────────────────────┐
│                      PageHandler                         │
│  ┌─────────────────────┐  ┌─────────────────────────┐   │
│  │ ResourceInterceptor │  │   CdpNetworkCapture     │   │
│  │  (Route API)        │  │   (CDP Fetch Domain)    │   │
│  │  - Audio capture    │  │   - Full network cap    │   │
│  │  - Video capture    │  │   - Response bodies    │   │
│  │  - WebGL resources  │  │   - Binary capture     │   │
│  └──────────┬──────────┘  └───────────┬─────────────┘   │
│             │                         │                  │
│             └──────────┬──────────────┘                  │
│                        ▼                                 │
│             ┌─────────────────────┐                      │
│             │   AssetRegistry     │                      │
│             │  - JsAnalyzer       │                      │
│             │  - CssAnalyzer      │                      │
│             │  - AssetUrlRegistry │                      │
│             └──────────┬──────────┘                      │
└────────────────────────┼────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────┐
│                     OutputWriter                         │
│  ┌────────────────┐  ┌────────────────────────────┐     │
│  │   JsRewriter   │  │      CssRewriter           │     │
│  │  - URL replace │  │      - URL replace         │     │
│  │  - Query params│  │      - Font handling       │     │
│  └────────────────┘  └────────────────────────────┘     │
│  ┌────────────────┐  ┌────────────────────────────┐     │
│  │ManifestGenerator│ │  ServiceWorkerGenerator   │     │
│  └────────────────┘  └────────────────────────────┘     │
└─────────────────────────────────────────────────────────┘
                         │
                         ▼
              ┌──────────────────┐
              │   File System    │
              │  - HTML files    │
              │  - Assets/       │
              │  - _system/      │
              │  - sw.js         │
              └──────────────────┘
```

---

## Что теперь должно работать

### 1. Audio Files
- **До**: `/assets/audios/*.ogg` → 404
- **После**: Перехват через `ResourceInterceptor` (audio content-type) + `CdpNetworkCapture` (fetch)

### 2. Project Thumbnails
- **До**: `/assets/projects/*/*.webp` → 404
- **После**: Обнаружение через `JsAnalyzer` (path concatenation)

### 3. Dynamic URLs
- **До**: `settings.MODEL_PATH + "file.buf"` → не обнаружено
- **После**: `JsAnalyzer.extractFromConcatenation()` находит и регистрирует

### 4. Query Params
- **До**: `/image.jpg?v=1` ≠ `/image.jpg?v=2` → 404
- **После**: `AssetUrlRegistry.normalizeUrl()` мэтчит по pathname

### 5. Offline Playback
- **До**: Dynamic requests → 404
- **После**: `ServiceWorkerGenerator` + SW registration → rerouting

---

## Статус TODO

| ID | Task | Status |
|----|------|--------|
| p0-normalize | URL normalization в AssetUrlRegistry | COMPLETED |
| p0-intercept | fetch/XHR interception в ResourceInterceptor | COMPLETED |
| p0-cdp-integration | Интегрировать CdpNetworkCapture в PageHandler | COMPLETED |
| p1-jsanalyzer | Улучшить JsAnalyzer (relative paths, settings) | COMPLETED |
| p2-sw | Создать ServiceWorkerGenerator | COMPLETED |
| p0-depth | Исправить depth calculation в CrawleeAdapter | PENDING |
| p1-httrack | Реализовать HTTrack-style depth control | PENDING |
| p1-structure | Внедрить hybrid directory structure | PENDING |
| p2-ast | Создать AstJsAnalyzer через @babel/parser | PENDING |
| p2-temporal | Реализовать TemporalSnapshot для SPA | PENDING |
| p2-ws | Создать WebSocketInterceptor | PENDING |

---

## Для тестирования

```bash
# Пересобрать
npm run build

# Запустить crawl
npx tsx src/cli.ts https://lusion.dev --depth 2 --output ./scraped/lusion-test

# Тестировать
cd scraped/lusion-test
npx serve

# Проверить console в браузере на наличие 404
```

---

## Ожидаемые результаты

1. **Audio**: Должны скачиваться все `.ogg` файлы
2. **Project thumbnails**: Должны находиться через JS analysis
3. **Models**: `.buf` файлы через path concatenation detection
4. **Textures**: `.ktx2`, `.dds` через network interception
5. **Service Worker**: Должен генерироваться `sw.js` с URL mappings

---

## Remaining Issues

Если после этих исправлений всё ещё есть 404:

1. **Проверить**: JSON responses с embedded URLs
2. **Проверить**: Lazy-loaded images (scroll trigger)
3. **Проверить**: WebSocket messages
4. **Проверить**: API calls после initial page load

---

## SOLID Compliance Check

| Principle | Status | Notes |
|-----------|--------|-------|
| SRP | PASS | Каждый класс - одна ответственность |
| OCP | PASS | Новые interceptors через interface |
| LSP | PASS | CdpNetworkCapture заменяем |
| ISP | PASS | Разделённые interfaces |
| DIP | PASS | DI через container |

## DRY Compliance Check

| Concern | Status | Location |
|---------|--------|----------|
| URL normalization | PASS | AssetUrlRegistry.normalizeUrl() |
| Content-type detection | PASS | Constants in interceptors |
| Path resolution | PASS | AssetPathResolver |
| URL rewriting | PASS | JsRewriter, CssRewriter |
