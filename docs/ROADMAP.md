# ROADMAP.md — План реализации Srappy

Этот документ направляет разработку поэтапно, обеспечивая планомерное продвижение к MVP.

---

## Стратегия

| Принцип | Описание |
|---------|----------|
| **Bottom-Up** | Сначала слои снизу (core → services → assets/output → crawler → cli) |
| **Interface-First** | Интерфейсы до реализаций |
| **Test-as-you-go** | Тесты пишутся вместе с кодом |
| **One-file-per-task** | Одна задача = один файл = один коммит |

---

## Phase 0: Infrastructure Setup

**Цель:** Создать базовую структуру проекта

### Задачи

- [x] Создать структуру папок согласно RAILS.MD (раздел 6)
- [x] Настроить `tsconfig.json` (strict mode)
- [x] Создать файлы с правильными импортами (path aliases)
- [x] Проверить сборку `npm run build`

### Структура папок

```
src/
├── cli/
│   └── index.ts                    ✅ Реализован (commander, парсинг аргументов)
├── core/
│   ├── interfaces/
│   │   ├── index.ts                ✅ Реэкспорт
│   │   ├── ICrawler.ts             ✅ Контракт crawl()
│   │   ├── IAssetManager.ts        ✅ Контракт register/download/resolveLocalPath/has
│   │   ├── IOutputWriter.ts        ✅ Контракт writeHtml/writeAsset/finalize
│   │   ├── IPageHandler.ts         ✅ Контракт handle()
│   │   └── ILogger.ts              ✅ Контракт info/warn/error/progress
│   ├── types/
│   │   ├── index.ts                ✅ Реэкспорт
│   │   ├── config.types.ts         ✅ AppConfig, CrawlerConfig, SecurityConfig, OutputConfig, CliOptions
│   │   ├── crawler.types.ts        ✅ CrawlResult, PageContext, PageResult, CrawlError, PaginationType
│   │   ├── asset.types.ts          ✅ AssetEntry, AssetCategory, AssetDownloadResult
│   │   └── output.types.ts         ✅ PathMapping, RewriteRule, HtmlRewriteContext
│   └── constants/
│       ├── index.ts                ✅ Реэкспорт
│       ├── selectors.ts            ✅ COOKIE_CONSENT_SELECTORS, PAGINATION_SELECTORS, ASSET_SELECTORS
│       ├── blocklist.ts            ✅ TRACKER_PATTERNS, BLOCKED_DOMAINS
│       ├── cdn-whitelist.ts        ✅ CDN_WHITELIST, isCdnWhitelisted()
│       ├── asset-extensions.ts     ✅ ASSET_CATEGORIES, BINARY_EXTENSIONS, getAssetCategory(), isBinaryExtension()
│       └── user-agents.ts          ✅ USER_AGENTS, getRandomUserAgent()
├── crawler/
│   ├── CrawlerOrchestrator.ts      🔄 Частично (security check, throw в crawl)
│   ├── CrawleeAdapter.ts           🔄 Частично (создание PlaywrightCrawler, throw)
│   ├── handlers/
│   │   ├── PageHandler.ts          ⏳ Stub (throw Not implemented)
│   │   ├── LinkExtractor.ts        ⏳ Stub (return [])
│   │   ├── PaginationHandler.ts    ⏳ Stub (return NONE, console.log)
│   │   └── CookieHandler.ts        ✅ Реализован (handleCookieConsent)
│   └── interceptors/
│       └── TrackerBlocker.ts       ✅ Реализован (applyTrackerBlocker, matchGlob)
├── assets/
│   ├── AssetManager.ts             ⏳ Stub (throw Not implemented)
│   ├── AssetRegistry.ts            🔄 Частично (register/get/has/getAll, processAsset throw)
│   ├── AssetDownloader.ts          ⏳ Stub (throw Not implemented)
│   ├── AssetPathResolver.ts        ✅ Реализован (resolveAssetPath, getExtension)
│   └── processors/
│       ├── CssProcessor.ts         ✅ Реализован (extractUrlsFromCss)
│       └── NextImageProcessor.ts   ✅ Реализован (extractOriginalUrl)
├── output/
│   ├── OutputWriter.ts             ⏳ Stub (throw Not implemented)
│   ├── HtmlWriter.ts               ✅ Реализован (writeHtmlFile)
│   ├── UrlRewriter.ts              ✅ Реализован (rewriteHtmlLinks, escapeRegex)
│   └── FileSystem.ts               ✅ Реализован (ensureDir, writeFile, readFile, exists, deleteFile)
├── services/
│   ├── Logger.ts                   ✅ Реализован (info/warn/error/progress с цветами)
│   ├── UrlNormalizer.ts            ✅ Реализован (normalizeUrl, extractDomain, isSameDomain, urlToFilePath, hashQueryString)
│   ├── ConfigFactory.ts            ✅ Реализован (createConfig, validateUrl, validateCliOptions)
│   └── SecurityService.ts          ✅ Реализован (isUrlAllowed, isPrivateIP)
└── di/
    └── container.ts                ✅ Реализован (createContainer, Container interface)
```

### Критерий готовности

- [x] `npm run build` выполняется без ошибок
- [x] Все папки созданы (40 файлов)
- [x] Все файлы содержат корректные импорты

---

## Phase 1: Core Layer — Types

**Цель:** Определить все типы данных

**Статус:** ✅ Завершено

### Задачи

#### 1.1 config.types.ts — ✅ Завершено

- [x] `AppConfig` — корневой конфиг ([`src/core/types/config.types.ts:10-14`](src/core/types/config.types.ts))
- [x] `CrawlerConfig` — конфиг краулера ([`src/core/types/config.types.ts:19-34`](src/core/types/config.types.ts))
- [x] `SecurityConfig` — настройки безопасности ([`src/core/types/config.types.ts:39-46`](src/core/types/config.types.ts))
- [x] `OutputConfig` — настройки вывода ([`src/core/types/config.types.ts:51-58`](src/core/types/config.types.ts))
- [x] `CliOptions` — опции командной строки ([`src/core/types/config.types.ts:63-68`](src/core/types/config.types.ts))

#### 1.2 crawler.types.ts — ✅ Завершено

- [x] `CrawlResult` — результат краулинга ([`src/core/types/crawler.types.ts:8-17`](src/core/types/crawler.types.ts))
- [x] `PageContext` — контекст страницы ([`src/core/types/crawler.types.ts:22-29`](src/core/types/crawler.types.ts))
- [x] `PageResult` — результат обработки страницы ([`src/core/types/crawler.types.ts:34-43`](src/core/types/crawler.types.ts))
- [x] `CrawlError` — структура ошибки ([`src/core/types/crawler.types.ts:48-57`](src/core/types/crawler.types.ts))
- [x] `PaginationType` — enum типов пагинации ([`src/core/types/crawler.types.ts:62-67`](src/core/types/crawler.types.ts))

#### 1.3 asset.types.ts — ✅ Завершено

- [x] `AssetCategory` — type категорий ([`src/core/types/asset.types.ts:8-14`](src/core/types/asset.types.ts))
- [x] `AssetEntry` — запись об ассете ([`src/core/types/asset.types.ts:19-30`](src/core/types/asset.types.ts))
- [x] `AssetDownloadResult` — результат скачивания ([`src/core/types/asset.types.ts:35-42`](src/core/types/asset.types.ts))

#### 1.4 output.types.ts — ✅ Завершено

- [x] `PathMapping` — маппинг URL → filePath ([`src/core/types/output.types.ts:8-17`](src/core/types/output.types.ts))
- [x] `RewriteRule` — правило переписывания ссылок ([`src/core/types/output.types.ts:22-29`](src/core/types/output.types.ts))
- [x] `HtmlRewriteContext` — контекст для переписывания ([`src/core/types/output.types.ts:34-41`](src/core/types/output.types.ts))

### Критерий готовности

- [x] Все типы экспортируются из `core/types/index.ts`
- [x] Нет `any` или `unknown`
- [x] TypeScript компилируется без ошибок

---

## Phase 2: Core Layer — Interfaces

**Цель:** Определить контракты между слоями

**Статус:** ✅ Завершено

### Задачи

#### 2.1 ILogger.ts — ✅ Завершено

- [x] `info(message, meta?)` ([`src/core/interfaces/ILogger.ts:13`](src/core/interfaces/ILogger.ts))
- [x] `warn(message, meta?)` ([`src/core/interfaces/ILogger.ts:18`](src/core/interfaces/ILogger.ts))
- [x] `error(message, error?)` ([`src/core/interfaces/ILogger.ts:23`](src/core/interfaces/ILogger.ts))
- [x] `progress(current, total, message)` ([`src/core/interfaces/ILogger.ts:28`](src/core/interfaces/ILogger.ts))

#### 2.2 IAssetManager.ts — ✅ Завершено

- [x] `register(url)` → Promise<string> ([`src/core/interfaces/IAssetManager.ts:14`](src/core/interfaces/IAssetManager.ts))
- [x] `download(url)` → Promise<AssetEntry> ([`src/core/interfaces/IAssetManager.ts:19`](src/core/interfaces/IAssetManager.ts))
- [x] `resolveLocalPath(url)` → string ([`src/core/interfaces/IAssetManager.ts:24`](src/core/interfaces/IAssetManager.ts))
- [x] `has(url)` → boolean ([`src/core/interfaces/IAssetManager.ts:29`](src/core/interfaces/IAssetManager.ts))

#### 2.3 IOutputWriter.ts — ✅ Завершено

- [x] `writeHtml(url, content)` ([`src/core/interfaces/IOutputWriter.ts:13`](src/core/interfaces/IOutputWriter.ts))
- [x] `writeAsset(path, content)` ([`src/core/interfaces/IOutputWriter.ts:18`](src/core/interfaces/IOutputWriter.ts))
- [x] `finalize()` ([`src/core/interfaces/IOutputWriter.ts:22`](src/core/interfaces/IOutputWriter.ts))

#### 2.4 IPageHandler.ts — ✅ Завершено

- [x] `handle(page, context)` → Promise<PageResult> ([`src/core/interfaces/IPageHandler.ts:14`](src/core/interfaces/IPageHandler.ts))

#### 2.5 ICrawler.ts — ✅ Завершено

- [x] `crawl(baseUrl, config)` → Promise<CrawlResult> ([`src/core/interfaces/ICrawler.ts:14`](src/core/interfaces/ICrawler.ts))

### Критерий готовности

- [x] Все интерфейсы экспортируются из `core/interfaces/index.ts`
- [x] Интерфейсы используют типы из Phase 1
- [x] TypeScript компилируется без ошибок

---

## Phase 3: Core Layer — Constants

**Цель:** Вынести все hardcoded значения в константы

**Статус:** ✅ Завершено

### Задачи

#### 3.1 selectors.ts — ✅ Завершено

- [x] `COOKIE_CONSENT_SELECTORS` — 16 селекторов ([`src/core/constants/selectors.ts:4-24`](src/core/constants/selectors.ts))
- [x] `PAGINATION_SELECTORS.loadMore` — 7 селекторов ([`src/core/constants/selectors.ts:31-39`](src/core/constants/selectors.ts))
- [x] `PAGINATION_SELECTORS.classic` — 5 селекторов ([`src/core/constants/selectors.ts:42-48`](src/core/constants/selectors.ts))
- [x] `ASSET_SELECTORS` — 8 категорий ([`src/core/constants/selectors.ts:54-71`](src/core/constants/selectors.ts))

#### 3.2 blocklist.ts — ✅ Завершено

- [x] `TRACKER_PATTERNS` — 24 паттерна ([`src/core/constants/blocklist.ts:8-44`](src/core/constants/blocklist.ts))
- [x] `BLOCKED_DOMAINS` — 7 доменов ([`src/core/constants/blocklist.ts:49-57`](src/core/constants/blocklist.ts))

#### 3.3 cdn-whitelist.ts — ✅ Завершено

- [x] `CDN_WHITELIST` — 7 доменов ([`src/core/constants/cdn-whitelist.ts:7-15`](src/core/constants/cdn-whitelist.ts))
- [x] `isCdnWhitelisted()` — функция проверки ([`src/core/constants/cdn-whitelist.ts:20-22`](src/core/constants/cdn-whitelist.ts))

#### 3.4 asset-extensions.ts — ✅ Завершено

- [x] `ASSET_CATEGORIES` — 6 категорий ([`src/core/constants/asset-extensions.ts:10-17`](src/core/constants/asset-extensions.ts))
- [x] `BINARY_EXTENSIONS` — 18 расширений ([`src/core/constants/asset-extensions.ts:22-41`](src/core/constants/asset-extensions.ts))
- [x] `getAssetCategory()` — функция определения ([`src/core/constants/asset-extensions.ts:46-56`](src/core/constants/asset-extensions.ts))
- [x] `isBinaryExtension()` — функция проверки ([`src/core/constants/asset-extensions.ts:61-63`](src/core/constants/asset-extensions.ts))

#### 3.5 user-agents.ts — ✅ Завершено

- [x] `USER_AGENTS` — 5 User-Agent строк ([`src/core/constants/user-agents.ts:5-16`](src/core/constants/user-agents.ts))
- [x] `getRandomUserAgent()` — функция выбора ([`src/core/constants/user-agents.ts:21-24`](src/core/constants/user-agents.ts))

### Критерий готовности

- [x] Все константы экспортируются из `core/constants/index.ts`
- [x] Используется `as const` для иммутабельности
- [x] Значения взяты из RAILS.MD (разделы 5.6, 5.7, 5.8)

---

## Phase 4: Services Layer

**Цель:** Реализовать общие утилиты

**Статус:** ✅ Завершено (без unit тестов)

### Задачи

#### 4.1 Logger.ts — ✅ Завершено

- [x] Реализовать все методы интерфейса ([`src/services/Logger.ts:12-31`](src/services/Logger.ts))
- [x] Цветной вывод в консоль (info=blue, warn=yellow, error=red)
- [x] Формат: `[LEVEL] message` с optional meta
- [ ] Unit тесты

#### 4.2 UrlNormalizer.ts — ✅ Завершено

- [x] `normalizeUrl(url)` ([`src/services/UrlNormalizer.ts:10-19`](src/services/UrlNormalizer.ts))
- [x] `extractDomain(url)` ([`src/services/UrlNormalizer.ts:24-36`](src/services/UrlNormalizer.ts))
- [x] `isSameDomain(url1, url2)` ([`src/services/UrlNormalizer.ts:41-49`](src/services/UrlNormalizer.ts))
- [x] `urlToFilePath(urlPath, searchParams?)` ([`src/services/UrlNormalizer.ts:54-82`](src/services/UrlNormalizer.ts))
- [x] `hashQueryString(queryString)` ([`src/services/UrlNormalizer.ts:87-95`](src/services/UrlNormalizer.ts))
- [ ] Unit тесты

#### 4.3 SecurityService.ts — ✅ Завершено

- [x] `isUrlAllowed(url)` ([`src/services/SecurityService.ts:37-55`](src/services/SecurityService.ts))
- [x] `isPrivateIP(hostname)` ([`src/services/SecurityService.ts:60-68`](src/services/SecurityService.ts))
- [x] PRIVATE_IP_RANGES константа ([`src/services/SecurityService.ts:12-22`](src/services/SecurityService.ts))
- [ ] Unit тесты

#### 4.4 ConfigFactory.ts — ✅ Завершено

- [x] `createConfig(baseUrl, cliOptions)` ([`src/services/ConfigFactory.ts:13-23`](src/services/ConfigFactory.ts))
- [x] `createDefaultSecurityConfig()` ([`src/services/ConfigFactory.ts:28-34`](src/services/ConfigFactory.ts))
- [x] `createOutputConfig()` ([`src/services/ConfigFactory.ts:39-45`](src/services/ConfigFactory.ts))
- [x] `createCrawlerConfig()` ([`src/services/ConfigFactory.ts:50-63`](src/services/ConfigFactory.ts))
- [x] `validateUrl()` ([`src/services/ConfigFactory.ts:68-77`](src/services/ConfigFactory.ts))
- [x] `validateCliOptions()` ([`src/services/ConfigFactory.ts:82-86`](src/services/ConfigFactory.ts))
- [ ] Unit тесты

### Критерий готовности

- [x] Все сервисы реализованы
- [ ] Все методы покрыты unit тестами ⚠️
- [x] Нет внешних зависимостей кроме стандартных библиотек

---

## Phase 5: Assets Layer

**Цель:** Реализовать управление ассетами

**Статус:** 🔄 В процессе (4/6 компонентов готовы)

### Задачи

#### 5.1 AssetRegistry.ts — 🔄 Частично

- [x] `register(url)` — Promise-pattern для дедупликации ([`src/assets/AssetRegistry.ts:22-34`](src/assets/AssetRegistry.ts))
- [x] `get(url)` — получение localPath ([`src/assets/AssetRegistry.ts:39-42`](src/assets/AssetRegistry.ts))
- [x] `has(url)` — проверка наличия ([`src/assets/AssetRegistry.ts:47-49`](src/assets/AssetRegistry.ts))
- [x] `getAll()` — получение всех записей ([`src/assets/AssetRegistry.ts:54-56`](src/assets/AssetRegistry.ts))
- [ ] `processAsset()` — throw Not implemented
- [ ] Unit тесты (проверка race condition)

#### 5.2 AssetPathResolver.ts — ✅ Завершено

- [x] `resolveAssetPath(url)` — определение локального пути ([`src/assets/AssetPathResolver.ts:12-31`](src/assets/AssetPathResolver.ts))
- [x] `getExtension(filename)` — извлечение расширения ([`src/assets/AssetPathResolver.ts:36-42`](src/assets/AssetPathResolver.ts))
- [x] Использует `getAssetCategory` из констант
- [ ] Unit тесты

#### 5.3 AssetDownloader.ts — ⏳ Не начато

- [ ] `download(url)` — скачивание файла
- [ ] Retry логика (3 попытки)
- [ ] Timeout (30 секунд)
- [ ] Обработка ошибок (404, 429, 5xx)
- [ ] Unit тесты с mock fetch

#### 5.4 CssProcessor.ts — ✅ Завершено

- [x] `extractUrlsFromCss(cssContent)` — извлечение url() из CSS ([`src/assets/processors/CssProcessor.ts:13-32`](src/assets/processors/CssProcessor.ts))
- [x] Использует `postcss` + `postcss-value-parser`
- [x] Обработка всех CSS declarations
- [ ] Unit тесты

#### 5.5 NextImageProcessor.ts — ✅ Завершено

- [x] `extractOriginalUrl(nextImageUrl, baseUrl)` — обработка `/_next/image?url=...` ([`src/assets/processors/NextImageProcessor.ts:10-30`](src/assets/processors/NextImageProcessor.ts))
- [x] Извлечение оригинального URL из query params
- [ ] Unit тесты

#### 5.6 AssetManager.ts — ⏳ Не начато

- [ ] Фасад, объединяющий Registry, Downloader, PathResolver
- [ ] Координация скачивания и регистрации
- [ ] Интеграция с CssProcessor для извлечения URL из CSS
- [ ] Unit тесты

### Критерий готовности

- [ ] Все компоненты assets/ реализованы (4/6)
- [x] AssetRegistry использует Promise-pattern (без async-lock)
- [ ] Unit тесты для каждого компонента
- [ ] Интеграционный тест: скачать CSS, извлечь URL, скачать картинки

---

## Phase 6: Output Layer

**Цель:** Реализовать сохранение результатов

**Статус:** 🔄 В процессе (3/4 компонентов готовы)

### Задачи

#### 6.1 FileSystem.ts — ✅ Завершено

- [x] `ensureDir(path)` — создание директории ([`src/output/FileSystem.ts:13-16`](src/output/FileSystem.ts))
- [x] `writeFile(path, content)` — запись файла ([`src/output/FileSystem.ts:21-23`](src/output/FileSystem.ts))
- [x] `readFile(path)` — чтение файла ([`src/output/FileSystem.ts:28-30`](src/output/FileSystem.ts))
- [x] `exists(path)` — проверка существования ([`src/output/FileSystem.ts:35-42`](src/output/FileSystem.ts))
- [x] `deleteFile(path)` — удаление файла ([`src/output/FileSystem.ts:47-49`](src/output/FileSystem.ts))
- [ ] Unit тесты с temporary директорией

#### 6.2 HtmlWriter.ts — ✅ Завершено

- [x] `writeHtmlFile(url, html, config)` — запись HTML файла ([`src/output/HtmlWriter.ts:12-27`](src/output/HtmlWriter.ts))
- [x] Использует `urlToFilePath` для определения пути
- [x] Создаёт директории при необходимости
- [ ] Unit тесты

#### 6.3 UrlRewriter.ts — ✅ Завершено

- [x] `rewriteHtmlLinks(html, rules)` — переписывание ссылок ([`src/output/UrlRewriter.ts:12-29`](src/output/UrlRewriter.ts))
- [x] Обработка `href`, `src`, `srcset`
- [x] `escapeRegex()` — экранирование спецсимволов ([`src/output/UrlRewriter.ts:34-36`](src/output/UrlRewriter.ts))
- [ ] Unit тесты

#### 6.4 OutputWriter.ts — ⏳ Не начато

- [ ] Фасад, объединяющий HtmlWriter, UrlRewriter, FileSystem
- [ ] `writeHtml(url, content)` — полная обработка HTML
- [ ] `writeAsset(path, content)` — запись ассета
- [ ] `finalize()` — финализация
- [ ] Unit тесты

### Критерий готовности

- [ ] Все компоненты output/ реализованы (3/4)
- [ ] Unit тесты для каждого компонента
- [ ] Интеграционный тест: сохранить HTML с переписанными ссылками

---

## Phase 7: Crawler Layer — Handlers

**Цель:** Реализовать обработчики страниц

**Статус:** 🔄 В процессе (2/5 handlers готовы)

### Задачи

#### 7.1 LinkExtractor.ts — ⏳ Не начато

- [ ] `extract(html, baseUrl)` — извлечение ссылок из HTML
- [ ] Фильтрация: только http/https, same-domain
- [ ] Нормализация URL
- [ ] Unit тесты

#### 7.2 CookieHandler.ts — ✅ Завершено

- [x] `handleCookieConsent(page)` — автоматический accept ([`src/crawler/handlers/CookieHandler.ts:13-29`](src/crawler/handlers/CookieHandler.ts))
- [x] Использует `COOKIE_CONSENT_SELECTORS`
- [x] Таймаут на поиск (500ms per selector)
- [ ] Unit тесты (интеграционные с Playwright)

#### 7.3 PaginationHandler.ts — ⏳ Stub

- [ ] `detectPaginationType(page)` — определение типа пагинации (return NONE)
- [ ] `handleInfiniteScroll(page, maxScrolls)` — infinite scroll (console.log only)
- [ ] `handleLoadMore(page, maxClicks)` — load more button (console.log only)
- [ ] Unit тесты (интеграционные с Playwright)

#### 7.4 TrackerBlocker.ts — ✅ Завершено

- [x] `applyTrackerBlocker(page)` — блокировка трекеров ([`src/crawler/interceptors/TrackerBlocker.ts:13-27`](src/crawler/interceptors/TrackerBlocker.ts))
- [x] Использует `page.route()` + `TRACKER_PATTERNS`
- [x] `matchGlob()` — матчинг glob-паттернов ([`src/crawler/interceptors/TrackerBlocker.ts:32-38`](src/crawler/interceptors/TrackerBlocker.ts))
- [ ] Unit тесты

#### 7.5 PageHandler.ts — ⏳ Не начато

- [ ] Координация всех handlers для одной страницы
- [ ] Ожидание загрузки (`networkidle`)
- [ ] Извлечение HTML
- [ ] Извлечение ссылок
- [ ] Извлечение ассетов
- [ ] Unit тесты

### Критерий готовности

- [ ] Все handlers реализованы (2/5)
- [ ] CookieHandler работает с реальными сайтами (OneTrust, CookieConsent)
- [ ] PaginationHandler определяет все 3 типа пагинации
- [x] TrackerBlocker блокирует Google Analytics, Facebook Pixel

---

## Phase 8: Crawler Layer — Core

**Цель:** Реализовать ядро краулера

**Статус:** 🔄 В процессе (структура создана, логика не реализована)

### Задачи

#### 8.1 CrawleeAdapter.ts — 🔄 Частично

- [x] Создание PlaywrightCrawler с настройками ([`src/crawler/CrawleeAdapter.ts:20-28`](src/crawler/CrawleeAdapter.ts))
- [x] Настройка concurrency, timeouts, retries
- [ ] Интеграция с PageHandler (throw в requestHandler)
- [ ] Обработка ошибок (throw в crawl)

#### 8.2 CrawlerOrchestrator.ts — 🔄 Частично

- [x] Security check перед запуском ([`src/crawler/CrawlerOrchestrator.ts:28-31`](src/crawler/CrawlerOrchestrator.ts))
- [x] DI через конструктор ([`src/crawler/CrawlerOrchestrator.ts:19-25`](src/crawler/CrawlerOrchestrator.ts))
- [ ] Координация всего процесса краулинга (throw Not implemented)
- [ ] Управление depth
- [ ] Интеграция с AssetManager
- [ ] Интеграция с OutputWriter
- [ ] Прогресс-логирование
- [ ] Сбор статистики (CrawlResult)

### Критерий готовности

- [ ] CrawleeAdapter запускает PlaywrightCrawler
- [ ] CrawlerOrchestrator координирует все слои
- [ ] Интеграционный тест: скрапинг тестового сайта

---

## Phase 9: DI & CLI

**Цель:** Создать точку входа и DI контейнер

**Статус:** ✅ Завершено (структурно)

### Задачи

#### 9.1 di/container.ts — ✅ Завершено

- [x] `createContainer(config)` — создание всех зависимостей ([`src/di/container.ts:30-59`](src/di/container.ts))
- [x] `Container` interface ([`src/di/container.ts:18-25`](src/di/container.ts))
- [x] Singleton для Logger, SecurityService
- [x] Правильный порядок создания (services → assets → output → crawler)

#### 9.2 cli/index.ts — ✅ Завершено

- [x] Парсинг аргументов через commander ([`src/cli/index.ts:14-20`](src/cli/index.ts))
- [x] Валидация URL через `validateUrl()`
- [x] Валидация опций через `validateCliOptions()`
- [x] Создание конфига через `createConfig()`
- [x] Создание DI контейнера через `createContainer()`
- [x] Запуск краулера `orchestrator.crawl()`
- [x] Вывод результата ([`src/cli/index.ts:44-48`](src/cli/index.ts))
- [x] Обработка ошибок (try-catch, graceful exit) ([`src/cli/index.ts:51-54`](src/cli/index.ts))

### Критерий готовности

- [x] CLI принимает все опции из спецификации
- [x] Валидация входных данных
- [x] Graceful error handling
- [x] Помощь (`--help`) работает корректно

---

## Phase 10: Integration Testing

**Цель:** Полная проверка на реальных сайтах

**Статус:** 🔲 Не начато

### Задачи

#### 10.1 Тестовые сайты

- [ ] Статичный HTML сайт (без JS)
- [ ] React SPA (Vite)
- [ ] Next.js сайт (с `/_next/image`)
- [ ] Сайт с cookie consent
- [ ] Сайт с пагинацией (infinite scroll, load more, classic)

#### 10.2 Сценарии тестирования

- [ ] Глубина 1 (только главная)
- [ ] Глубина 3 (несколько страниц)
- [ ] Offline-режим (открыть результат без интернета)
- [ ] Дедупликация ассетов (проверить отсутствие дублей)
- [ ] Чистые URL (проверить структуру файлов)

#### 10.3 Edge cases

- [ ] URL с query string (`?id=123`)
- [ ] Русские символы в URL
- [ ] Большой сайт (100+ страниц)
- [ ] Медленный сайт (timeout handling)
- [ ] Сайт с ошибками (404, 500)

### Критерий готовности

- [ ] Все сценарии проходят успешно
- [ ] Результат работает offline
- [ ] Нет потерянных ассетов (битых картинок, CSS)

---

## Phase 11: Polish & Documentation

**Цель:** Финальная полировка

**Статус:** 🔲 Не начато

### Задачи

- [x] Добавить README.md с установкой и использованием
- [x] Добавить примеры в README
- [ ] Проверить все TODO комментарии в коде
- [ ] Удалить неиспользуемый код
- [ ] Финальный `npm run build` без ошибок
- [ ] Финальный `npm test` без падений

### Критерий готовности

- [ ] README.md готов
- [ ] Код чистый (без TODO, без console.log)
- [ ] Все тесты проходят
- [ ] Сборка успешна

---

## Фазы и их статус

| Фаза | Название | Статус | Прогресс |
|------|----------|--------|----------|
| 0 | Infrastructure Setup | ✅ Завершено | 100% |
| 1 | Core — Types | ✅ Завершено | 100% |
| 2 | Core — Interfaces | ✅ Завершено | 100% |
| 3 | Core — Constants | ✅ Завершено | 100% |
| 4 | Services Layer | ✅ Завершено | 100% (без тестов) |
| 5 | Assets Layer | 🔄 В процессе | 67% (4/6) |
| 6 | Output Layer | 🔄 В процессе | 75% (3/4) |
| 7 | Crawler — Handlers | 🔄 В процессе | 40% (2/5) |
| 8 | Crawler — Core | 🔄 В процессе | 25% (структура) |
| 9 | DI & CLI | ✅ Завершено | 100% |
| 10 | Integration Testing | 🔲 Не начато | 0% |
| 11 | Polish & Documentation | 🔲 Не начато | 0% |

**Легенда:**
- 🔲 Не начато
- 🔄 В процессе
- ✅ Завершено

---

## Приоритеты для продолжения разработки

### Критические (блокируют запуск)

1. **AssetDownloader.ts** — реализовать скачивание с retry/timeout
2. **AssetManager.ts** — реализовать фасад для координации
3. **OutputWriter.ts** — реализовать фасад для сохранения
4. **LinkExtractor.ts** — реализовать извлечение ссылок
5. **PageHandler.ts** — реализовать обработку страницы
6. **CrawleeAdapter.ts** — завершить интеграцию с PlaywrightCrawler
7. **CrawlerOrchestrator.ts** — завершить логику краулинга

### Важные (для полной функциональности)

8. **PaginationHandler.ts** — реализовать 3 типа пагинации
9. **AssetRegistry.processAsset()** — завершить реализацию

### Желательные

10. Unit тесты для всех компонентов
11. README.md

---

## Правила для ИИ агента

### Перед началом задачи

1. Проверь статус текущей фазы
2. Убедись, что все зависимости завершены
3. Прочитай соответствующий раздел RAILS.MD

### Во время разработки

1. Один файл = одна задача = один коммит
2. Сначала интерфейс/тип, потом реализация
3. Пиши unit тесты параллельно с кодом
4. Проверяй TypeScript компиляцию после каждого файла

### После завершения задачи

1. Обнови чеклист в этом файле (замените 🔲 на ✅)
2. Запусти `npm run build`
3. Запусти `npm test`
4. Переходи к следующей задаче

### Критические правила

- ❌ **НЕ** пропускай фазы
- ❌ **НЕ** пиши реализацию до интерфейса
- ❌ **НЕ** используй `any` или `unknown`
- ❌ **НЕ** создавай файлы > 200 строк
- ❌ **НЕ** создавай функции > 50 строк

---

*Документ обновлён: 2026-02-13*
