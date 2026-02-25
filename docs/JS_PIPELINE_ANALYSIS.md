# Отчёт: Проблемы JS Pipeline

## Текущее состояние

### Работает ✅
- Fonts (Aeonik, IBM Plex) - загружаются
- Some textures (smaa-area.png, LDR_RGB1_0.png) - загружаются
- Some models (cross.buf скачался в _external/)

### Не работает ❌
1. **Audios** (404):
   - /assets/audios/generic.ogg
   - /assets/audios/cinematic_*.ogg

2. **Project thumbnails** (404):
   - /assets/projects/devin_ai/home.webp
   - /assets/projects/*/home.webp (14 файлов)

3. **Some models** (404):
   - /assets/models/lines/line_reel.buf
   - /assets/models/home/matcap.exr

4. **Textures** (404):
   - /assets/textures/smaa-search.png
   - /assets/textures/reel/desktop.mp4

## Причины

### 1. JsAnalyzer не находит dynamic paths

**Паттерны в JS:**
```javascript
// Data-driven paths
LINES_DATA_LIST = [
  {fileName: "line_reel"},  // ← JsAnalyzer не видит
  {fileName: "line_goal"},
]

// Path concatenation
settings.MODEL_PATH + "tunnels/earth_card.buf"  // ← Не обрабатывается
properties.loader.add(settings.TEXTURE_PATH + "file.png")  // ← Не обрабатывается
```

**JsAnalyzer ищет:**
- Полные URL: `"https://site.com/model.buf"`
- Относительные пути: `"/assets/models/hero.buf"`

**Но НЕ ищет:**
- `fileName: "xxx"` поля
- Path concatenation через `+`
- Template literals с переменными

### 2. JsRewriter не срабатывает

**Причина:** AssetUrlRegistry пустой в момент rewriting.

**Проблема:**
```
1. JS скачивается
2. JsAnalyzer.analyze() → находит несколько URL
3. register() для найденных URL → заполняет registry
4. JsRewriter.rewriteInline() → использует registry
   ↑ НО registry содержит только ТЕ URL что нашёл JsAnalyzer!
```

**А что если JsAnalyzer нашёл только 5 URL из 100?**
→ JsRewriter перепишет только эти 5, остальные останутся оригинальными!

### 3. Audios не были скачаны

**Причина:** Аудио загружаются динамически:
```javascript
new Audio("/assets/audios/generic.ogg")
// или
fetch("/assets/audios/generic.ogg")
```

**ResourceInterceptor** перехватывает fetch/XHR, но только для JSON.

### 4. Project thumbnails не скачаны

**Причина:** Они рендерятся динамически на основе данных:
```javascript
// Данные о проектах приходят с сервера или из JS
projects.map(p => `/assets/projects/${p.slug}/home.webp`)
```

## Решения

### Immediate (Patch)

1. **Расширить JsAnalyzer для fileName detection:**
```javascript
// Добавить в extractRelativePaths:
const fileNamePattern = /fileName\s*:\s*"([^"]+)"/g;
// → генерировать settings.MODEL_PATH + fileName + ".buf"
```

2. **Добавить fetch interception для binary:**
```typescript
// ResourceInterceptor.ts
if (resourceType === 'fetch' || resourceType === 'xhr') {
  const response = await route.fetch();
  // Сохранять binary responses тоже
  this.pendingUrls.add(url);
}
```

### Medium-term (Architecture)

3. **Multi-pass JS analysis:**
```
Pass 1: Найти все settings.*_PATH
Pass 2: Найти все fileName поля
Pass 3: Скомбинировать пути
Pass 4: Зарегистрировать все URL
```

4. **Service Worker для runtime rerouting:**
- Перехватывает все fetch запросы
- Если URL не найден локально → пробует external
- Fallback на оригинальный сервер

### Long-term

5. **Playwright-based resource capture:**
```javascript
// В процессе crawling
page.on('request', request => {
  allRequestedUrls.add(request.url());
});
// После завершения - скачать всё что было запрошено
```

---

## Checklist для исправления

- [ ] Добавить fileName detection в JsAnalyzer
- [ ] Добавить path concatenation detection
- [ ] Расширить fetch interception для binary
- [ ] Добавить ServiceWorker generation
- [ ] Создать multi-pass JS analysis

---

## Следующий шаг

Приоритет: **fileName detection** - это даст наибольший прирост coverage.

Файл: `src/assets/JsAnalyzer.ts`
Метод: `extractRelativePaths()`

Нужно добавить:
```typescript
// Search for fileName fields
const fileNamePattern = /fileName\s*:\s*"([^"]+)"/g;
while ((match = fileNamePattern.exec(jsContent)) !== null) {
  const fileName = match[1];
  // Generate full path: MODEL_PATH + fileName + ".buf"
  urls.push(`${basePath}/${fileName}.buf`);
}
```
