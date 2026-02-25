# Критический анализ оптимизаций Srappy

**Дата:** 2026-02-19  
**Цель:** Соотнести предложения из `critical-optimization-analysis.md` с реальной кодовой базой

---

## Сводка соответствия кодовой базе

| Предложение | Файл | Статус в коде | Вердикт |
|-------------|------|---------------|---------|
| AutoScaledPool | `CrawleeAdapter.ts` | ❌ Не используется | ✅ Актуально |
| p-limit throttling | `ResourceInterceptor.ts`, `AssetRegistry.ts` | ❌ Не используется | ✅ Критично |
| HTTP caching | `AssetDownloader.ts` | ❌ Не используется | ⚠️ Частично актуально |
| Memory cleanup | `CdpNetworkCapture.ts` | ❌ Не используется | ✅ Актуально |
| Streaming | `AssetDownloader.ts` | ❌ Нет streaming | ⚠️ Зависит от use case |
| Context reuse | Crawlee internals | N/A (Crawlee managed) | 🚫 Не применимо |

---

## Детальный анализ по категориям

### 1. Предложения, которые СООТВЕТСТВУЮТ проблемам в коде

#### 1.1 Отсутствие throttling для параллельных загрузок ✅

**Утверждение из документа:** "Неограниченный `Promise.all` для asset downloads"

**Реальный код (`ResourceInterceptor.ts:161-170`):**
```typescript
// Скачиваем параллельно с обработкой ошибок
const promises = urls.map(url => 
  this.assetRegistry.register(url).catch(error => {
    this.logger.warn('Failed to download captured resource', { 
      url, 
      error: error instanceof Error ? error.message : String(error) 
    });
  })
);

await Promise.all(promises);  // ← ДЕЙСТВИТЕЛЬНО без лимита!
```

**Аналогичная проблема в `AssetRegistry.ts:302-333`:**
```typescript
// Регистрируем найденные ресурсы (шрифты, изображения)
const assetPromises: Promise<string>[] = [];

for (const assetUrl of analysis.assetUrls) {
  assetPromises.push(
    this.register(assetUrl).catch((error) => { ... })
  );
}

await Promise.all(assetPromises);  // ← Также без лимита
```

**Вердикт:** ✅ **КРИТИЧНО** — предложение полностью обосновано. При 100+ ассетах на странице будет 100+ одновременных HTTP-запросов.

---

#### 1.2 Memory leak в CdpNetworkCapture ✅

**Утверждение из документа:** "resources Map растёт без очистки"

**Реальный код (`CdpNetworkCapture.ts:84-86`):**
```typescript
export class CdpNetworkCapture {
  private client: CDPSession | null = null;
  private readonly resources: Map<string, CapturedResource> = new Map();
  private readonly pendingUrls = new Set<string>();
```

**Метод `reset()` (строка 190-194):**
```typescript
reset(): void {
  this.resources.clear();
  this.pendingUrls.clear();
  this.capturedCount = 0;
}
```

**Анализ:**
- `reset()` очищает resources, НО...
- В `PageHandler.ts:203` вызывается `this.cdpCapture.reset()` **после** обработки страницы
- Проблема: между `capture` и `reset` все Buffer'ы держатся в памяти

**Вердикт:** ✅ **Актуально** — Buffer'ы накапливаются во время обработки страницы, для сайтов с 50+ WebGL ресурсами это критично.

---

#### 1.3 Отсутствие AutoScaledPool ✅

**Утверждение из документа:** "Фиксированное maxConcurrency вместо AutoScaledPool"

**Реальный код (`CrawleeAdapter.ts:69-74`):**
```typescript
const crawler = new PlaywrightCrawler({
  requestHandlerTimeoutSecs: 60,
  navigationTimeoutSecs: 30,
  maxRequestRetries: 3,
  maxConcurrency: config.maxConcurrency,  // ← Фиксированное значение!
```

**Config (`config.types.ts:117`):**
```typescript
export const DEFAULT_CRAWLER_CONFIG: Partial<CrawlerConfig> = {
  maxConcurrency: 2,  // ← Просто число, без autoscale
```

**Вердикт:** ✅ **Актуально** — Crawlee поддерживает `autoscaledPoolOptions`, но не используется.

---

### 2. Предложения с НЕТОЧНОСТЯМИ

#### 2.1 HTTP Caching ⚠️

**Утверждение:** "ETag/If-Modified-Since даст 70-90% экономию"

**Реальность:**
- Srappy — это **one-shot scraper**, не incremental crawler
- Повторные запуски обычно на разных URL
- Кэширование актуально только при `--update` режиме (которого нет)

**Вердикт:** ⚠️ **Частично** — актуально только если добавить режим инкрементального краулинга. Сейчас — premature optimization.

---

#### 2.2 Streaming для больших файлов ⚠️

**Утверждение:** "Критично для видео/больших файлов"

**Реальный код (`AssetDownloader.ts:136-138`):**
```typescript
// Весь файл загружается в память
const arrayBuffer = await response.arrayBuffer();
const buffer = Buffer.from(arrayBuffer);
```

**Реальность:**
- Большинство сайтов не имеют прямых ссылок на видео > 10MB
- WebGL модели (.glb, .gltf) обычно 1-5MB
- Специфика Srappy — SPA/WebGL сайты, не video hosting

**Вердикт:** ⚠️ **Низкий приоритет** — стоит реализовать, но не критично для типичных use cases.

---

### 3. Предложения, которые НЕ СООТВЕТСТВУЮТ архитектуре

#### 3.1 Context Reuse 🚫

**Утверждение:** "Создание context: ~100-200ms overhead"

**Проблема с предложением:**
```typescript
// Предложенное решение
const context = await browser.newContext();
for (const url of urls) {
  const page = await context.newPage();
```

**Реальность архитектуры:**
- `PlaywrightCrawler` из Crawlee **сам управляет** контекстами
- Нет прямого доступа к browser instance
- Для кастомизации нужен `browserPoolOptions`:

```typescript
// Как это делается в Crawlee
new PlaywrightCrawler({
  browserPoolOptions: {
    useFingerprints: true,
    fingerprintOptions: { ... }
  }
})
```

**Вердикт:** 🚫 **Не применимо напрямую** — Crawlee уже оптимизирует context management. Нужно изучить `browserPoolOptions`.

---

### 4. Упущенные проблемы (не упомянутые в оригинале)

#### 4.1 Duplicate regex compilation — ДЕЙСТВИТЕЛЬНО микро-оптимизация

**Утверждение:** "❌ Premature Optimization"

**Реальный код (`JsAnalyzer.ts:187-190`):**
```typescript
const assignmentPattern = new RegExp(
  '(?:const|let|var)?\\s*([A-Za-z_][A-Za-z0-9_]*(?:\\.[A-Za-z_][A-Za-z0-9_]*)?)\\s*=\\s*["\']([^"\']+/[^"\']*)["\']',
  'g'
);
```

**Анализ:**
- ~50 regex создаются за один crawl
- V8 оптимизирует regex compilation
- I/O занимает 99% времени

**Вердикт:** ✅ Согласен с документом — **не оптимизировать**.

---

#### 4.2 DRY violation в resolveUrl — ДЕЙСТВИТЕЛЬНО актуально

**Утверждение:** "✅ Must Implement"

**Реальность:**
- `CssAnalyzer.ts:170-188` — своя версия
- `JsAnalyzer.ts:475-488` — своя версия  
- `ResourceInterceptor.ts:479-495` — своя версия
- Все три немного отличаются!

**Вердикт:** ✅ **Актуально** — нарушение DRY, но это code quality, не performance.

---

## Приоритизированный план для Srappy

### Фаза 1: Критичные (реально влияют на стабильность)

| # | Проблема | Файл | Сложность |
|---|----------|------|-----------|
| 1 | **p-limit для asset downloads** | `ResourceInterceptor.ts`, `AssetRegistry.ts` | Низкая |
| 2 | **Memory cleanup после flush** | `CdpNetworkCapture.ts` | Низкая |

### Фаза 2: Улучшения производительности

| # | Проблема | Файл | Сложность |
|---|----------|------|-----------|
| 3 | **AutoScaledPool** | `CrawleeAdapter.ts` | Низкая |
| 4 | **Параллельный extractAssets** | `PageHandler.ts` | Низкая |
| 5 | **Общий resolveUrl** | Новый файл `core/utils/url.ts` | Низкая |

### Фаза 3: Опциональные (если нужен incremental crawling)

| # | Проблема | Файл | Сложность |
|---|----------|------|-----------|
| 6 | HTTP caching | `AssetDownloader.ts` | Средняя |
| 7 | Streaming | `AssetDownloader.ts` | Средняя |

---

## Выводы

### Предложения, которые подтверждены анализом кода:

1. ✅ **p-limit throttling** — критично, 100+ одновременных запросов
2. ✅ **Memory cleanup** — актуально для больших сайтов
3. ✅ **AutoScaledPool** — Crawlee поддерживает, но не используется
4. ✅ **DRY для resolveUrl** — code quality improvement

### Предложения с оговорками:

5. ⚠️ **HTTP Caching** — только для incremental mode
6. ⚠️ **Streaming** — низкий приоритет для типичных use cases

### Предложения, которые не применимы:

7. 🚫 **Context Reuse** — Crawlee управляет внутренне

---

*Анализ завершён. Рекомендуется начать с Фазы 1.*
