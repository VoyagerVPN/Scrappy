# Comprehensive Firecrawl Analysis
## Best Practices for Web Scraping Architecture

---

## Executive Summary

Firecrawl — это enterprise-grade платформа для web scraping, построенная на TypeScript/Node.js с микросервисной архитектурой. Проект демонстрирует production-ready подходы к извлечению данных, управлению очередями, rate limiting и обработке сложных сценариев парсинга.

**Ключевые метрики проекта:**
- 1936 файлов в индексе
- 4.0 MB кодовой базы
- 27300 embedding записей для семантического поиска
- Go + TypeScript гибридная архитектура

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Scraping Engines System](#2-scraping-engines-system)
3. [Concurrency & Rate Limiting](#3-concurrency--rate-limiting)
4. [Content Processing Pipeline](#4-content-processing-pipeline)
5. [Queue & Job Management](#5-queue--job-management)
6. [URL Discovery & Crawling](#6-url-discovery--crawling)
7. [Robots.txt & Ethical Scraping](#7-robotstxt--ethical-scraping)
8. [Error Handling & Resilience](#8-error-handling--resilience)
9. [SDK Design Patterns](#9-sdk-design-patterns)
10. [Recommendations for Srappy](#10-recommendations-for-srappy)

---

## 1. Architecture Overview

### 1.1 High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        API Layer (Express)                       │
│  /v0, /v1, /v2 endpoints with versioned controllers             │
└───────────────────────────┬─────────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────────┐
│                     Scraping Orchestrator                        │
│  scrapeURL → Engine Selection → Transformer Pipeline            │
└───────────────────────────┬─────────────────────────────────────┘
                            │
        ┌───────────────────┼───────────────────┐
        ▼                   ▼                   ▼
┌───────────────┐   ┌───────────────┐   ┌───────────────┐
│  Fire Engine  │   │  Playwright   │   │    Fetch      │
│  (Chrome CDP) │   │  Microservice │   │   (Native)    │
│  TLS Client   │   │               │   │               │
└───────┬───────┘   └───────┬───────┘   └───────┬───────┘
        │                   │                   │
        └───────────────────┼───────────────────┘
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Transformer Pipeline                          │
│  HTML → Markdown → Links → Images → LLM Extract → Output        │
└─────────────────────────────────────────────────────────────────┘
                            │
        ┌───────────────────┼───────────────────┐
        ▼                   ▼                   ▼
┌───────────────┐   ┌───────────────┐   ┌───────────────┐
│    Redis      │   │   PostgreSQL  │   │  GCS Storage  │
│  (Queue/Cache)│   │   (Persist)   │   │  (Media/PDF)  │
└───────────────┘   └───────────────┘   └───────────────┘
```

### 1.2 Key Architectural Principles

1. **Engine Waterfall Pattern**: Попытка нескольких движков парсинга с fallback
2. **Feature Flags System**: Динамическое включение/выключение возможностей
3. **Transformer Pipeline**: Последовательная обработка данных
4. **Meta Object Pattern**: Immutable конфигурация для каждой операции

---

## 2. Scraping Engines System

### 2.1 Engine Types & Priority

Firecrawl использует систему нескольких движков с приоритетами качества:

```typescript
// Расположено в: apps/api/src/scraper/scrapeURL/engines/index.ts

const engines: Engine[] = [
  "index",              // quality: 1000 - кешированные данные
  "index;documents",    // quality: -1 - специальный движок
  "fire-engine;chrome-cdp",        // quality: 50
  "fire-engine(retry);chrome-cdp", // quality: 45
  "fire-engine;chrome-cdp;stealth", // quality: -2
  "fire-engine(retry);chrome-cdp;stealth", // quality: -5
  "fire-engine;playwright",        // quality: 40
  "fire-engine;playwright;stealth", // quality: -10
  "fire-engine;tlsclient",         // quality: 10
  "fire-engine;tlsclient;stealth", // quality: -15
  "playwright",         // quality: 20
  "fetch",              // quality: 5
  "pdf",                // quality: -20
  "document",           // quality: -20
];
```

### 2.2 Feature Flags Matrix

```typescript
// Каждая возможность имеет приоритет для выбора движка
const featureFlagOptions = {
  actions: { priority: 20 },      // Интерактивные действия
  waitFor: { priority: 1 },       // Ожидание загрузки
  screenshot: { priority: 10 },   // Скриншоты
  pdf: { priority: 100 },         // PDF обработка
  document: { priority: 100 },    // DOCX/XLSX
  atsv: { priority: 90 },         // Anti-bot solver
  stealthProxy: { priority: 20 }, // Stealth прокси
  branding: { priority: 20 },     // Брендинг extraction
};
```

### 2.3 Waterfall Engine Selection

```typescript
// Ключевой паттерн: waterfall с таймаутами
async function scrapeURLLoop(meta: Meta): Promise<ScrapeUrlResponse> {
  const fallbackList = await buildFallbackList(meta);
  
  while (remainingEngines.length > 0) {
    const { engine, unsupportedFeatures } = remainingEngines.shift()!;
    
    // Максимальное разумное время + задержка waterfall
    const waitUntilWaterfall = 
      getEngineMaxReasonableTime(meta, engine) + 
      config.SCRAPEURL_ENGINE_WATERFALL_DELAY_MS;
    
    // Запуск текущего движка
    enginePromises.push({
      engine,
      promise: scrapeURLLoopIter(meta, engine, snipeAbort),
    });
    
    // Race между текущим движком и таймером для следующего
    result = await Promise.race([
      ...enginePromises.map(x => x.promise),
      // Waterfall signal для запуска следующего движка
      new Promise((_, reject) => 
        setTimeout(() => reject(new WaterfallNextEngineSignal()), waitUntilWaterfall)
      ),
    ]);
  }
}
```

**Best Practice для Srappy:**
- Реализовать аналогичную систему waterfall для Crawlee + Puppeteer
- Определить приоритеты движков по качеству результата
- Добавить динамическое переключение на основе feature flags

---

## 3. Concurrency & Rate Limiting

### 3.1 Redis-Based Rate Limiting

```typescript
// apps/api/src/services/rate-limiter.ts

import { RateLimiterRedis } from "rate-limiter-flexible";

const createRateLimiter = (keyPrefix, points) =>
  new RateLimiterRedis({
    storeClient: redisRateLimitClient,
    keyPrefix,
    points,           // Количество запросов
    duration: 60,     // Окно в секундах
  });

// Fallback limits по умолчанию
const fallbackRateLimits = {
  crawl: 15,
  scrape: 100,
  search: 100,
  map: 100,
  extract: 100,
  preview: 25,
  browser: 20,
  browserExecute: 1000,
};
```

### 3.2 Concurrency Limiting per Team

```typescript
// apps/api/src/lib/concurrency-limit.ts

// Ключи Redis для отслеживания активных задач
const constructKey = (team_id: string) => "concurrency-limiter:" + team_id;
const constructQueueKey = (team_id: string) => "concurrency-limit-queue:" + team_id;
const constructCrawlKey = (crawl_id: string) => "crawl-concurrency-limiter:" + crawl_id;

// Добавление активной задачи с timeout
export async function pushConcurrencyLimitActiveJob(
  team_id: string,
  id: string,
  timeout: number,
  now: number = Date.now(),
) {
  await getRedisConnection().zadd(
    constructKey(team_id), 
    now + timeout, // Score = время истечения
    id
  );
}

// Очистка истекших задач
export async function cleanOldConcurrencyLimitEntries(team_id: string, now: number = Date.now()) {
  await getRedisConnection().zremrangebyscore(
    constructKey(team_id),
    -Infinity,
    now, // Удаляем всё, что истекло
  );
}
```

### 3.3 Crawl-Level Concurrency

```typescript
// Поддержка maxConcurrency на уровне crawl
async function getNextConcurrentJob(teamId: string, i = 0) {
  // ...
  
  // Проверка crawl-specific лимитов
  if (res.job.data.crawl_id) {
    const maxCrawlConcurrency = 
      typeof sc.crawlerOptions?.delay === "number" && sc.crawlerOptions.delay > 0
        ? 1  // Если delay задан, только 1 параллельный запрос
        : (sc.maxConcurrency ?? null);
    
    if (maxCrawlConcurrency !== null) {
      const currentActiveConcurrency = 
        (await getCrawlConcurrencyLimitActiveJobs(res.job.data.crawl_id)).length;
      
      if (currentActiveConcurrency < maxCrawlConcurrency) {
        finalJobs.push(res);
      }
    }
  }
}
```

**Best Practice для Srappy:**
```typescript
// Рекомендуемая структура для Srappy
interface ConcurrencyConfig {
  teamLimits: Map<string, number>;      // Лимиты команд
  crawlLimits: Map<string, number>;     // Лимиты краулов
  requestDelay: Map<string, number>;    // Задержки между запросами
}

// Redis keys pattern
const keys = {
  teamConcurrency: (teamId: string) => `srappy:concurrency:team:${teamId}`,
  crawlConcurrency: (crawlId: string) => `srappy:concurrency:crawl:${crawlId}`,
  rateLimit: (teamId: string, mode: string) => `srappy:ratelimit:${teamId}:${mode}`,
};
```

---

## 4. Content Processing Pipeline

### 4.1 Transformer Stack Pattern

```typescript
// apps/api/src/scraper/scrapeURL/transformers/index.ts

// Последовательность трансформеров (порядок важен!)
const transformerStack: Transformer[] = [
  deriveHTMLFromRawHTML,      // 1. Очистка HTML
  deriveMarkdownFromHTML,     // 2. Конвертация в Markdown
  performCleanContent,        // 3. Очистка контента
  deriveLinksFromHTML,        // 4. Извлечение ссылок
  deriveImagesFromHTML,       // 5. Извлечение изображений
  deriveBrandingFromActions,  // 6. Branding extraction
  deriveMetadataFromRawHTML,  // 7. Метаданные
  uploadScreenshot,           // 8. Загрузка скриншотов
  sendDocumentToIndex,        // 9. Индексация
  performLLMExtract,          // 10. LLM extraction
  performSummary,             // 11. Summarization
  performAttributes,          // 12. Attributes extraction
  performAgent,               // 13. Agent actions
  deriveDiff,                 // 14. Change tracking diff
  coerceFieldsToFormats,      // 15. Фильтрация по format
  removeBase64Images,         // 16. Удаление base64
];

export async function executeTransformers(
  meta: Meta,
  document: Document,
): Promise<Document> {
  const executions: [string, number][] = [];
  
  for (const transformer of transformerStack) {
    const start = Date.now();
    document = await transformer(meta, document);
    executions.push([transformer.name, Date.now() - start]);
  }
  
  meta.logger.debug("Executed transformers.", { executions });
  return document;
}
```

### 4.2 HTML to Markdown Conversion

```typescript
// apps/api/src/lib/html-to-markdown.ts

// Трёхуровневая стратегия конвертации
export async function parseMarkdown(html: string, context?: { logger?: Logger }) {
  
  // 1. HTTP Service (приоритет)
  if (config.HTML_TO_MARKDOWN_SERVICE_URL) {
    try {
      return await convertHTMLToMarkdownWithHttpService(html);
    } catch (error) {
      // Fallback к следующему методу
    }
  }
  
  // 2. Go Native Library (koffi FFI)
  if (config.USE_GO_MARKDOWN_PARSER) {
    try {
      const converter = await GoMarkdownConverter.getInstance();
      return await converter.convertHTMLToMarkdown(html);
    } catch (error) {
      // Fallback к JS
    }
  }
  
  // 3. JavaScript Turndown (fallback)
  const TurndownService = require("turndown");
  const turndownPluginGfm = require("joplin-turndown-plugin-gfm");
  
  const turndownService = new TurndownService();
  turndownService.use(gfm);
  
  return turndownService.turndown(html);
}
```

### 4.3 Link Extraction with Rust FFI

```typescript
// apps/api/src/scraper/scrapeURL/lib/extractLinks.ts

// Приоритет: Rust library → Cheerio fallback
async function extractLinksRust(html: string, baseUrl: string): Promise<string[]> {
  // Rust FFI через @mendable/firecrawl-rs
  const hrefs = await _extractLinks(html);
  const baseHref = await _extractBaseHref(html, baseUrl);
  
  const links: string[] = [];
  hrefs.forEach(href => {
    href = href.trim();
    const resolvedUrl = resolveUrlWithBaseHref(href, baseUrl, baseHref);
    if (resolvedUrl) {
      links.push(resolvedUrl);
    }
  });
  
  return [...new Set(links)]; // Дедупликация
}

// Fallback на Cheerio
export async function extractLinks(html: string, baseUrl: string): Promise<string[]> {
  try {
    return await extractLinksRust(html, baseUrl);
  } catch (error) {
    // Fallback к Cheerio
    const $ = load(html);
    const links: string[] = [];
    
    $("a").each((_, element) => {
      const href = $(element).attr("href");
      if (href) {
        const resolvedUrl = resolveUrlWithBaseHref(href.trim(), baseUrl, baseHref);
        if (resolvedUrl) links.push(resolvedUrl);
      }
    });
    
    return [...new Set(links)];
  }
}
```

**Best Practice для Srappy:**
- Использовать Cheerio для базового парсинга
- Рассмотреть интеграцию Rust через napi-rs для performance-critical операций
- Реализовать fallback chain для отказоустойчивости

---

## 5. Queue & Job Management

### 5.1 Job Structure

```typescript
// Типы задач
type ScrapeJob = {
  mode: "kickoff" | "scrape" | "preview";
  url: string;
  team_id: string;
  crawl_id?: string;
  crawlerOptions: CrawlerOptions;
  scrapeOptions: ScrapeOptions;
  internalOptions: InternalOptions;
  origin: string;
  integration?: string;
  webhook?: WebhookConfig;
  v1: boolean;
  zeroDataRetention: boolean;
  apiKeyId: string | null;
};
```

### 5.2 Job Priority System

```typescript
// apps/api/src/lib/job-priority.ts

// Приоритеты задач
export const JOB_PRIORITY = {
  HIGH: 1,      // Пользовательские запросы
  NORMAL: 5,    // Обычные задачи
  LOW: 10,      // Фоновые задачи
  INDEXER: 20,  // Индексация
};

// Расчёт приоритета
export function calculateJobPriority(
  isPreview: boolean,
  isExtract: boolean,
  teamId: string,
): number {
  if (isPreview) return JOB_PRIORITY.HIGH;
  if (isExtract) return JOB_PRIORITY.HIGH;
  if (isPremiumTeam(teamId)) return JOB_PRIORITY.NORMAL - 1;
  return JOB_PRIORITY.NORMAL;
}
```

### 5.3 Job Lifecycle

```typescript
// Создание crawl задачи
export async function crawlController(req: RequestWithAuth, res: Response) {
  const id = uuidv7(); // UUID v7 для сортировки по времени
  
  // 1. Создание crawl group
  await crawlGroup.addGroup(
    id,
    sc.team_id,
    (req.acuc?.flags?.crawlTtlHours ?? 24) * 60 * 60 * 1000,
  );
  
  // 2. Сохранение конфигурации crawl
  await saveCrawl(id, sc);
  
  // 3. Mark as active
  await markCrawlActive(id);
  
  // 4. Добавление kickoff задачи
  await _addScrapeJobToBullMQ({
    mode: "kickoff",
    url: req.body.url,
    team_id: req.auth.team_id,
    crawlerOptions,
    scrapeOptions: sc.scrapeOptions,
    internalOptions: sc.internalOptions,
    crawl_id: id,
    // ...
  }, uuidv7());
  
  return res.status(200).json({
    success: true,
    id,
    url: `${protocol}://${req.get("host")}/v1/crawl/${id}`,
  });
}
```

**Best Practice для Srappy:**
- Использовать Crawlee RequestQueue для управления задачами
- Добавить UUID v7 для traceability
- Реализовать TTL для автоматической очистки старых crawls

---

## 6. URL Discovery & Crawling

### 6.1 Depth-Based Crawling

```typescript
// apps/api/src/scraper/WebScraper/utils/maxDepthUtils.ts

export function getAdjustedMaxDepth(url: string, maxCrawlDepth: number): number {
  const baseURLDepth = getURLDepth(url);
  const adjustedMaxDepth = maxCrawlDepth + baseURLDepth;
  return adjustedMaxDepth;
}

export function getURLDepth(url: string): number {
  const pathSplits = new URL(url).pathname
    .split("/")
    .filter(x => x !== "" && x !== "index.php" && x !== "index.html");
  return pathSplits.length;
}

// Пример:
// URL: https://example.com/a/b/c
// Depth: 3
// Если maxCrawlDepth = 2, то adjustedMaxDepth = 5
// Краулим: /a, /a/b, /a/b/c, /a/b/c/d, /a/b/c/d/e
```

### 6.2 URL Normalization & Filtering

```typescript
// Path filtering patterns
interface CrawlerOptions {
  includePaths?: string[];  // RegExp patterns для включения
  excludePaths?: string[];  // RegExp patterns для исключения
  maxCrawlDepth?: number;
  maxDiscoveryDepth?: number;
  limit?: number;
  
  // Priority hints
  allowBackwardCrawling?: boolean;
  allowExternalLinks?: boolean;
  ignoreSitemap?: boolean;
}

// Валидация regex patterns
if (Array.isArray(crawlerOptions.includePaths)) {
  for (const x of crawlerOptions.includePaths) {
    try {
      new RegExp(x);
    } catch (e) {
      return res.status(400).json({ 
        success: false, 
        error: `Invalid regex: ${e.message}` 
      });
    }
  }
}
```

### 6.3 Sitemap Discovery

```typescript
// apps/api/src/scraper/WebScraper/sitemap.ts

export async function getLinksFromSitemap(
  sitemapUrl: string,
  mode: "all" | "sitemap-only",
) {
  // Парсинг sitemap.xml
  const sitemap = await fetchSitemap(sitemapUrl);
  
  // Рекурсивная обработка sitemap index
  if (sitemap.sitemaps?.length > 0) {
    const nestedUrls = await Promise.all(
      sitemap.sitemaps.map(s => getLinksFromSitemap(s, mode))
    );
    return nestedUrls.flat();
  }
  
  // Извлечение URLs
  return sitemap.urls;
}
```

---

## 7. Robots.txt & Ethical Scraping

### 7.1 Robots.txt Integration

```typescript
// apps/api/src/lib/robots-txt.ts

export async function fetchRobotsTxt(
  { url, zeroDataRetention, location }: FetchRobotsTxtParams,
  scrapeId: string,
  logger: Logger,
  abort?: AbortSignal,
): Promise<{ content: string; url: string }> {
  
  const urlObj = new URL(url);
  const robotsTxtUrl = `${urlObj.protocol}//${urlObj.host}/robots.txt`;
  
  // Используем собственный scraping engine для получения robots.txt
  const response = await scrapeURL(
    "robots-txt;" + scrapeId,
    robotsTxtUrl,
    scrapeOptions.parse({
      formats: ["rawHtml"],
      timeout: 8000,
      maxAge: ROBOTS_MAX_AGE, // 24 часа кеш
    }),
    {
      forceEngine: ["index", "fire-engine;tlsclient", "fetch"],
      teamId: "robots-txt",
      zeroDataRetention,
    },
    new CostTracking(),
  );
  
  return {
    content: response.success ? response.document.rawHtml! : "",
    url: response.document.metadata.url || robotsTxtUrl,
  };
}

export function isUrlAllowedByRobots(
  url: string,
  robots: Robot | null,
  userAgents: string[] = ["FireCrawlAgent", "FirecrawlAgent"],
): boolean {
  if (!robots) return true;
  
  for (const userAgent of userAgents) {
    const isAllowed = robots.isAllowed(url, userAgent);
    // null/undefined = разрешено по умолчанию
    if (isAllowed === null || isAllowed === undefined) return true;
    if (isAllowed === false) return false;
  }
  
  return true;
}
```

### 7.2 Crawl Delay Respect

```typescript
// Автоматическое применение crawl delay из robots.txt
try {
  sc.robots = await crawler.getRobotsTxt(scrapeOptions.skipTlsVerification);
  const robotsCrawlDelay = crawler.getRobotsCrawlDelay();
  
  if (robotsCrawlDelay !== null && !sc.crawlerOptions.delay) {
    sc.crawlerOptions.delay = robotsCrawlDelay;
  }
} catch (e) {
  logger.debug("Failed to get robots.txt (this is probably fine!)", { error: e });
}
```

**Best Practice для Srappy:**
- Всегда проверять robots.txt перед scraping
- Кешировать robots.txt на 24 часа
- Уважать crawl-delay директивы
- Использовать идентифицируемый User-Agent

---

## 8. Error Handling & Resilience

### 8.1 Custom Error Types

```typescript
// apps/api/src/scraper/scrapeURL/error.ts

export class EngineError extends Error {
  name = "EngineError";
}

export class AddFeatureError extends Error {
  name = "AddFeatureError";
  constructor(public featureFlags: FeatureFlag[]) {
    super();
  }
}

export class RemoveFeatureError extends Error {
  name = "RemoveFeatureError";
  constructor(public featureFlags: FeatureFlag[]) {
    super();
  }
}

export class NoEnginesLeftError extends Error {
  name = "NoEnginesLeftError";
  constructor(public engines: Engine[]) {
    super();
  }
}

export class PDFAntibotError extends Error { name = "PDFAntibotError"; }
export class SiteError extends Error { name = "SiteError"; }
export class SSLError extends Error { name = "SSLError"; }
export class DNSResolutionError extends Error { name = "DNSResolutionError"; }
export class ScrapeRetryLimitError extends Error {
  name = "ScrapeRetryLimitError";
  constructor(public stats: RetryStats) { super(); }
}
```

### 8.2 Retry Tracker System

```typescript
// apps/api/src/scraper/scrapeURL/retryTracker.ts

export class ScrapeRetryTracker {
  private attempts = {
    feature_toggle: 0,
    feature_removal: 0,
    pdf_antibot: 0,
    document_antibot: 0,
  };
  
  constructor(
    private limits: {
      maxAttempts: number;
      maxFeatureToggles: number;
      maxFeatureRemovals: number;
      maxPdfPrefetches: number;
      maxDocumentPrefetches: number;
    },
    private logger: Logger,
  ) {}
  
  record(type: keyof typeof this.attempts, error: Error) {
    this.attempts[type]++;
    this.logger.debug(`Retry recorded: ${type}`, { 
      count: this.attempts[type],
      limit: this.limits[`max${capitalize(type)}es`],
    });
    
    if (this.attempts[type] >= this.limits[`max${capitalize(type)}es`]) {
      throw new ScrapeRetryLimitError(this.getStats());
    }
  }
}
```

### 8.3 Abort Management

```typescript
// apps/api/src/scraper/scrapeURL/lib/abortManager.ts

type AbortTier = "external" | "scrape" | "engine";

type AbortInstance = {
  signal: AbortSignal;
  tier: AbortTier;
  timesOutAt?: Date;
  throwable(): Error;
};

export class AbortManager {
  private instances: AbortInstance[] = [];
  
  constructor(...instances: (AbortInstance | undefined)[]) {
    this.instances = instances.filter(Boolean) as AbortInstance[];
  }
  
  child(instance: AbortInstance): AbortManager {
    return new AbortManager(...this.instances, instance);
  }
  
  throwIfAborted(): void {
    for (const instance of this.instances) {
      if (instance.signal.aborted) {
        throw new AbortManagerThrownError(
          instance.throwable(),
          instance.tier
        );
      }
    }
  }
  
  scrapeTimeout(): number | undefined {
    const scrapeInstance = this.instances.find(i => i.tier === "scrape");
    return scrapeInstance?.timesOutAt 
      ? scrapeInstance.timesOutAt.getTime() - Date.now()
      : undefined;
  }
  
  asSignal(): AbortSignal {
    const controller = new AbortController();
    for (const instance of this.instances) {
      if (instance.signal.aborted) {
        controller.abort();
        break;
      }
      instance.signal.addEventListener("abort", () => controller.abort());
    }
    return controller.signal;
  }
}
```

---

## 9. SDK Design Patterns

### 9.1 Unified Client Pattern

```typescript
// apps/js-sdk/firecrawl/src/index.ts

// v2 client по умолчанию, v1 доступен через .v1
export class Firecrawl extends V2 {
  private _v1?: V1;
  
  constructor(opts: FirecrawlClientOptions = {}) {
    super(opts);
    this._v1Opts = {
      apiKey: opts.apiKey,
      apiUrl: opts.apiUrl,
    };
  }
  
  get v1(): V1 {
    if (!this._v1) this._v1 = new V1(this._v1Opts);
    return this._v1;
  }
}

// Экспорты
export { FirecrawlClient } from "./v2/client";
export * from "./v2/types";
export { Watcher, type WatcherOptions } from "./v2/watcher";
export { default as FirecrawlAppV1 } from "./v1";
export default Firecrawl;
```

### 9.2 Watcher Pattern for Long-Running Jobs

```typescript
// apps/js-sdk/firecrawl/src/v2/watcher.ts

export class Watcher {
  private pollInterval: number;
  private maxPolls: number;
  
  constructor(options: WatcherOptions = {}) {
    this.pollInterval = options.pollInterval ?? 2000;
    this.maxPolls = options.maxPolls ?? 100;
  }
  
  async *watchCrawl(crawlId: string): AsyncGenerator<CrawlStatusResponse> {
    let polls = 0;
    
    while (polls < this.maxPolls) {
      const status = await this.client.crawlStatus(crawlId);
      yield status;
      
      if (status.status === "completed" || status.status === "failed") {
        return;
      }
      
      await sleep(this.pollInterval);
      polls++;
    }
    
    throw new Error("Max polls exceeded");
  }
}
```

---

## 10. Recommendations for Srappy

### 10.1 Immediate Actions

1. **Engine Waterfall Pattern**
```typescript
// Для Srappy Crawlee integration
interface SrappyEngine {
  name: string;
  quality: number;
  features: Set<string>;
  maxReasonableTime: (options: ScrapOptions) => number;
}

const engines: SrappyEngine[] = [
  { name: "cache", quality: 1000, features: new Set(), maxReasonableTime: () => 1000 },
  { name: "cheerio", quality: 20, features: new Set(["fast"]), maxReasonableTime: () => 5000 },
  { name: "puppeteer", quality: 50, features: new Set(["js", "screenshots", "actions"]), maxReasonableTime: (o) => 30000 + (o.waitFor ?? 0) },
];
```

2. **Redis Concurrency Control**
```typescript
// Внедрить в Srappy
import { Redis } from "ioredis";

class SrappyConcurrencyManager {
  private redis: Redis;
  
  async acquireSlot(teamId: string, crawlId: string, timeout: number): Promise<boolean> {
    const key = `srappy:concurrency:${teamId}:${crawlId}`;
    const current = await this.redis.zcount(key, Date.now(), "+inf");
    
    if (current >= this.getTeamLimit(teamId)) {
      return false;
    }
    
    await this.redis.zadd(key, Date.now() + timeout, crypto.randomUUID());
    return true;
  }
  
  async releaseSlot(teamId: string, crawlId: string, jobId: string): Promise<void> {
    const key = `srappy:concurrency:${teamId}:${crawlId}`;
    await this.redis.zrem(key, jobId);
    await this.redis.zremrangebyscore(key, "-inf", Date.now());
  }
}
```

3. **Transformer Pipeline**
```typescript
// Для Srappy content processing
type SrappyTransformer = (doc: ScrapedDocument) => Promise<ScrapedDocument>;

const transformerPipeline: SrappyTransformer[] = [
  cleanHTML,
  extractMetadata,
  convertToMarkdown,
  extractLinks,
  extractImages,
  extractComponents, // Srappy-specific
  generateCode,      // Srappy-specific
];
```

### 10.2 Architecture Improvements

1. **Feature Flags System**
```typescript
// Добавить в Srappy
type SrappyFeature = 
  | "component-detection"
  | "tailwind-extraction"
  | "ai-generation"
  | "screenshots"
  | "javascript-rendering";

interface FeatureMatrix {
  [engine: string]: {
    [feature in SrappyFeature]?: boolean;
  };
}
```

2. **Abort Management**
```typescript
// Добавить таймауты на всех уровнях
interface ScrapRequest {
  url: string;
  timeout?: number;
  engineTimeout?: number;
  transformTimeout?: number;
}
```

3. **Robots.txt Support**
```typescript
// Обязательно для production
import robotsParser from "robots-parser";

class SrappyRobotsChecker {
  private cache = new Map<string, { robots: Robot; expiry: number }>();
  
  async isAllowed(url: string): Promise<boolean> {
    const robots = await this.getRobots(new URL(url).origin);
    return robots.isAllowed(url, "SrappyBot") ?? true;
  }
}
```

### 10.3 Code Organization

```
src/
├── engines/
│   ├── index.ts           # Engine registry & waterfall
│   ├── cheerio.ts         # Fast static scraping
│   ├── puppeteer.ts       # JS rendering
│   └── cache.ts           # Response cache
├── transformers/
│   ├── index.ts           # Pipeline orchestrator
│   ├── html-clean.ts
│   ├── markdown.ts
│   ├── links.ts
│   └── components.ts      # Srappy-specific
├── concurrency/
│   ├── manager.ts         # Redis-based limits
│   └── queue.ts           # Job queue
├── robots/
│   └── checker.ts         # robots.txt support
└── errors/
    └── index.ts           # Custom error types
```

---

## Conclusion

Firecrawl демонстрирует enterprise-уровень архитектуры для web scraping. Ключевые практики, которые стоит внедрить в Srappy:

1. **Engine Waterfall** — отказоустойчивость через множество движков
2. **Feature Flags** — гибкая конфигурация возможностей
3. **Redis Concurrency** — масштабируемый контроль параллелизма
4. **Transformer Pipeline** — модульная обработка контента
5. **Robots.txt Support** — этичный scraping
6. **Comprehensive Error Handling** — детальная диагностика проблем

Эти паттерны обеспечат Srappy production-ready качеством при сохранении гибкости для AI-генерации компонентов.
