# Анализ потенциально неоптимизированных элементов Srappy

**Дата анализа:** 2026-02-19  
**Версия:** текущая (HEAD)  
**Автор:** AI Agent

---

## Содержание

1. [Обзор архитектуры](#обзор-архитектуры)
2. [Критические проблемы](#критические-проблемы)
3. [Проблемы конкурентности](#проблемы-конкурентности)
4. [Проблемы ввода-вывода](#проблемы-ввода-вывода)
5. [Проблемы памяти](#проблемы-памяти)
6. [Проблемы обработки данных](#проблемы-обработки-данных)
7. [Рекомендации по приоритетам](#рекомендации-по-приоритетам)

---

## Обзор архитектуры

Srappy — это веб-скраппер на базе Crawlee/Playwright с поддержкой:
- Параллельного краулинга страниц (`maxConcurrency: 2`)
- Перехвата сетевых ресурсов (CDP + Route API)
- Анализа CSS/JS для извлечения вложенных ресурсов
- Дедупликации ассетов по fingerprint

### Ключевые компоненты

| Компонент | Файл | Ответственность |
|-----------|------|-----------------|
| `CrawlerOrchestrator` | `src/crawler/CrawlerOrchestrator.ts` | Координация процесса |
| `CrawleeAdapter` | `src/crawler/CrawleeAdapter.ts` | Интеграция с Crawlee |
| `PageHandler` | `src/crawler/handlers/PageHandler.ts` | Обработка страниц |
| `ResourceInterceptor` | `src/crawler/interceptors/ResourceInterceptor.ts` | Перехват ресурсов |
| `CdpNetworkCapture` | `src/crawler/interceptors/CdpNetworkCapture.ts` | CDP перехват |
| `AssetRegistry` | `src/assets/AssetRegistry.ts` | Реестр ассетов |
| `AssetDownloader` | `src/assets/AssetDownloader.ts` | Скачивание файлов |

---

## Критические проблемы

### 1. Последовательные DOM-операции в PageHandler

**Файл:** `src/crawler/handlers/PageHandler.ts:273-296`

```typescript
// extractAssets() - ПОСЛЕДОВАТЕЛЬНЫЕ вызовы
private async extractAssets(page: Page, baseUrl: string): Promise<string[]> {
  const assets: string[] = [];
  
  // Последовательно, не параллельно!
  const cssAssets = await this.extractBySelector(page, ASSET_SELECTORS.css, 'href', baseUrl);
  assets.push(...cssAssets);
  
  const jsAssets = await this.extractBySelector(page, ASSET_SELECTORS.js, 'src', baseUrl);
  assets.push(...jsAssets);
  
  const jsModuleAssets = await this.extractBySelector(page, ASSET_SELECTORS.jsModule, 'src', baseUrl);
  assets.push(...jsModuleAssets);
  
  const imageAssets = await this.extractImages(page, baseUrl);
  assets.push(...imageAssets);
  
  const faviconAssets = await this.extractBySelector(page, ASSET_SELECTORS.favicon, 'href', baseUrl);
  assets.push(...faviconAssets);
  
  return assets;
}
```

**Проблема:** 5 последовательных DOM queries вместо параллельных.

**Решение:**
```typescript
const [cssAssets, jsAssets, jsModuleAssets, imageAssets, faviconAssets] = 
  await Promise.all([
    this.extractBySelector(page, ASSET_SELECTORS.css, 'href', baseUrl),
    this.extractBySelector(page, ASSET_SELECTORS.js, 'src', baseUrl),
    this.extractBySelector(page, ASSET_SELECTORS.jsModule, 'src', baseUrl),
    this.extractImages(page, baseUrl),
    this.extractBySelector(page, ASSET_SELECTORS.favicon, 'href', baseUrl),
  ]);
```

**Ожидаемый эффект:** Ускорение обработки страницы на 20-40%.

---

### 2. Отсутствие HTTP-кэширования

**Файл:** `src/assets/AssetDownloader.ts:90-175`

```typescript
async function downloadWithTimeout(
  url: string,
  options?: DownloadOptions
): Promise<AssetDownloadResult> {
  // Нет проверки ETag / If-Modified-Since
  // Нет Cache-Control обработки
  
  const response = await fetch(url, {
    signal: controller.signal,
    redirect: 'follow',
    // НЕТ headers для conditional requests!
  });
  
  // Всегда скачивает полный файл, даже если не изменился
  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
```

**Проблема:** При повторных запусках все файлы скачиваются заново.

**Решение:** Добавить поддержку HTTP-кэширования:
```typescript
interface CacheMeta {
  etag: string | null;
  lastModified: string | null;
  localPath: string;
  size: number;
  timestamp: number;
}

// Conditional request
const headers: Record<string, string> = {};
if (cacheMeta?.etag) {
  headers['If-None-Match'] = cacheMeta.etag;
}
if (cacheMeta?.lastModified) {
  headers['If-Modified-Since'] = cacheMeta.lastModified;
}

const response = await fetch(url, { headers, ... });

// 304 Not Modified - используем кэш
if (response.status === 304) {
  return { success: true, cached: true, entry: cachedEntry };
}
```

**Ожидаемый эффект:** Для инкрементального краулинга — 70-90% экономия трафика.

---

### 3. Отсутствие Connection Pooling

**Файл:** `src/assets/AssetDownloader.ts`

```typescript
// Используется нативный fetch без pooling
const response = await fetch(url, { ... });
```

**Проблема:** 
- Каждый запрос создаёт новое TCP-соединение
- Нет переиспользования HTTP/2 мультиплексирования
- DNS resolution для каждого запроса

**Решение:** Использовать `undici` или Agent:
```typescript
import { Pool, fetch } from 'undici';

// Глобальный пул для CDN доменов
const pools = new Map<string, Pool>();

function getPool(origin: string): Pool {
  if (!pools.has(origin)) {
    pools.set(origin, new Pool(origin, {
      connections: 10,
      pipelining: 1,
    }));
  }
  return pools.get(origin)!;
}
```

**Ожидаемый эффект:** 30-50% снижение latency для множественных запросов к одному CDN.

---

## Проблемы конкурентности

### 4. Консервативная конкурентность

**Файл:** `src/core/types/config.types.ts:117`

```typescript
export const DEFAULT_CRAWLER_CONFIG: Partial<CrawlerConfig> = {
  maxConcurrency: 2,  // Слишком консервативно!
  // ...
};
```

**Проблема:** `maxConcurrency: 2` ограничивает пропускную способность.

**Анализ:**
- Crawlee использует `AutoScaledPool` с автоматическим масштабированием
- Серверы обычно выдерживают 10-20 параллельных запросов
- Можно безопасно увеличить до 4-8 с адаптивным backoff

**Решение:**
```typescript
maxConcurrency: 6,  // С monitoring и rate limiting
```

---

### 5. Неограниченный `Promise.all` для ассетов

**Файл:** `src/crawler/interceptors/ResourceInterceptor.ts:161-170`

```typescript
// Нет ограничения на количество параллельных загрузок!
const promises = urls.map(url => 
  this.assetRegistry.register(url).catch(error => {
    this.logger.warn('Failed to download captured resource', { url, error });
  })
);

await Promise.all(promises);  // Может быть 100+ промисов!
```

**Проблема:**
- При захвате 100+ ресурсов — 100+ одновременных HTTP запросов
- Может привести к rate limiting или блокировке IP

**Решение:** Использовать `p-limit` или семафор:
```typescript
import pLimit from 'p-limit';

const limit = pLimit(10);  // Максимум 10 параллельных загрузок

const promises = urls.map(url => 
  limit(() => this.assetRegistry.register(url).catch(error => {
    this.logger.warn('Failed to download', { url });
  }))
);

await Promise.all(promises);
```

---

### 6. Аналогичная проблема в AssetRegistry

**Файл:** `src/assets/AssetRegistry.ts:302-333`

```typescript
// CSS assets - неограниченный Promise.all
const assetPromises: Promise<string>[] = [];

for (const assetUrl of analysis.assetUrls) {
  assetPromises.push(
    this.register(assetUrl).catch((error) => {
      // ...
    })
  );
}

await Promise.all(assetPromises);  // Без лимита!
```

**Проблема:** CSS файлы могут содержать 50+ `url()` ссылок — все загружаются одновременно.

---

## Проблемы ввода-вывода

### 7. Блокирующие операции с файлами

**Файл:** `src/output/OutputWriter.ts:250-258`

```typescript
private async rewriteCssFiles(): Promise<void> {
  // ...
  for (const cssFile of cssFiles) {  // ПОСЛЕДОВАТЕЛЬНО!
    const relativePath = path.relative(this.config.directory, cssFile);
    const cssBaseUrl = this.getCssBaseUrl(relativePath);
    
    await this.cssRewriter!.rewriteFile(relativePath, cssBaseUrl);
  }
}
```

**Проблема:** CSS файлы обрабатываются последовательно.

**Решение:**
```typescript
await Promise.all(
  cssFiles.map(cssFile => {
    const relativePath = path.relative(this.config.directory, cssFile);
    const cssBaseUrl = this.getCssBaseUrl(relativePath);
    return this.cssRewriter!.rewriteFile(relativePath, cssBaseUrl);
  })
);
```

---

### 8. Загрузка всего файла в память

**Файл:** `src/assets/AssetDownloader.ts:136-138`

```typescript
// Весь файл загружается в память!
const arrayBuffer = await response.arrayBuffer();
const buffer = Buffer.from(arrayBuffer);
```

**Проблема:**
- 100MB видео → 100MB в памяти
- Множество параллельных загрузок → OOM

**Решение:** Streaming для больших файлов:
```typescript
import { createWriteStream } from 'fs';
import { pipeline } from 'stream/promises';

const contentLength = parseInt(response.headers.get('content-length') || '0', 10);

if (contentLength > 10_000_000) {  // > 10MB
  await pipeline(
    response.body,
    createWriteStream(localPath)
  );
  return { success: true, streamed: true };
}

// Маленькие файлы — в память
const buffer = Buffer.from(await response.arrayBuffer());
```

---

### 9. Рекурсивный поиск CSS файлов

**Файл:** `src/output/OutputWriter.ts:271-289`

```typescript
private async findCssFiles(dir: string): Promise<string[]> {
  const files: string[] = [];
  
  const entries = await fs.readdir(dir, { withFileTypes: true });
  
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    
    if (entry.isDirectory()) {
      // РЕКУРСИЯ - потенциально медленно для глубоких структур
      const subFiles = await this.findCssFiles(fullPath);
      files.push(...subFiles);  // Spread operator создаёт новый массив
    } else if (entry.isFile() && entry.name.endsWith('.css')) {
      files.push(fullPath);
    }
  }
  
  return files;
}
```

**Проблема:**
- Рекурсивный обход медленный
- `push(...subFiles)` создаёт копии массивов

**Решение:** Использовать `glob` или `fast-glob`:
```typescript
import { glob } from 'glob';

private async findCssFiles(dir: string): Promise<string[]> {
  return glob('**/*.css', { cwd: dir, absolute: true });
}
```

---

## Проблемы памяти

### 10. Накопление ресурсов в CdpNetworkCapture

**Файл:** `src/crawler/interceptors/CdpNetworkCapture.ts:84-86`

```typescript
export class CdpNetworkCapture {
  private client: CDPSession | null = null;
  private readonly resources: Map<string, CapturedResource> = new Map();
  private readonly pendingUrls = new Set<string>();
  // resources растёт с каждой страницей!
```

**Проблема:** `resources` Map не очищается между страницами, накапливает body Buffer'ы.

**Анализ:**
- `CapturedResource.body` содержит `Buffer` (до 50MB по умолчанию)
- 10 страниц × 10 ресурсов × 5MB = 500MB утечка

**Решение:** Агрессивная очистка после `getPendingUrls()`:
```typescript
getPendingUrls(): string[] {
  const urls = Array.from(this.pendingUrls);
  
  // Очищаем body после извлечения URL
  this.resources.forEach((resource, url) => {
    if (!this.pendingUrls.has(url)) {
      this.resources.delete(url);  // Освобождаем память
    }
  });
  
  return urls;
}
```

---

### 11. AssetRegistry entries без очистки

**Файл:** `src/assets/AssetRegistry.ts:56-65`

```typescript
export class AssetRegistry {
  // url → Promise<localPath>
  private readonly pending = new Map<string, Promise<string>>();
  
  // url → AssetEntry (после скачивания)
  private readonly entries = new Map<string, AssetEntry>();
  
  // Content-based дедупликатор
  private readonly deduplicator = new AssetDeduplicator();
```

**Проблема:** `entries` хранит все `AssetEntry` до конца процесса.

**Решение:** Опциональная очистка после записи:
```typescript
async writeAsset(localPath: string, content: Buffer): Promise<void> {
  await this.outputWriter.writeAsset(localPath, content);
  
  // Опционально: освободить память для больших файлов
  if (content.byteLength > 1_000_000) {
    const url = this.findUrlByPath(localPath);
    if (url) {
      const entry = this.entries.get(url);
      if (entry) {
        entry.buffer = undefined;  // Освобождаем
      }
    }
  }
}
```

---

### 12. JsAnalyzer без кэширования regex

**Файл:** `src/assets/JsAnalyzer.ts:183-200`

```typescript
private extractPathVariables(jsContent: string): Map<string, string> {
  const pathVars = new Map<string, string>();
  
  // Создаём НОВЫЙ RegExp при каждом вызове!
  const assignmentPattern = new RegExp(
    '(?:const|let|var)?\\s*([A-Za-z_][A-Za-z0-9_]*(?:\\.[A-Za-z_][A-Za-z0-9_]*)?)\\s*=\\s*["\']([^"\']+/[^"\']*)["\']',
    'g'
  );
  
  let match;
  while ((match = assignmentPattern.exec(jsContent)) !== null) {
    // ...
  }
```

**Проблема:** RegExp создаётся заново для каждого JS файла.

**Решение:** Статические кэшированные паттерны:
```typescript
// Кэшированные паттерны (создаются один раз)
private static readonly ASSIGNMENT_PATTERN = 
  /(?:const|let|var)?\s*([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)?)\s*=\s*["']([^"']+/[^"']*)["']/g;

private static readonly OBJECT_PROPERTY_PATTERN =
  /([A-Za-z_][A-Za-z0-9_]*)\s*:\s*["']([^"']+/[^"']*)["']/g;

private static readonly SETTINGS_PATTERN =
  /settings\.(MODEL_PATH|TEXTURE_PATH|ASSET_PATH|AUDIO_PATH|VIDEO_PATH)\s*=\s*["']([^"']+)["']/g;
```

---

## Проблемы обработки данных

### 13. Неоптимальный JSON-парсинг

**Файл:** `src/crawler/interceptors/ResourceInterceptor.ts:405-442`

```typescript
private extractUrlsFromJson(jsonText: string, baseUrl: string): number {
  try {
    // 1. Regex поиск по строке
    const matches = jsonText.match(URL_PATTERN);
    
    // 2. ПОЛНЫЙ JSON.parse
    const data = JSON.parse(jsonText);
    
    // 3. Рекурсивный обход объекта
    const deepUrls = this.findUrlsInObject(data, baseUrl);
```

**Проблема:** Двойная обработка — regex + parse + traverse.

**Решение:** Выбрать один подход или кэшировать:
```typescript
private extractUrlsFromJson(jsonText: string, baseUrl: string): number {
  let count = 0;
  
  try {
    // Быстрый regex-поиск сначала
    const matches = jsonText.match(URL_PATTERN);
    if (matches) {
      for (const url of matches) {
        const absoluteUrl = this.resolveUrl(url, baseUrl);
        if (absoluteUrl && !this.assetRegistry.has(absoluteUrl)) {
          this.pendingUrls.add(absoluteUrl);
          count++;
        }
      }
    }
    
    // Полный parse только если regex нашёл что-то
    // Или если нужен более глубокий анализ
    if (count === 0 && jsonText.length < 100_000) {
      const data = JSON.parse(jsonText);
      const deepUrls = this.findUrlsInObject(data, baseUrl);
      // ...
    }
  } catch {
    // ...
  }
  
  return count;
}
```

---

### 14. Дублирование логики URL-резолвинга

**Файлы:**
- `src/assets/CssAnalyzer.ts:170-188`
- `src/assets/JsAnalyzer.ts:475-488`
- `src/crawler/interceptors/ResourceInterceptor.ts:479-495`

```typescript
// CssAnalyzer.ts
private resolveUrl(url: string, baseUrl: string): string | null {
  const cleaned = url.replace(/['"]/g, '').trim();
  if (cleaned.startsWith('data:')) return null;
  if (!cleaned) return null;
  if (cleaned.startsWith('#')) return null;
  try {
    return new URL(cleaned, baseUrl).href;
  } catch {
    return null;
  }
}

// JsAnalyzer.ts - ПОЧТИ ИДЕНТИЧНО!
private resolveUrl(url: string, baseUrl: string): string | null {
  const cleaned = url.trim();
  if (!cleaned) return null;
  if (cleaned.startsWith('data:')) return null;
  if (cleaned.startsWith('blob:')) return null;
  if (cleaned.startsWith('javascript:')) return null;
  if (cleaned.startsWith('#')) return null;
  try {
    return new URL(cleaned, baseUrl).href;
  } catch {
    return null;
  }
}
```

**Проблема:** Нарушение DRY — 3+ копии одной логики.

**Решение:** Вынести в общую утилиту:
```typescript
// src/core/utils/url.ts
export function resolveUrl(url: string, baseUrl: string): string | null {
  const cleaned = url.trim().replace(/['"]/g, '');
  
  if (!cleaned) return null;
  
  const SKIP_PREFIXES = ['data:', 'blob:', 'javascript:', '#'];
  if (SKIP_PREFIXES.some(p => cleaned.startsWith(p))) return null;
  
  try {
    return new URL(cleaned, baseUrl).href;
  } catch {
    return null;
  }
}
```

---

### 15. CssAnalyzer без переиспользования PostCSS

**Файл:** `src/assets/CssAnalyzer.ts:56-79`

```typescript
analyze(cssContent: string, cssBaseUrl: string): CssAnalysisResult {
  // ...
  try {
    const root = postcss.parse(cssContent);  // Парсит каждый раз
    
    root.walkAtRules('import', (rule) => { ... });
    root.walkAtRules('font-face', (rule) => { ... });
    root.walkDecls((decl) => { ... });
```

**Проблема:** PostCSS parse — дорогостоящая операция.

**Решение:** Кэширование или использование более быстрого парсера для простых случаев:
```typescript
// Быстрая проверка на наличие url() перед полным парсингом
if (!cssContent.includes('url(') && !cssContent.includes('@import')) {
  return { assetUrls: [], importUrls: [] };
}

// Полный parse только если есть что извлекать
const root = postcss.parse(cssContent);
```

---

## Рекомендации по приоритетам

### Высокий приоритет (быстрые победы)

| # | Проблема | Сложность | Эффект |
|---|----------|-----------|--------|
| 1 | Параллельные `extractAssets` | Низкая | Высокий |
| 4 | Увеличение `maxConcurrency` | Низкая | Высокий |
| 7 | Параллельные CSS files rewrite | Низкая | Средний |
| 14 | Общая функция `resolveUrl` | Низкая | Низкий |

### Средний приоритет

| # | Проблема | Сложность | Эффект |
|---|----------|-----------|--------|
| 2 | HTTP-кэширование (ETag) | Средняя | Высокий |
| 3 | Connection pooling | Средняя | Средний |
| 5-6 | Ограничение `Promise.all` | Средняя | Средний |
| 10-11 | Очистка памяти | Средняя | Средний |

### Низкий приоритет (долгосрочные улучшения)

| # | Проблема | Сложность | Эффект |
|---|----------|-----------|--------|
| 8 | Streaming для больших файлов | Средняя | Низкий |
| 9 | Glob вместо рекурсии | Низкая | Низкий |
| 12-13 | Кэширование regex/patterns | Низкая | Низкий |
| 15 | Оптимизация CSS parsing | Средняя | Низкий |

---

## Зависимости и пайплайн

### Влияние на TypeScript Pipeline

Все рекомендуемые изменения совместимы с текущим пайплайном:

```
tsc → tsc-alias → dist/
```

#### Новые зависимости (опционально)

| Пакет | Назначение | Влияние |
|-------|------------|---------|
| `p-limit` | Ограничение конкурентности | +2KB |
| `undici` | HTTP connection pooling | +100KB |
| `fast-glob` | Быстрый поиск файлов | +50KB |

#### Интеграция

```typescript
// package.json - добавляем опциональные зависимости
{
  "dependencies": {
    "p-limit": "^6.0.0",      // Для throttling
    // undici уже встроен в Node.js 18+
  },
  "optionalDependencies": {
    "fast-glob": "^3.3.0"     // Для быстрого поиска
  }
}
```

### Проверка пайплайна

После внесения изменений:

```bash
# 1. Проверка TypeScript
npx tsc --noEmit

# 2. Сборка
npm run build

# 3. Тесты (если есть)
npm test
```

---

## Заключение

Основные направления оптимизации:

1. **Параллелизация** — последовательные операции → `Promise.all` с throttling
2. **Кэширование** — HTTP conditional requests + in-memory кэш regex
3. **Memory management** — очистка Buffer'ов после использования
4. **Connection pooling** — переиспользование TCP-соединений

**Потенциальное ускорение:** 30-50% для типичных сайтов с множеством ассетов.

---

*Документ сгенерирован автоматически на основе анализа кодовой базы.*
