# Проектная карта Srappy

Этот документ содержит архитектурную визуализацию проекта Srappy, включая диаграммы классов, последовательности и карту зависимостей.

---

## 2.1 UML Class Diagram (Диаграмма классов)

Диаграмма описывает основные интерфейсы и их реализации, а также связи между слоями.

```mermaid
classDiagram
    class ICrawler {
        <<interface>>
        +crawl(baseUrl, config) Promise~CrawlResult~
    }

    class IAssetManager {
        <<interface>>
        +register(url) Promise~string~
        +download(url) Promise~AssetEntry~
        +resolveLocalPath(url) string
        +has(url) boolean
    }

    class IOutputWriter {
        <<interface>>
        +writeHtml(url, content) Promise~void~
        +writeAsset(path, content) Promise~void~
        +finalize() Promise~void~
    }

    class CrawlerOrchestrator {
        -config: CrawlerConfig
        -assetManager: IAssetManager
        -outputWriter: IOutputWriter
        -logger: ILogger
        -security: SecurityService
        +crawl(baseUrl, config) Promise~CrawlResult~
    }

    class CrawleeAdapter {
        -crawler: PlaywrightCrawler
        +crawl(baseUrl, config) Promise~CrawlResult~
    }

    class AssetManager {
        -registry: AssetRegistry
        -downloader: AssetDownloader
        -pathResolver: AssetPathResolver
    }

    class OutputWriter {
        -htmlWriter: HtmlWriter
        -urlRewriter: UrlRewriter
        -fileSystem: FileSystem
    }

    ICrawler <|.. CrawlerOrchestrator : implements
    ICrawler <|.. CrawleeAdapter : implements
    IAssetManager <|.. AssetManager : implements
    IOutputWriter <|.. OutputWriter : implements

    CrawlerOrchestrator o-- IAssetManager : uses
    CrawlerOrchestrator o-- IOutputWriter : uses
    CrawlerOrchestrator o-- ICrawler : delegates to adapter
```

---

## 2.2 Sequence Diagram (Диаграмма последовательности)

Типовой жизненный цикл запроса на скраппинг: от ввода команды до сохранения файлов.

```mermaid
sequenceDiagram
    participant CLI as CLI (commander)
    participant DI as DI Container
    participant Orch as CrawlerOrchestrator
    participant Adapter as CrawleeAdapter
    participant PH as PageHandler
    participant AM as AssetManager
    participant OW as OutputWriter

    CLI->>DI: createContainer(config)
    DI-->>CLI: container (with services)
    CLI->>Orch: crawl(url)
    Orch->>Orch: security.isUrlAllowed(url)
    Orch->>Adapter: crawl(url, config)
    
    Note over Adapter: Запуск PlaywrightCrawler
    
    Adapter->>PH: handle(page, context)
    PH->>PH: cookieHandler.accept()
    PH->>PH: extractLinks()
    PH->>AM: register(assetUrl)
    AM->>AM: registry.processAsset()
    PH-->>Adapter: PageResult (HTML, Links)
    
    Adapter->>OW: writeHtml(url, renderedHtml)
    OW->>OW: urlRewriter.rewrite()
    OW->>OW: fileSystem.writeFile()
    
    Adapter-->>Orch: CrawlResult
    Orch-->>CLI: Done
```

---

## 2.3 Dependency Map (Карта зависимостей)

Иерархия владения и зависимостей модулей, согласно DI-контейнеру.

```mermaid
graph TD
    CLI[CLI Index] --> DI[DI Container]
    DI --> Orch[CrawlerOrchestrator]
    
    subgraph Core Services
        Orch --> Logger
        Orch --> Security[SecurityService]
        Orch --> Config[ConfigFactory]
    end
    
    subgraph Crawler Layer
        Orch --> Adapter[CrawleeAdapter]
        Adapter --> PH[PageHandler]
        PH --> LE[LinkExtractor]
        PH --> CH[CookieHandler]
        PH --> TB[TrackerBlocker]
    end
    
    subgraph Asset Layer
        Orch --> AM[AssetManager]
        AM --> AR[AssetRegistry]
        AM --> AD[AssetDownloader]
        AM --> APR[AssetPathResolver]
        AM --> CP[CssProcessor]
    end
    
    subgraph Output Layer
        Orch --> OW[OutputWriter]
        OW --> HW[HtmlWriter]
        OW --> UR[UrlRewriter]
        OW --> FS[FileSystem]
    end
```

---

## 4.2 Описание ключевых сущностей (High-level)

Мэппинг основных архитектурных единиц проекта:

1.  **CrawlerOrchestrator** (Мозг): Главный координатор. Проверяет безопасность, запускает процесс и собирает финальную статистику.
2.  **CrawleeAdapter** (Двигатель): Реализует интерфейс краулера через `crawlee`. Управляет очередями, конкурентностью и жизненным циклом браузера.
3.  **AssetManager** (Хранилище): Фасад для работы с ассетами. Гарантирует, что каждый файл (картинка, скрипт) скачивается только один раз.
4.  **OutputWriter** (Экспорт): Отвечает за финальное состояние файлов на диске. Совмещает запись HTML с переписыванием ссылок для offline-работы.
5.  **PageHandler** (Рабочий): Выполняется внутри контекста страницы Playwright. Извлекает данные и управляет состоянием DOM (куки, скролл).
6.  **UrlNormalizer** (Навигатор): Критически важная утилита для приведения всех URL к единому формату и их мэппинга в файловую систему.
