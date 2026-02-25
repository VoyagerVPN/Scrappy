# КОРНЕВОЙ АНАЛИЗ: Lusion Preloader Problem

## Краткое резюме

**Главная проблема:** JS файл `hoisted.81170750.js` содержит URL-пути к ассетам, которые не были переписаны.

```javascript
// В JS файле:
loadTexture("/assets/textures/smaa-search.png")
loadModel("/assets/models/home/cross.buf")

// Но файлы находятся по другим путям:
// assets/assets/textures/smaa-search.png  (дублирование assets/)
// _external/lusion.dev/assets/models/home/cross.buf  (external домен)
```

---

## Архитектурная проблема

### Текущий пайплайн AssetRegistry

```typescript
// AssetRegistry.ts:333
private async processJsContent(result, jsUrl) {
  const analysis = this.jsAnalyzer.analyze(jsContent, jsUrl);
  
  // ✅ Анализирует JS
  // ✅ Находит URL
  // ✅ Регистрирует их для скачивания
  
  // ❌ НО НЕ ПЕРЕПИСЫВАЕТ JS ФАЙЛ!
}
```

### Сравнение с CSS пайплайном

```typescript
// Для CSS:
CssAnalyzer → найти url() → скачать → CssRewriter → сохранить

// Для JS (текущий):
JsAnalyzer → найти URL → скачать → ❌ НЕТ REWRITER → сохранить оригинал
```

---

## Что упущено

### 1. JsRewriter не интегрирован в AssetRegistry

**JsRewriter существует** (`src/assets/JsRewriter.ts`), но:
- Не передаётся в AssetRegistry
- Не вызывается в `processJsContent`

### 2. AssetUrlRegistry синхронизирован, но не используется

```typescript
// AssetRegistry.ts:216
private registerInUrlRegistry(absoluteUrl, originalValue, localPath) {
  if (this.assetUrlRegistry) {
    this.assetUrlRegistry.register({...});
  }
}
```

Registry заполняется, но JsRewriter не использует его при сохранении JS.

### 3. Dynamic URL не обнаруживаются

```javascript
// Эти паттерны JsAnalyzer находит:
"/assets/models/hero.buf"
"https://cdn.com/image.png"

// Но эти НЕТ:
`/assets/${name}.buf`           // Template literal
settings.TEXTURE_PATH + "x.png" // Concatenation
fetch(`/api/data?id=${id}`)     // Dynamic fetch
```

---

## 404 ошибки - детальный анализ

### /assets/audios/*.ogg (5 файлов)

**Причина:** Аудио файлы загружаются через Web Audio API:
```javascript
const audio = new Audio("/assets/audios/generic.ogg");
// или
fetch("/assets/audios/generic.ogg").then(r => r.arrayBuffer());
```

**Проблема:**
1. ResourceInterceptor не перехватывает `new Audio()`
2. Fetch/XHR interception добавлен, но только для JSON
3. .ogg файлы не скачались вообще

**Решение:** Расширить fetch interception для всех типов контента.

### /assets/textures/smaa-*.png (3 файла)

**Причина:** Путь в JS = `/assets/textures/smaa-search.png`
Фактический путь = `assets/assets/textures/smaa-search.png`

**Проблема:** Дублирование `assets/` в AssetPathResolver.

**Решение:** Исправить резолвинг путей или добавить JsRewriter.

### /assets/models/home/cross.buf

**Причина:** Модель загружается с lusion.dev, сохранена в `_external/`.

**Проблема:** JS содержит `/assets/models/home/cross.buf`, а файл в `_external/lusion.dev/...`.

**Решение:** JsRewriter должен заменить путь на `_external/...`.

### /assets/projects/*/*.webp (14 файлов)

**Причина:** Превью проектов. Загружаются динамически при рендеринге.

**Проблема:** 
1. URL генерируются динамически в JS
2. Не были перехвачены при краулинге

**Решение:**
1. ServiceWorker для runtime rerouting
2. Или предотвратить загрузку превью на offline версии

---

## План исправления

### Immediate Fix (1-2 часа)

1. **Добавить JsRewriter в AssetRegistry:**

```typescript
// AssetRegistry constructor
constructor(
  // ... existing params
  private readonly jsRewriter: JsRewriter,
) {}

// processJsContent
private async processJsContent(result, jsUrl) {
  const jsContent = result.buffer.toString('utf8');
  const analysis = this.jsAnalyzer.analyze(jsContent, jsUrl);
  
  // Скачать ассеты
  for (const assetUrl of analysis.assetUrls) {
    await this.register(assetUrl);
  }
  
  // ← NEW: Переписать JS
  const rewritten = this.jsRewriter.rewriteInline(jsContent, jsUrl);
  result.buffer = Buffer.from(rewritten);
}
```

2. **Обновить DI container:**

```typescript
// container.ts
const jsRewriter = new JsRewriter(assetUrlRegistry, logger, outputDir);

const assetRegistry = new AssetRegistry(
  downloader,
  pathResolver,
  outputWriter,
  logger,
  baseUrl,
  cssAnalyzer,
  jsAnalyzer,
  assetUrlRegistry,
  jsRewriter,  // ← NEW
);
```

### Short-term (1 день)

3. **Исправить дублирование assets/:**

```typescript
// AssetPathResolver.ts
export function resolveAssetPath(url: string, options) {
  // Проверка на уже существующий префикс
  if (pathname.startsWith('assets/')) {
    return pathname;  // Не добавлять assets/ снова
  }
  return `assets/${pathname}`;
}
```

4. **Расширить fetch interception:**

```typescript
// ResourceInterceptor.ts
if (resourceType === 'fetch' || resourceType === 'xhr') {
  const response = await route.fetch();
  const contentType = response.headers()['content-type'] || '';
  
  // Перехватывать не только JSON, но и бинарные файлы
  if (isAssetContentType(contentType)) {
    this.pendingUrls.add(url);
  }
  
  await route.fulfill({ response });
}
```

### Medium-term (1 неделя)

5. **ServiceWorker генерация:**
   - Интегрировать ServiceWorkerGenerator в OutputWriter
   - Генерировать sw.js после завершения краулинга

6. **Template literal rewriting:**
   - Расширить JsAnalyzer для поиска `${...}/path`
   - Добавить rewriting для template literals

---

## Файлы для изменения

| Файл | Изменение |
|------|-----------|
| `src/assets/AssetRegistry.ts` | Добавить jsRewriter, вызывать rewriteInline() |
| `src/di/container.ts` | Создать JsRewriter, передать в AssetRegistry |
| `src/assets/AssetPathResolver.ts` | Исправить дублирование assets/ |
| `src/crawler/interceptors/ResourceInterceptor.ts` | Расширить interception |
| `src/output/OutputWriter.ts` | Вызывать ServiceWorkerGenerator |

---

## Тест-кейсы

1. **JS Rewriting:**
   - Вход: `loadModel("/assets/models/hero.buf")`
   - Выход: `loadModel("assets/assets/models/hero.buf")`

2. **External path:**
   - Вход: `loadModel("https://lusion.dev/models/cross.buf")`
   - Выход: `loadModel("_external/lusion.dev/models/cross.buf")`

3. **Audio files:**
   - Перехват fetch("/assets/audios/generic.ogg")
   - Сохранение в assets/audios/generic.ogg

---

## Заключение

**Корневая причина:** JsRewriter существует, но не интегрирован в пайплайн.

**Решение:** Добавить вызов `jsRewriter.rewriteInline()` в `processJsContent()`.

**Оценка времени:** 2-4 часа для immediate fix, 1 неделя для полного решения.
