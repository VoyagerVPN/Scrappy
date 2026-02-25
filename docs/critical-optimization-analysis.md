# Critical Optimization Analysis: Srappy Web Scraper

## Executive Summary

На основе глубокого анализа кодовой базы Srappy, исследования эталонных практик (Crawlee, Playwright, undici) и сравнения с production-ready системами архивирования, данный документ представляет **критическую оценку предложенных оптимизаций**, выявляет **premature optimizations** и предлагает **приоритизированную дорожную карту**.

**Ключевой инсайт:** Не все оптимизации одинаково полезны. Некоторые предложенные изменения являются **premature optimization** и могут усложнить код без значимого выигрыша. Другие — **критически важны** для production stability.

---

## 1. Critical Assessment of Proposed Optimizations

### 1.1 Legend

| Статус | Обозначение | Значение |
|--------|-------------|----------|
| ✅ **Must Implement** | Высокий приоритет | Критический дефект или easy win |
| ⚠️ **Consider Carefully** | Средний приоритет | Trade-offs требуют анализа |
| ❌ **Premature Optimization** | Низкий приоритет | Сложность > выгоды |
| 🚫 **Not Recommended** | Избегать | Может навредить |

---

### 1.2 Optimization #1: Parallel DOM Operations in PageHandler

**Предложение:** Заменить последовательные вызовы `extractBySelector` на `Promise.all`.

```typescript
// Текущий код (последовательный)
const cssAssets = await this.extractBySelector(page, ASSET_SELECTORS.css, 'href', baseUrl);
const jsAssets = await this.extractBySelector(page, ASSET_SELECTORS.js, 'src', baseUrl);
// ... 5 вызовов

// Предложенное решение (параллельный)
const [cssAssets, jsAssets, jsModuleAssets, imageAssets, faviconAssets] = 
  await Promise.all([...]);
```

**Критический анализ:**

| Аспект | Оценка |
|--------|--------|
| **Теоретический выигрыш** | 20-40% |
| **Практический выигрыш** | 5-15% |
| **Риски** | Race conditions в Playwright |
| **Сложность** | Низкая |

**Проблема:** Playwright's `page.locator()` не thread-safe в полном смысле. Параллельные DOM queries могут:
1. **Interleave execution** — один query может повлиять на состояние страницы для другого
2. **CDP overhead** — каждый вызов — это round-trip к браузеру, но они уже async

**Эталонная практика (Crawlee):**
```typescript
// Crawlee использует последовательный подход в своих примерах
// Потому что DOM state может меняться между вызовами
```

**Вердикт:** ⚠️ **Consider Carefully**

**Рекомендация:** 
- Реализовать, но с **graceful fallback** на последовательный режим
- Добавить флаг конфигурации: `parallelDomExtraction: boolean`
- Тестировать на SPA с динамическим контентом

---

### 1.3 Optimization #2: HTTP Caching (ETag/If-Modified-Since)

**Предложение:** Добавить поддержку HTTP conditional requests.

```typescript
const headers: Record<string, string> = {};
if (cacheMeta?.etag) headers['If-None-Match'] = cacheMeta.etag;
if (cacheMeta?.lastModified) headers['If-Modified-Since'] = cacheMeta.lastModified;
```

**Критический анализ:**

| Аспект | Оценка |
|--------|--------|
| **Теоретический выигрыш** | 70-90% для incremental crawls |
| **Практический выигрыш** | Высокий |
| **Риски** | Низкие |
| **Сложность** | Средняя |

**Проблемы, не упомянутые в оригинале:**

1. **Cache invalidation complexity:**
   ```typescript
   // Когда инвалидировать кэш?
   // - HTML изменился → все ассеты могли измениться
   // - CSS изменился → вложенные шрифты/картинки могли измениться
   // - JS изменился → WebGL модели могли измениться
   ```

2. **Storage overhead:**
   ```typescript
   // Для каждого URL нужно хранить:
   interface CacheEntry {
     url: string;
     etag: string | null;
     lastModified: string | null;
     localPath: string;
     size: number;
     timestamp: number;
     dependencies: string[];  // Для инвалидации!
   }
   ```

3. **CDN behavior:**
   - Многие CDN (CloudFront, Cloudflare) игнорируют `If-Modified-Since` для статики
   - `ETag` может меняться при каждом деплое даже если контент не изменился

**Эталонная практика (HTTrack):**
```bash
# HTTrack использует собственный кэш с контролем целостности
# Проверяет не только ETag, но и content-length, last-modified
httrack --cache --update
```

**Вердикт:** ✅ **Must Implement** (с оговорками)

**Рекомендация:**
- Реализовать **content-based caching** вместо ETag-only
- Использовать `basename:size` fingerprint как primary key
- Добавить `Cache-Control: max-age` анализ
- Инвалидировать кэш при изменении parent ресурса

---

### 1.4 Optimization #3: Connection Pooling with undici

**Предложение:** Заменить native `fetch` на `undici` с connection pooling.

```typescript
import { Pool } from 'undici';
const pools = new Map<string, Pool>();
```

**Критический анализ:**

| Аспект | Оценка |
|--------|--------|
| **Теоретический выигрыш** | 30-50% latency reduction |
| **Практический выигрыш** | 10-20% |
| **Риски** | Совместимость, debugging |
| **Сложность** | Средняя |

**Ключевой инсайт из исследования:**

```
Benchmarks: undici vs http vs axios
- Requests/sec: 18,000 (undici) vs 3,200 (http) vs 2,800 (axios)
- Latency (p99): 85ms (undici) vs 450ms (http) vs 600ms (axios)
- Memory Usage: 45MB (undici) vs 120MB (http) vs 150MB (axios)
```

**Но есть нюансы:**

1. **Node.js 18+ уже использует undici для `fetch()`**:
   ```typescript
   // В Node.js 18+ global fetch = undici fetch
   // Но без кастомного pooling!
   ```

2. **Playwright использует свой HTTP stack**:
   ```typescript
   // page.route() использует Chromium's network stack
   // Не Node.js fetch!
   ```

3. **AssetDownloader использует fetch** — здесь undici даст выигрыш

**Эталонная практика (undici docs):**
```typescript
// Рекомендуемый подход — Pool per origin
const pool = new Pool('https://example.com', {
  connections: 100,  // Max concurrent
  keepAliveTimeout: 30000,
  keepAliveMaxTimeout: 60000,
});
```

**Вердикт:** ⚠️ **Consider Carefully**

**Рекомендация:**
- **Не заменять** global fetch (может сломать другие части)
- Создать **opt-in** undici integration для AssetDownloader
- Использовать только для high-volume asset downloading

---

### 1.5 Optimization #4: Increase maxConcurrency

**Предложение:** Увеличить `maxConcurrency` с 2 до 6.

```typescript
// Текущее
maxConcurrency: 2

// Предложенное
maxConcurrency: 6
```

**Критический анализ:**

| Аспект | Оценка |
|--------|--------|
| **Теоретический выигрыш** | 3x throughput |
| **Практический выигрыш** | Зависит от target site |
| **Риски** | Rate limiting, IP ban |
| **Сложность** | Низкая |

**Эталонная практика (Crawlee docs):**

```typescript
// Crawlee AutoScaledPool — рекомендуемый подход
const crawler = new CheerioCrawler({
  minConcurrency: 1,        // Start conservative
  desiredConcurrency: 5,    // Initial target
  maxConcurrency: 15,       // Hard limit
  maxRequestsPerMinute: 250, // Rate limiting
});
```

**Ключевой инсайт:** Crawlee уже имеет **AutoScaledPool** который:
- Автоматически масштабирует concurrency на основе CPU/memory
- Уменьшает при ошибках 429/503
- Увеличивает при стабильной работе

**Проблема с фиксированным maxConcurrency:**
```typescript
// При maxConcurrency: 6 на слабом сервере:
// - 6 параллельных page.goto() → высокая нагрузка на CPU
// - Каждая страница загружает ресурсы → ещё больше нагрузки
// → Всё замедляется из-за resource contention
```

**Вердикт:** 🚫 **Not Recommended** (в текущем виде)

**Рекомендация:**
- **Не менять** фиксированное значение
- Вместо этого использовать **Crawlee's AutoScaledPool**
- Добавить конфигурацию autoscaled pool:

```typescript
autoscaledPoolOptions: {
  desiredConcurrency: 3,
  maxConcurrency: 10,
  scaleUpStepRatio: 0.1,
  scaleDownStepRatio: 0.2,
  autoscaleIntervalSecs: 10,
}
```

---

### 1.6 Optimization #5: Limit Promise.all with p-limit

**Предложение:** Ограничить параллельные загрузки ассетов.

```typescript
import pLimit from 'p-limit';
const limit = pLimit(10);

const promises = urls.map(url => 
  limit(() => this.assetRegistry.register(url))
);
```

**Критический анализ:**

| Аспект | Оценка |
|--------|--------|
| **Теоретический выигрыш** | Предотвращает rate limiting |
| **Практический выигрыш** | Высокий |
| **Риски** | Низкие |
| **Сложность** | Низкая |

**Эталонная практика (p-limit docs):**

```typescript
// p-limit — правильный инструмент для этой задачи
// vs p-queue: p-limit проще, меньше overhead

import pLimit from 'p-limit';

// Для asset downloading — оптимальное значение 5-10
const downloadLimit = pLimit(8);

// Для CPU-bound задач (CSS parsing) — меньше
const parseLimit = pLimit(4);
```

**Важный нюанс:**
```typescript
// Неправильно — создаём limiter для каждого вызова!
async function processAssets(urls: string[]) {
  const limit = pLimit(10);  // ❌ Новый limiter каждый раз
  return Promise.all(urls.map(url => limit(() => download(url))));
}

// Правильно — один limiter на весь процесс
const downloadLimit = pLimit(10);  // ✅ Module-level

async function processAssets(urls: string[]) {
  return Promise.all(urls.map(url => downloadLimit(() => download(url))));
}
```

**Вердикт:** ✅ **Must Implement**

**Рекомендация:**
- Использовать **module-level limiters**
- Разные limiters для разных типов операций:
  - Asset download: 8-10 concurrent
  - CSS parsing: 4 concurrent (CPU-bound)
  - File I/O: 6 concurrent

---

### 1.7 Optimization #6: Streaming for Large Files

**Предложение:** Использовать streams для файлов > 10MB.

```typescript
if (contentLength > 10_000_000) {
  await pipeline(response.body, createWriteStream(localPath));
  return { success: true, streamed: true };
}
```

**Критический анализ:**

| Аспект | Оценка |
|--------|--------|
| **Теоретический выигрыш** | Предотвращает OOM |
| **Практический выигрыш** | Критичен для видео/больших файлов |
| **Риски** | Низкие |
| **Сложность** | Низкая |

**Проблемы, не учтённые:**

1. **Progress tracking:**
   ```typescript
   // При streaming нельзя просто получить buffer.length
   // Нужно отслеживать progress
   let downloaded = 0;
   response.body.on('data', chunk => {
     downloaded += chunk.length;
     this.emit('progress', { url, downloaded, total: contentLength });
   });
   ```

2. **Retry logic:**
   ```typescript
   // При streaming retry сложнее — нужно докачивать
   // Использовать Range requests?
   ```

3. **Deduplication:**
   ```typescript
   // Для fingerprint нужен размер файла
   // При streaming размер известен только в конце
   ```

**Эталонная практика (Node.js streams):**
```typescript
import { createWriteStream } from 'fs';
import { pipeline } from 'stream/promises';
import { createHash } from 'crypto';

async function downloadWithStreaming(url: string, localPath: string) {
  const response = await fetch(url);
  const hash = createHash('md5');
  
  await pipeline(
    response.body!,
    hash,  // Вычисляем hash на лету
    createWriteStream(localPath)
  );
  
  return { fingerprint: hash.digest('hex') };
}
```

**Вердикт:** ✅ **Must Implement**

**Рекомендация:**
- Порог: 5MB (не 10MB)
- Использовать `pipeline()` с `stream/promises`
- Вычислять hash во время streaming для deduplication

---

### 1.8 Optimization #7: Memory Cleanup in CdpNetworkCapture

**Предложение:** Очищать Buffer'ы после использования.

```typescript
getPendingUrls(): string[] {
  const urls = Array.from(this.pendingUrls);
  
  // Очищаем body после извлечения URL
  this.resources.forEach((resource, url) => {
    if (!this.pendingUrls.has(url)) {
      resource.body = undefined;  // Освобождаем память
    }
  });
  
  return urls;
}
```

**Критический анализ:**

| Аспект | Оценка |
|--------|--------|
| **Теоретический выигрыш** | Предотвращает OOM на больших сайтах |
| **Практический выигрыш** | Высокий |
| **Риски** | Низкие |
| **Сложность** | Низкая |

**Ключевой инсайт из исследования:**
```
Node.js memory optimization:
- V8 garbage collector работает лучше с меньшими объектами
- Buffer pooling уменьшает GC pressure на ~40%
- WeakMap/WeakSet для кэширования
```

**Проблема с предложенным решением:**
```typescript
// Установка в undefined не гарантирует немедленное освобождение
resource.body = undefined;  // GC может отложить очистку

// Лучше: явное удаление
this.resources.delete(url);  // ✅ Полное удаление записи
```

**Вердикт:** ✅ **Must Implement** (с улучшением)

**Рекомендация:**
```typescript
// Улучшенная версия
flushAndClear(): CapturedResource[] {
  const resources = Array.from(this.resources.values());
  
  // Полная очистка
  this.resources.clear();
  this.pendingUrls.clear();
  
  return resources;
}
```

---

### 1.9 Optimization #8: Regex Caching in JsAnalyzer

**Предложение:** Использовать статические regex вместо создания при каждом вызове.

```typescript
// Было
const pattern = new RegExp('...', 'g');  // Каждый вызов

// Стало
private static readonly PATTERN = /.../g;  // Один раз
```

**Критический анализ:**

| Аспект | Оценка |
|--------|--------|
| **Теоретический выигрыш** | Микро-оптимизация |
| **Практический выигрыш** | < 1% |
| **Риски** | Низкие |
| **Сложность** | Низкая |

**Ключевой инсайт:**
```
V8 оптимизирует regex создание:
- Literal regex (/.../) — компилируется один раз при загрузке
- new RegExp('...') — компилируется при каждом выполнении

Но: для скрапера разница несущественна по сравнению с I/O
```

**Проблема со статическими regex с флагом `g`:**
```typescript
private static readonly PATTERN = /url\(['"]?([^'"\)]+)['"]?\)/g;

// Флаг 'g' сохраняет lastIndex!
const match1 = 'url(a)'.match(JsAnalyzer.PATTERN);  // ['url(a)']
const match2 = 'url(b)'.match(JsAnalyzer.PATTERN);  // null! (lastIndex !== 0)

// Решение: не использовать 'g' или сбрасывать lastIndex
```

**Вердикт:** ❌ **Premature Optimization**

**Рекомендация:**
- Не тратить время на эту оптимизацию
- Если делать — использовать `RegExp` без флага `g` или сбрасывать `lastIndex`
- Фокус на более важных оптимизациях

---

### 1.10 Optimization #9: Fast-glob вместо рекурсии

**Предложение:** Заменить рекурсивный `findCssFiles` на `fast-glob`.

```typescript
// Было
private async findCssFiles(dir: string): Promise<string[]> {
  // Рекурсивный обход
}

// Стало
import { glob } from 'glob';
return glob('**/*.css', { cwd: dir, absolute: true });
```

**Критический анализ:**

| Аспект | Оценка |
|--------|--------|
| **Теоретический выигрыш** | Упрощение кода |
| **Практический выигрыш** | Незначительный |
| **Риски** | Новая зависимость |
| **Сложность** | Низкая |

**Сравнение производительности:**
```
Для типичного сайта:
- Рекурсивный обход: ~50 CSS файлов
- fast-glob: немного быстрее за счёт parallel stat
- Разница: < 10ms
```

**Эталонная практика:**
```typescript
// Node.js 20+ имеет fs.glob (experimental)
import { glob } from 'node:fs/promises';

// Или использовать glob без доп. зависимостей
import { glob } from 'glob';  // Уже используется многими проектами
```

**Вердикт:** ⚠️ **Consider Carefully**

**Рекомендация:**
- Использовать только если `glob` уже есть в зависимостях
- Иначе — текущий код достаточно хорош
- Не добавлять зависимость ради микро-оптимизации

---

### 1.11 Optimization #10: Deduplication of resolveUrl

**Предложение:** Вынести `resolveUrl` в общую утилиту.

```typescript
// src/core/utils/url.ts
export function resolveUrl(url: string, baseUrl: string): string | null {
  // Общая реализация
}
```

**Критический анализ:**

| Аспект | Оценка |
|--------|--------|
| **Теоретический выигрыш** | DRY principle |
| **Практический выигрыш** | Упрощение maintenance |
| **Риски** | Низкие |
| **Сложность** | Низкая |

**Вердикт:** ✅ **Must Implement**

**Рекомендация:**
- Это **code quality improvement**, не performance optimization
- Реализовать как рефакторинг
- Добавить unit tests для `resolveUrl`

---

## 2. Hidden Bottlenecks (Не упомянутые в оригинале)

### 2.1 Playwright Context Per Page

**Проблема:**
```typescript
// Crawlee создаёт новый context для каждой страницы
// Это тяжелая операция!
```

**Влияние:**
- Создание context: ~100-200ms
- Создание page: ~50ms
- Для 1000 страниц: +150s overhead!

**Решение:**
```typescript
// Переиспользовать context
const context = await browser.newContext();

for (const url of urls) {
  const page = await context.newPage();  // Быстрее чем newContext
  // ... processing ...
  await page.close();  // Не закрывать context!
}
```

**Вердикт:** ✅ **Critical for large crawls**

---

### 2.2 Screenshot on Every Error

**Проблема:**
```typescript
// Если включены скриншоты при ошибках
// Каждый скриншот: ~500KB-2MB
// 100 ошибок → 100-200MB
```

**Решение:**
```typescript
// Лимит на скриншоты
const MAX_SCREENSHOTS = 10;
if (screenshotCount < MAX_SCREENSHOTS) {
  await page.screenshot({ path: `error-${screenshotCount}.png` });
  screenshotCount++;
}
```

---

### 2.3 JSON.parse in ResourceInterceptor

**Проблема:**
```typescript
// Для каждого JSON response — полный parse
// Даже если там нет URL!
```

**Решение:**
```typescript
// Быстрая проверка перед parse
if (!responseText.includes('http') && !responseText.includes('//')) {
  return;  // Нет потенциальных URL
}

// Или regex first
const urlMatches = responseText.match(URL_PATTERN);
if (!urlMatches) return;
```

---

## 3. Prioritized Implementation Roadmap

### Phase 1: Critical Fixes (Week 1)

| # | Optimization | Приоритет | Ожидаемый эффект |
|---|--------------|-----------|------------------|
| 1 | **p-limit для asset downloads** | P0 | Предотвращает rate limiting, OOM |
| 2 | **Memory cleanup в CdpNetworkCapture** | P0 | Предотвращает OOM на больших сайтах |
| 3 | **Streaming для файлов > 5MB** | P0 | Предотвращает OOM для видео |
| 4 | **HTTP caching (content-based)** | P0 | 70-90% экономия для incremental |

### Phase 2: Performance Improvements (Week 2-3)

| # | Optimization | Приоритет | Ожидаемый эффект |
|---|--------------|-----------|------------------|
| 5 | **Crawlee AutoScaledPool** | P1 | Адаптивная concurrency |
| 6 | **Context reuse** | P1 | -150s для 1000 страниц |
| 7 | **Parallel DOM extraction** | P1 | 5-15% ускорение |
| 8 | **Deduplicate resolveUrl** | P1 | Code quality |

### Phase 3: Nice to Have (Week 4+)

| # | Optimization | Приоритет | Ожидаемый эффект |
|---|--------------|-----------|------------------|
| 9 | undici integration | P2 | 10-20% latency |
| 10 | fast-glob | P2 | Code simplification |
| 11 | Regex caching | P3 | <1% (skip) |

---

## 4. Anti-Patterns to Avoid

### 4.1 ❌ Premature Abstraction

```typescript
// Не делать так — слишком абстрактно
class OptimizedConcurrentAssetDownloaderWithPoolingAndCaching {
  // 500 строк кода для простой задачи
}

// ✅ Простое решение
const downloadLimit = pLimit(8);
const download = (url: string) => downloadLimit(() => fetch(url));
```

### 4.2 ❌ Over-Engineering

```typescript
// Не нужен сложный cache invalidation
// Простое решение: fingerprint-based
const fingerprint = `${basename}:${size}`;
if (this.cache.has(fingerprint)) return this.cache.get(fingerprint);
```

### 4.3 ❌ Micro-Optimizations

```typescript
// Не тратить время на это
const arr = [];
for (let i = 0; i < 100; i++) arr.push(i);  // vs new Array(100)

// Разница: наносекунды vs читаемость
```

---

## 5. Measurement Strategy

### 5.1 Key Metrics

```typescript
interface CrawlMetrics {
  // Performance
  pagesPerMinute: number;
  assetsPerMinute: number;
  averagePageProcessingTime: number;
  
  // Resource usage
  peakMemoryMB: number;
  averageCpuPercent: number;
  networkThroughputMbps: number;
  
  // Efficiency
  cacheHitRate: number;
  deduplicationRatio: number;
  retryRate: number;
}
```

### 5.2 Benchmarking

```bash
# Базовый бенчмарк
npm run benchmark -- --url https://example.com --depth 2

# Сравнение до/после оптимизации
npm run benchmark:compare -- --before baseline.json --after optimized.json
```

---

## 6. Conclusion

### Key Takeaways

1. **Не все оптимизации одинаково полезны** — фокус на P0 и P1
2. **Измеряйте перед оптимизацией** — профилируйте реальные bottleneck'и
3. **Простота > сложность** — предпочитайте readable code микро-оптимизациям
4. **Crawlee уже оптимизирован** — используйте встроенные механизмы

### Recommended Reading

- [Crawlee Scaling Guide](https://crawlee.dev/js/docs/guides/scaling-crawlers)
- [undici Performance](https://undici.nodejs.org/#/?id=performance)
- [Node.js Memory Best Practices](https://nodejs.org/en/docs/guides/dont-block-the-event-loop/)

---

*Document Version: 1.0*
*Analysis Date: 2026-02-19*
*Based on: OPTIMIZATION_ANALYSIS.md + Web Research*
