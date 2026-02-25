Поиск капитального решения для WebGL через runtime API interception.
## Капитальное решение: Runtime API Interception + Service Worker Proxy

На основе анализа (, , ), вот архитектура уровня "SingleFile/Monolith" для Srappy:

---

### Паттерн 1: Runtime Fetch/XHR Interception (Primary)

**Суть:** Переопределить `fetch` и `XMLHttpRequest.prototype.open` **до** загрузки скриптов сайта через `page.addInitScript()`.

**Преимущества:**
- Не требует модификации JS файлов (AST/regex)
- Ловит динамические URL (`MODEL_PATH + "file.buf"`)
- Работает с любым бандлером (webpack, vite, rollup)
- Нет CORS-проблем (перехват до отправки запроса)

**Реализация:**
```typescript
// В Playwright, ДО page.goto()
await page.addInitScript(() => {
  const registry = new Map(); // URL -> localPath
  
  // Intercept fetch
  const originalFetch = window.fetch;
  window.fetch = async function(...args) {
    const url = args[0];
    if (registry.has(url)) {
      return fetch(registry.get(url)); // Локальный файл
    }
    return originalFetch.apply(this, args);
  };
  
  // Intercept XHR (для Three.js FileLoader)
  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url, ...rest) {
    if (registry.has(url)) {
      return originalOpen.call(this, method, registry.get(url), ...rest);
    }
    return originalOpen.apply(this, arguments);
  };
});
```

**Источники:**  (Instagram scraping), , , 

---

### Паттерн 2: Injected Service Worker (Secondary)

**Суть:** Внедрить собственный Service Worker, который перехватывает запросы на оригинальный домен и возвращает локальные файлы.

**Ограничение:** Требует `localhost` или HTTPS (не работает с `file://`) , .

**Код SW:**
```javascript
// sw.js - внедряется Srappy
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  
  // Паттерн: заменяем оригинальный домен на локальный
  if (url.hostname === 'lusion.dev') {
    const localUrl = '/assets/external/lusion.dev' + url.pathname;
    event.respondWith(fetch(localUrl));
  }
});
```

**Активация:** Требует `navigator.serviceWorker.register()` в HTML и `skipWaiting` , .

---

### Паттерн 3: Base64 Inline (Monolith approach)

**Суть:** Как у Monolith  — конвертировать бинарные ресурсы в base64 и inline'ить в JS как data URI.

**Когда использовать:** 
- Для критичных WebGL ресурсов, которые не перехватываются другими методами
- Когда нужна работа с `file://` (без сервера)

**Trade-off:** +33% размер, но полная автономность .

---

### Рекомендуемая архитектура для Srappy

```typescript
// CrawlerOrchestrator.ts
async function scrapeWebGLSite(url: string) {
  // 1. Настройка registry с маппингом URL -> localPath
  const registry = await buildAssetRegistry(url);
  
  // 2. Генерация runtime interception script
  const interceptionScript = generateInterceptionScript(registry);
  
  // 3. Playwright launch
  const page = await browser.newPage();
  
  // 4. CRITICAL: Inject ДО навигации
  await page.addInitScript(interceptionScript);
  
  // 5. Навигация и ожидание загрузки
  await page.goto(url, { waitUntil: 'networkidle' });
  
  // 6. Fallback: Service Worker injection (если нужно)
  await injectServiceWorker(page, registry);
  
  // 7. Сохранение
  await savePage(page, registry);
}
```

### Критические моменты реализации

1. **Порядок инициализации:** `addInitScript` должен выполниться **до** любых `<script>` на странице .

2. **Scope изоляции:** Использовать `window.__SRAPPY_REGISTRY__` для передачи маппинга из Node в браузер .

3. **Binary data:** Для `.buf`, `.ktx2` использовать `fetch` с `response.arrayBuffer()` и конвертацию в base64 для inline, или `URL.createObjectURL()` для локальных файлов.

4. **CSP:** Некоторые сайты блокируют inline scripts через CSP. В этом случае — только Service Worker approach .

### Сравнение с существующими решениями

| Подход | HTTrack | SingleFile | Monolith | **Srappy (предлагаемое)** |
|--------|---------|------------|----------|---------------------------|
| JS Modification | Regex (ломается) | Нет (inline) | Нет (inline) | **Runtime interception** |
| Динамические URL | ❌ | ✅ | ✅ | ✅ |
| WebGL Support | ❌ | ⚠️ | ❌ | ✅ |
| CORS Issues | Да | Нет | Нет | **Нет** |
| File Protocol | ✅ | ✅ | ✅ | ✅ (с interception) |

**Вывод:** Runtime API Interception — это "silver bullet" для WebGL сайтов, позволяющий работать с динамическими URL без модификации исходного кода.