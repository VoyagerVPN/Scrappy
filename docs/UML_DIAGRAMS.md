# UML Схема работы парсера Srappy

## 1. Общая архитектура системы (Component Diagram)

```mermaid
graph TB
    subgraph CLI["CLI Layer"]
        Main[main.ts]
        CLI[cli.ts]
    end
    
    subgraph Crawler["Crawler Layer"]
        Orchestrator[CrawlerOrchestrator]
        CrawleeAdapter[CrawleeAdapter]
        PageHandler[PageHandler]
    end
    
    subgraph Interceptors["Interceptors Layer"]
        ResourceInt[ResourceInterceptor]
        CdpCapture[CdpNetworkCapture]
        WsInterceptor[WebSocketInterceptor]
    end
    
    subgraph Assets["Assets Layer"]
        AssetRegistry[AssetRegistry]
        UrlRegistry[AssetUrlRegistry]
        PathResolver[AssetPathResolver]
        JsAnalyzer[JsAnalyzer]
        CssAnalyzer[CssAnalyzer]
        JsRewriter[JsRewriter]
        CssRewriter[CssRewriter]
    end
    
    subgraph Output["Output Layer"]
        OutputWriter[OutputWriter]
        HtmlWriter[HtmlWriter]
        ManifestGen[ManifestGenerator]
        SWGen[ServiceWorkerGenerator]
    end
    
    subgraph Core["Core Layer"]
        DIContainer[DIContainer]
        ConfigService[ConfigService]
        Logger[ConsoleLogger]
        Security[SecurityService]
    end
    
    CLI --> Orchestrator
    Orchestrator --> CrawleeAdapter
    Orchestrator --> AssetRegistry
    Orchestrator --> OutputWriter
    
    CrawleeAdapter --> PageHandler
    PageHandler --> ResourceInt
    PageHandler --> CdpCapture
    
    ResourceInt --> AssetRegistry
    CdpCapture --> AssetRegistry
    
    AssetRegistry --> JsAnalyzer
    AssetRegistry --> CssAnalyzer
    AssetRegistry --> UrlRegistry
    AssetRegistry --> PathResolver
    
    OutputWriter --> JsRewriter
    OutputWriter --> CssRewriter
    OutputWriter --> ManifestGen
    OutputWriter --> SWGen
    
    DIContainer --> Orchestrator
    DIContainer --> AssetRegistry
    DIContainer --> OutputWriter
```

---

## 2. Sequence Diagram: Полный цикл скраппинга

```mermaid
sequenceDiagram
    participant User
    participant CLI
    participant Orchestrator
    participant Crawlee
    participant PageHandler
    participant ResourceInt
    participant CdpCapture
    participant AssetRegistry
    participant JsAnalyzer
    participant UrlRegistry
    participant OutputWriter
    participant JsRewriter
    participant FileSystem
    
    User->>CLI: npx tsx src/cli.ts https://site.com
    CLI->>Orchestrator: crawl(baseUrl, config)
    
    rect rgb(240, 248, 255)
        Note over Orchestrator,PageHandler: Phase 1: Navigation & Capture
        Orchestrator->>Crawlee: crawl(baseUrl)
        Crawlee->>PageHandler: handlePage(context)
        
        par Network Interception
            PageHandler->>ResourceInt: attach(page)
            ResourceInt->>ResourceInt: page.route('**/*.{ext}')
            PageHandler->>CdpCapture: attach(page)
            CdpCapture->>CdpCapture: Network.enable + Fetch.enable
        end
        
        PageHandler->>PageHandler: page.goto(url, waitUntil)
        
        loop For each network request
            alt Route Match
                ResourceInt->>ResourceInt: route handler
                ResourceInt->>AssetRegistry: register(url)
            end
            alt CDP Capture
                CdpCapture->>CdpCapture: Fetch.requestPaused
                CdpCapture->>AssetRegistry: register(url)
            end
        end
        
        PageHandler->>PageHandler: extractLinks()
        PageHandler-->>Crawlee: {html, links}
    end
    
    rect rgb(255, 248, 240)
        Note over Orchestrator,AssetRegistry: Phase 2: Asset Processing
        Crawlee-->>Orchestrator: CrawlResult
        
        loop For each captured URL
            Orchestrator->>AssetRegistry: register(url)
            AssetRegistry->>JsAnalyzer: analyze(jsContent)
            JsAnalyzer-->>AssetRegistry: {assetUrls, pathVariables}
            
            loop For each discovered URL
                AssetRegistry->>AssetRegistry: register(discoveredUrl)
            end
        end
        
        AssetRegistry->>UrlRegistry: register(entry)
        AssetRegistry->>FileSystem: writeAsset(localPath, content)
    end
    
    rect rgb(240, 255, 240)
        Note over Orchestrator,FileSystem: Phase 3: Output & Rewriting
        Orchestrator->>OutputWriter: writeHtml(url, html)
        OutputWriter->>OutputWriter: rewriteHtmlLinks()
        OutputWriter->>FileSystem: writeHtmlFile()
        
        Orchestrator->>OutputWriter: finalize()
        
        par Post-processing
            OutputWriter->>JsRewriter: rewriteFile(jsPath)
            JsRewriter->>UrlRegistry: getLocalPath(url)
            JsRewriter->>FileSystem: writeFile(rewritten)
            
            OutputWriter->>CssRewriter: rewriteFile(cssPath)
        end
        
        OutputWriter->>OutputWriter: generateManifest()
        OutputWriter->>OutputWriter: generateServiceWorker()
    end
    
    Orchestrator-->>CLI: CrawlResult
    CLI-->>User: Success/Errors
```

---

## 3. Class Diagram: Core Components

```mermaid
classDiagram
    class CrawlerOrchestrator {
        -CrawlerConfig config
        -ICrawler crawler
        -IAssetManager assetManager
        -IOutputWriter outputWriter
        -ILogger logger
        +crawl(baseUrl, config) CrawlResult
        -processPage(page, baseUrl)
    }
    
    class CrawleeAdapter {
        -PlaywrightCrawler crawler
        -PageHandler pageHandler
        -Set~string~ visitedUrls
        +crawl(baseUrl, config) CrawlResult
        -createCrawler(config)
    }
    
    class PageHandler {
        -ResourceInterceptor resourceInterceptor
        -CdpNetworkCapture cdpCapture
        -AssetRegistry assetRegistry
        +handlePage(context) PageResult
        -setupInterceptors(page)
        -extractLinks(page) string[]
    }
    
    class ResourceInterceptor {
        -AssetRegistry assetRegistry
        -Set~string~ pendingUrls
        -int capturedCount
        +attach(page)
        -attachRouteHandler(page)
        -attachFetchInterceptor(page)
        -attachResponseListener(page)
        -isAudioContentType(contentType) bool
        -isWebGlContentType(contentType) bool
    }
    
    class CdpNetworkCapture {
        -CDPSession client
        -AssetRegistry assetRegistry
        -Map~string,CapturedResource~ resources
        +attach(page)
        -handleRequestPaused(event)
        -shouldCapture(url, contentType) bool
    }
    
    class AssetRegistry {
        -AssetUrlRegistry urlRegistry
        -AssetPathResolver pathResolver
        -JsAnalyzer jsAnalyzer
        -CssAnalyzer cssAnalyzer
        -JsRewriter jsRewriter
        -Map~string,Buffer~ assetCache
        +register(url) Promise~string~
        +has(url) bool
        -processJsContent(url, content)
        -processCssContent(url, content)
    }
    
    class AssetUrlRegistry {
        -Map~string,Entry~ byAbsoluteUrl
        -Map~string,Entry~ byOriginalValue
        -Map~string,Entry~ byLocalPath
        -Map~string,Entry[]~ byNormalizedUrl
        +register(entry)
        +getLocalPath(url) string
        +has(url) bool
        +rewriteHtml(html, pageUrl) string
        -normalizeUrl(url) string
    }
    
    class JsAnalyzer {
        -ILogger logger
        +analyze(jsContent, baseUrl) JsAnalysisResult
        -extractPathVariables(jsContent) Map
        -extractFromFileNameFields(jsContent, baseUrl) string[]
        -extractFromConcatenation(jsContent, baseUrl) string[]
        -extractRelativePaths(jsContent, baseUrl) string[]
        -resolveUrl(url, baseUrl) string
    }
    
    class JsRewriter {
        -AssetUrlRegistry registry
        -string outputDir
        +rewriteFile(jsPath, baseUrl)
        +rewriteInline(jsContent, baseUrl) string
        -rewriteUrls(jsContent, baseUrl) string
        -rewriteQueryParamsUrls(jsContent, baseUrl) string
    }
    
    class OutputWriter {
        -OutputConfig config
        -AssetUrlRegistry registry
        -JsRewriter jsRewriter
        -CssRewriter cssRewriter
        -ServiceWorkerGenerator swGenerator
        +writeHtml(url, content, originDomain)
        +writeAsset(localPath, content)
        +finalize()
        -generateManifest()
        -generateServiceWorker()
        -injectSwRegistration(html) string
    }
    
    CrawlerOrchestrator --> CrawleeAdapter
    CrawlerOrchestrator --> AssetRegistry
    CrawlerOrchestrator --> OutputWriter
    
    CrawleeAdapter --> PageHandler
    PageHandler --> ResourceInterceptor
    PageHandler --> CdpNetworkCapture
    
    ResourceInterceptor --> AssetRegistry
    CdpNetworkCapture --> AssetRegistry
    
    AssetRegistry --> AssetUrlRegistry
    AssetRegistry --> JsAnalyzer
    AssetRegistry --> JsRewriter
    
    OutputWriter --> JsRewriter
    OutputWriter --> AssetUrlRegistry
```

---

## 4. Data Flow Diagram

```mermaid
flowchart LR
    subgraph Input
        URL[Target URL]
        Config[Crawler Config]
    end
    
    subgraph Network["Network Layer"]
        Browser[Playwright Browser]
        Route[Route Interception]
        CDP[CDP Capture]
        Response[Response Listener]
    end
    
    subgraph Processing["Processing Layer"]
        HTML[HTML Content]
        JS[JS Content]
        CSS[CSS Content]
        Assets[Binary Assets]
        
        JSAnalyzer[JsAnalyzer]
        CSSAnalyzer[CssAnalyzer]
    end
    
    subgraph Registry["Registry Layer"]
        UrlMap[URL → LocalPath Map]
        ContentCache[Content Cache]
        PathResolver[Path Resolver]
    end
    
    subgraph Output["Output Layer"]
        Rewrite[URL Rewriting]
        FS[File System]
        Manifest[manifest.json]
        SW[sw.js]
    end
    
    URL --> Browser
    Config --> Browser
    
    Browser --> Route
    Browser --> CDP
    Browser --> Response
    
    Route --> HTML
    Route --> JS
    Route --> CSS
    Route --> Assets
    
    CDP --> Assets
    Response --> Assets
    
    JS --> JSAnalyzer
    CSS --> CSSAnalyzer
    
    JSAnalyzer --> UrlMap
    CSSAnalyzer --> UrlMap
    Assets --> ContentCache
    
    UrlMap --> PathResolver
    PathResolver --> FS
    
    HTML --> Rewrite
    JS --> Rewrite
    CSS --> Rewrite
    
    Rewrite --> FS
    UrlMap --> Manifest
    Manifest --> SW
    SW --> FS
```

---

## 5. State Diagram: Asset Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Discovered: URL found in HTML/JS/CSS
    
    Discovered --> Queued: Added to pendingUrls
    Queued --> Downloading: fetch() started
    
    Downloading --> Analyzed: Content received
    Analyzed --> Registered: URL → localPath mapping created
    
    Registered --> Cached: Content stored in cache
    
    Cached --> Rewriting: Post-processing started
    
    Rewriting --> Written: File saved to disk
    Written --> [*]
    
    Downloading --> Failed: Network error
    Failed --> Retrying: Retry count < max
    Retrying --> Downloading
    
    Failed --> Skipped: Retry count exceeded
    Skipped --> [*]
    
    state Analyzed {
        [*] --> ContentTypeCheck
        ContentTypeCheck --> JSAnalysis: JavaScript
        ContentTypeCheck --> CSSAnalysis: CSS
        ContentTypeCheck --> BinaryStore: Binary
        JSAnalysis --> URLExtraction
        CSSAnalysis --> URLExtraction
        URLExtraction --> [*]
        BinaryStore --> [*]
    }
```

---

## 6. Проблемные зоны (Gap Analysis)

```mermaid
graph TB
    subgraph Problems["Identified Problems"]
        P1[Audio 404s]
        P2[Project Thumbnails 404s]
        P3[Query Params Mismatch]
        P4[Dynamic Path Construction]
        P5[Preloader Not Loading]
    end
    
    subgraph RootCauses["Root Causes"]
        R1[new Audio not intercepted]
        R2[Dynamic data URLs]
        R3[No URL normalization]
        R4[settings.* + path not resolved]
        R5[Missing critical assets]
    end
    
    subgraph Solutions["Implemented Solutions"]
        S1[Audio content-type detection]
        S2[CDP Fetch domain]
        S3[URL normalization in Registry]
        S4[Path concatenation in JsAnalyzer]
        S5[Service Worker generation]
    end
    
    P1 --> R1
    P2 --> R2
    P3 --> R3
    P4 --> R4
    P5 --> R5
    
    R1 --> S1
    R2 --> S2
    R3 --> S3
    R4 --> S4
    R5 --> S5
```

---

## 7. Critical Path Analysis

```mermaid
flowchart TD
    Start([Start Crawling]) --> Init[Initialize DI Container]
    Init --> Attach[Attach Interceptors]
    Attach --> Navigate[Navigate to Page]
    
    Navigate --> Wait{waitUntil?}
    Wait -->|networkidle| Capture[Capture Network]
    Wait -->|load| Capture
    
    Capture --> Intercept{Route Match?}
    Intercept -->|Yes| Register[Register Asset]
    Intercept -->|No| CDP{CDP Capture?}
    
    CDP -->|Yes| Register
    CDP -->|No| Miss[Missed Request]
    
    Register --> Analyze[Analyze Content]
    Analyze --> More{More URLs?}
    
    More -->|Yes| Register
    More -->|No| Flush[Flush Downloads]
    
    Flush --> Process[Process Assets]
    Process --> Rewrite[Rewrite URLs]
    Rewrite --> Output[Write Files]
    
    Output --> Generate[Generate SW + Manifest]
    Generate --> Complete([Complete])
    
    Miss --> Log[Log Warning]
    Log --> Complete
```

---

## 8. Пропущенные компоненты (Missing Pieces)

| Component | Status | Priority | Description |
|-----------|--------|----------|-------------|
| CdpNetworkCapture | IMPLEMENTED | HIGH | CDP Fetch domain integration |
| Audio Capture | IMPLEMENTED | HIGH | Audio content-type detection |
| JsAnalyzer v2 | IMPLEMENTED | MEDIUM | Path concatenation detection |
| Service Worker | IMPLEMENTED | MEDIUM | Offline playback support |
| Query Params | IMPLEMENTED | LOW | URL normalization |
| **WebSocketInterceptor** | MISSING | MEDIUM | WebSocket message capture |
| **TemporalSnapshot** | MISSING | LOW | SPA state synchronization |
| **AstJsAnalyzer** | EXISTS | LOW | AST-based JS analysis |
| **ProjectDataExtractor** | MISSING | HIGH | Extract project thumbnails |

---

## 9. Рекомендации по улучшению

### Immediate Actions (P0)

1. **Интегрировать CdpNetworkCapture** в PageHandler
2. **Добавить project thumbnails** через JSON data extraction
3. **Протестировать audio capture** на lusion.dev

### Short-term (P1)

4. **Создать ProjectDataExtractor** для dynamic project URLs
5. **Улучшить waitUntil strategy** для SPA hydration
6. **Добавить scroll trigger** для lazy-loaded content

### Long-term (P2)

7. **TemporalSnapshot** для SPA state coherence
8. **WebSocketInterceptor** для real-time data
9. **Video/Media capture** optimization

---

## 10. Checklist для полной реализации

```markdown
[ ] CdpNetworkCapture интегрирован в PageHandler
[ ] Audio файлы скачиваются корректно
[ ] Project thumbnails находятся через JSON extraction
[ ] Query params URLs резолвятся
[ ] Service Worker генерируется и работает
[ ] Preloader загружается без ошибок
[ ] Все 404 исправлены
[ ] Offline playback работает
```
