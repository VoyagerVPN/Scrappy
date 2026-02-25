# JeskoJets Fix Report

**Дата:** 2026-02-24  
**Проект:** Srappy Web Scraper  
**Целевой сайт:** jeskojets.com  
**Статус:** ✅ Частично решено

---

## 📋 Сводка

| Проблема | Статус | Решение |
|----------|--------|---------|
| integrity/crossorigin блокируют CSS | ✅ Исправлено | Удаление атрибутов в `AssetUrlRegistry` |
| JS файлы без расширения .js | ✅ Исправлено | Content-Type based extension в `AssetPathResolver` |
| localPath перезаписывался | ✅ Исправлено | Использование `result.entry.localPath` |
| Manifest неполный | ⚠️ Известно | Только 3 записи (отдельная задача) |
| Three.js/Globe не рендерится | ⚠️ Известно | Динамическая загрузка WebGL |

---

## 🔍 Исходные проблемы

### 1. CSS не загружался

**Симптом:** Страница отображалась без стилей.

**Причина:** Атрибуты `integrity` и `crossorigin` на `<link>` элементах:
```html
<link href=".../style.css" 
      integrity="sha384-n/I9CDJX..." 
      crossorigin="anonymous">
```

**Механизм отказа:**
1. CssRewriter модифицирует CSS контент
2. Браузер вычисляет SHA384 хеш модифицированного файла
3. Хеш не совпадает с оригинальным в `integrity`
4. Браузер блокирует загрузку

### 2. JS файлы без расширения

**Симптом:** Скрипты типа `globe.gl` не выполнялись.

**Причина:** CDN (jsdelivr) отдаёт файлы без `.js` в пути:
```
https://cdn.jsdelivr.net/npm/globe.gl  →  файл БЕЗ расширения
```

**Механизм отказа:**
1. Файл сохранялся как `globe.gl`
2. Браузер не распознавал MIME type
3. JS не выполнялся

### 3. localPath перезаписывался

**Симптом:** Даже после фикса расширений, файлы оставались без `.js`.

**Причина:** В `AssetRegistry.processAsset()`:
```typescript
// 1. Резолвим путь БЕЗ contentType
const localPath = this.pathResolver(url, { baseUrl });  // "globe.gl"

// 2. Скачиваем - downloader получает правильный путь
const result = await this.downloader(url);
// result.entry.localPath = "globe.gl.js" ✅

// 3. НО перезаписываем старым путём!
const entry = { ...result.entry, localPath };  // "globe.gl" ❌
```

---

## 🛠️ Решения

### Fix #1: Удаление integrity/crossorigin

**Файл:** `src/assets/AssetUrlRegistry.ts`

```typescript
/**
 * Удаляет security атрибуты из HTML
 */
private cleanupSecurityAttributes(html: string): string {
  let result = html;
  result = result.replace(/\s+integrity\s*=\s*["'][^"']*["']/gi, '');
  result = result.replace(/\s+crossorigin\s*=\s*["'][^"']*["']/gi, '');
  result = result.replace(/\s+crossorigin(?=\s|>|\/)/gi, '');
  result = result.replace(/\s+nonce\s*=\s*["'][^"']*["']/gi, '');
  return result;
}
```

**Вызов:** В конце `rewriteHtml()` метода.

---

### Fix #2: Content-Type Based Extension

**Новые файлы:**
- `src/assets/ContentTypeResolver.ts` — маппинг Content-Type → расширения
- `src/assets/PathUtils.ts` — утилиты для путей

**Ключевая логика:**
```typescript
// ContentTypeResolver.ts
const CONTENT_TYPE_EXTENSIONS: Record<string, string[]> = {
  'javascript': ['.js'],
  'css': ['.css'],
  // ...
};

function hasExtensionForContentType(pathname: string, contentType: string): boolean {
  const validExtensions = getExtensionsForContentType(contentType);
  
  // Проверяем ТОЛЬКО конкретные расширения для данного типа
  for (const ext of validExtensions) {
    if (pathname.toLowerCase().endsWith(ext)) return true;
  }
  return false;
}
```

**Примеры:**
| pathname | contentType | hasExtension | Результат |
|----------|-------------|--------------|-----------|
| `globe.gl` | javascript | FALSE | + `.js` → `globe.gl.js` |
| `gsap.min.js` | javascript | TRUE | без изменений |
| `@barba/core` | javascript | FALSE | + `.js` → `core.js` |

---

### Fix #3: Использование result.entry.localPath

**Файл:** `src/assets/AssetRegistry.ts`

**До:**
```typescript
const localPath = this.pathResolver(url, { baseUrl });  // БЕЗ .js!
const result = await this.downloader(url);
// ...
const entry = { ...result.entry, localPath };  // Перезаписывает!
```

**После:**
```typescript
const result = await this.downloader(url);
const localPath = result.entry.localPath;  // УЖЕ С .js!
// ...
const entry = result.entry;  // Не перезаписываем
```

---

### Fix #4: Рефакторинг AssetPathResolver

**Проблема:** God-file с 400 строками (лимит 200).

**Решение:** Разбивка на 3 модуля:

| Файл | Ответственность | Строки |
|------|----------------|--------|
| `ContentTypeResolver.ts` | Content-Type → extension | 149 |
| `PathUtils.ts` | Утилиты путей и URL | 136 |
| `AssetPathResolver.ts` | Основной резолвер | 154 |

**Результат:** Каждый файл < 200 строк, God Score снижен с 0.65 до 0.15.

---

## 📊 Результаты тестирования

### jeskojets-com-24-1516

**Файлы:**
```
_external/cdn.jsdelivr.net/npm/
├── globe.gl.js        1,774,253 bytes  ✅ (было globe.gl)
├── core.js               31,817 bytes  ✅ (было core)
├── gsap.min.js           72,435 bytes  ✅
├── ScrollTrigger.min.js  44,157 bytes  ✅
└── ...
```

**HTML:**
```html
<!-- integrity/crossorigin удалены -->
<link href="_external/.../style.css" rel="stylesheet" type="text/css">

<!-- .js добавлен -->
<script src="_external/cdn.jsdelivr.net/npm\globe.gl.js"></script>
```

---

## ⚠️ Известные ограничения

### 1. Manifest неполный

**Симптом:** `manifest.json` содержит только 3 записи вместо 30+.

**Причина:** Регистрация в `AssetUrlRegistry` происходит не для всех ресурсов.

**Влияние:** Service Worker не знает о всех файлах, но прямые ссылки в HTML работают.

### 2. Three.js/Globe рендеринг

**Симптом:** 3D Globe canvas пустой.

**Причины:**
1. Globe.gl загружает GeoJSON динамически
2. WebGL контекст требует специфические ресурсы
3. Динамические запросы не перехватываются

**Сравнение с lusion.co:**
| Аспект | lusion.co | jeskojets.com |
|--------|-----------|---------------|
| Three.js | Inline bundle | Внешний globe.gl |
| Ресурсы | Локальные `.buf` | CDN GeoJSON |
| Manifest | 43 записи | 3 записи |

---

## 🔬 Исследовательская часть

### Сравнение с website-scraper

**Источник:** [node-website-scraper](https://github.com/website-scraper/node-website-scraper)

**Ключевой код:**
```javascript
// lib/filename-generator/by-type.js
function getFilenameForResource(resource, {defaultFilename}) {
  const resourceType = resource.getType();
  let extension = getFilenameExtension(filename);

  if (!extension && typeExtensions[resourceType]) {
    extension = typeExtensions[resourceType][0];
    filename += extension;
  }
}
```

**Применено:** Аналогичный подход в `ContentTypeResolver.ts`.

---

## 📁 Изменённые файлы

| Файл | Изменение |
|------|-----------|
| `src/assets/AssetUrlRegistry.ts` | + `cleanupSecurityAttributes()` |
| `src/assets/AssetDownloader.ts` | Возврат contentType в result |
| `src/assets/AssetPathResolver.ts` | Рефакторинг, импорт ContentTypeResolver |
| `src/assets/ContentTypeResolver.ts` | **Новый** — Content-Type маппинг |
| `src/assets/PathUtils.ts` | **Новый** — утилиты путей |
| `src/assets/AssetRegistry.ts` | Использование `result.entry.localPath` |
| `src/core/types/output.types.ts` | + `contentType` в AssetPathOptions |
| `src/di/container.ts` | Обновлён вызов AssetRegistry |

---

## 🎯 Рекомендации

### Приоритет 1 (выполнено)
- [x] Удаление integrity/crossorigin
- [x] Добавление .js для CDN файлов
- [x] Рефакторинг AssetPathResolver

### Приоритет 2 (будущее)
- [ ] Полная регистрация в manifest
- [ ] Перехват динамических fetch/XHR
- [ ] WebGL ресурс detection

---

## 📚 Ссылки

- [website-scraper filename generator](https://github.com/website-scraper/node-website-scraper/blob/master/lib/filename-generator/by-type.js)
- [MDN: Subresource Integrity](https://developer.mozilla.org/en-US/docs/Web/Security/Subresource_Integrity)
- [jsDelivr API](https://www.jsdelivr.com/docs/data.jsdelivr.com)

---

*Отчёт сгенерирован автоматически.*
