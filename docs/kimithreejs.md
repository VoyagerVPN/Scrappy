Поиск современных паттернов перехвата ресурсов и обработки WebGL.
## Паттерны реализации для WebGL/SPA скраппинга

### 1. Network Interception Architecture

**Паттерн: Dual-Channel Interception**
- **Primary**: `page.route('**/*')` перехватывает 90% запросов до отправки
- **Fallback**: `page.on('response')` ловит оставшиеся 10% (download attributes, service workers) 

**Критическое правило**: Interceptor должен быть attached **ДО** `page.goto()`, иначе пропускаются начальные XHR/fetch запросы .

### 2. Asset Discovery Flow

**Паттерн: Streaming Registry**
1. **Detection**: Определить тип ресурса по `resourceType` (xhr/fetch/image) + URL extension (.ktx2, .glb)
2. **Capture**: Получить binary данные через `route.fetch().then(r => r.body())` (Buffer, не text)
3. **Registration**: Сохранить mapping URL → local path в центральном registry
4. **Continuation**: Вызвать `route.continue()` (не `fulfill`) чтобы страница получила оригинальные данные 

### 3. WebGL-Specific Handling

**Паттерн: Extended Resource Types**
Three.js загружает ресурсы через `fetch()`, а не стандартные browser tags:
- Текстуры: `.ktx2`, `.webp`, `.png` (type: 'xhr')
- Модели: `.glb`, `.gltf` (type: 'fetch')  
- Данные: `.json` (projects/team data)

**Решение**: Использовать glob patterns: `**/*.{ktx2,glb,gltf,json}` вместо проверки `resourceType` .

### 4. Service Worker Mitigation

**Проблема**: Service workers перехватывают запросы до Playwright, создавая "невидимые" ресурсы .

**Паттерн**: Блокировка при создании context:
```typescript
browser.newContext({ serviceWorkers: 'block' })
```

### 5. HAR Recording Alternative

**Паттерн**: Для сложных WebGL сцен использовать `page.routeFromHAR()`:
1. Записать HAR в первом проходе (`update: true`)
2. Воспроизводить в последующих прогонах
3. Модифицировать HAR для изменения данных 

### 6. Timing & Synchronization

**Паттерн: Wait-for-Network + Wait-for-Canvas**
```typescript
// 1. Ждем базовую загрузку
await page.waitForLoadState('domcontentloaded');

// 2. Ждем networkidle с таймаутом (WebGL не всегда достигает idle)
try {
  await page.waitForLoadState('networkidle', { timeout: 10000 });
} catch { /* expected for WebGL */ }

// 3. Ждем инициализации canvas
await page.waitForFunction(() => {
  const canvas = document.querySelector('canvas');
  return canvas && canvas.width > 0 && document.readyState === 'complete';
}, { timeout: 30000 });
```

### 7. Binary Data Integrity

**Антипаттерн**: Использовать `response.text()` для `.ktx2`/`.glb` — портит бинарные файлы.

**Паттерн**: Strict Buffer handling:
- Скачивание: `const buffer = await response.body()` 
- Сохранение: `fs.writeFile(path, buffer)` (без encoding)
- Дедупликация: Hash по `buffer.length` + первые 4KB content 

### 8. CSS-in-JS & Dynamic Injection

**Проблема**: Styled-components, Emotion создают `<style>` теги динамически — не видны в исходном HTML.

**Решение**: 
- Для SPA: Извлечь все stylesheet'ы через `document.styleSheets` API после полной загрузки
- Для WebGL: Intercept все inline blob-url стилей через `route` паттерн `blob:**`

### Архитектурная схема для ИИ агента

```
Pre-Navigation:
  ├── Create context (serviceWorkers: 'block')
  ├── Attach route interceptor (glob: '**/*')
  ├── Attach response fallback listener
  └── Initialize empty AssetRegistry

Navigation:
  ├── page.goto(url)
  ├── Smart wait (DOM → Network → Canvas)
  └── Registry populated dynamically

Post-Navigation:
  ├── Extract injected styles (document.styleSheets)
  ├── Finalize binary downloads
  └── Rewrite HTML/CSS with local paths
```

**Ключевое ограничение Playwright**: `route` handler должен быть **synchronous или immediately-returning Promise**. Тяжелые операции (сохранение файла) должны выполняться в background без `await` внутри handler'а, иначе блокируется сетевой стек браузера .