# WebGL Scraping: Анализ проблем и решений

## Документ: Исследование для Srappy

**Дата:** 2025-02
**Статус:** Готово к реализации
**Цель:** Обеспечить полный парсинг WebGL/Three.js сайтов в работоспособную статику

---

## 1. Постановка проблемы

### 1.1 Симптом

После скраппинга lusion.co и запуска локального сервера:
- **Canvas `<canvas id="canvas">`** — пустой (чёрный)
- **Canvas `<canvas id="transition-overlay">`** — скрыт (`display: none`)
- **3D модели, текстуры, анимации** — не загружаются
- **Консоль браузера:** CORS ошибки при загрузке `.buf`, `.glb`, текстур

### 1.2 Корневая причина

**JavaScript содержит захардкоженные URL на оригинальный домен:**

```javascript
// Найдено в hoisted.81170750.js (lusion.co):
settings.MODEL_PATH + "tunnels/earth_card.buf"
// → резолвится в https://lusion.dev/assets/models/tunnels/earth_card.buf

// При локальном запуске:
// 1. fetch("https://lusion.dev/...") → CORS error
// 2. Three.js не получает данные
// 3. Canvas остаётся пустым
```

### 1.3 Почему это не решается автоматически

| Механизм | Работает | Почему нет |
|----------|----------|------------|
| **HTML URL rewriting** | ✅ | `src="..."`, `href="..."` |
| **CSS URL rewriting** | ✅ | `url(...)` через PostCSS |
| **JS URL rewriting** | ❌ | **Не реализовано** |
| **Resource interception** | ✅ | Скачивает, но не переписывает |

---

## 2. Архитектура текущего решения

### 2.1 Что уже реализовано

```
┌─────────────────────────────────────────────────────────────┐
│  Phase 1: Discovery (ResourceInterceptor)                   │
├─────────────────────────────────────────────────────────────┤
│  page.route() перехватывает .buf, .glb, .ktx2, textures     │
│  ↓                                                          │
│  Скачивает через AssetRegistry                              │
│  ↓                                                          │
│  Сохраняет в assets/external/lusion.dev/assets/models/      │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│  Phase 2: HTML Rewriting (AssetUrlRegistry)                 │
├─────────────────────────────────────────────────────────────┤
│  HTML: <script src="/_astro/hoisted.js">                    │
│     → <script src="assets/same-origin/_astro/hoisted.js">   │
│                                                             │
│  HTML: <img src="/images/logo.png">                         │
│     → <img src="assets/same-origin/images/logo.png">        │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│  Phase 3: CSS Post-processing (CssRewriter)                 │
├─────────────────────────────────────────────────────────────┤
│  CSS: url(/fonts/inter.woff2)                               │
│     → url(../fonts/inter.woff2)                             │
│                                                             │
│  CSS: @import url("theme.css")                              │
│     → @import url("../theme.css")                           │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│  Phase 4: ❌ НЕ РЕАЛИЗОВАНО — JS Rewriting                   │
├─────────────────────────────────────────────────────────────┤
│  JS: fetch("https://lusion.dev/assets/models/cross.buf")    │
│  → ДОЛЖНО: fetch("/assets/external/lusion.dev/...")         │
│  → СЕЙЧАС: остаётся без изменений → CORS error              │
└─────────────────────────────────────────────────────────────┘
```

### 2.2 Разрыв в pipeline

```
CSS Pipeline:     CssAnalyzer → download → CssRewriter → ✅ работает
JS Pipeline:      ❌ нет аналога → скачивается, но URL не меняются
```

---

## 3. Исследование: Подходы к решению

### 3.1 Web Research Summary

| Источник | Ключевой инсайт |
|----------|-----------------|
| **SingleFile** | Inline resources as data URIs; custom fetch() bypass |
| **HTTrack** | Regex JS parsing **ломает** файлы; не рекомендовано |
| **Webpack** | `__webpack_public_path__` — runtime override |
| **Three.js Forum** | Локальный сервер решает CORS; URL rewriting нужен |
| **Babel** | AST manipulation — надёжный способ модификации JS |

### 3.2 Паттерны решения

#### Паттерн A: AST URL Rewriting (Babel)

```javascript
// Подход: Парсим JS в AST, находим StringLiteral с URL, заменяем

import { parse } from '@babel/parser';
import traverse from '@babel/traverse';
import generate from '@babel/generator';

function rewriteJs(jsCode, registry) {
  const ast = parse(jsCode);
  
  traverse(ast, {
    StringLiteral(path) {
      if (isExternalUrl(path.node.value)) {
        const local = registry.getLocalPath(path.node.value);
        if (local) path.node.value = local;
      }
    }
  });
  
  return generate(ast).code;
}
```

| Плюсы | Минусы |
|-------|--------|
| 95% точность | Зависимости (@babel/parser, @babel/traverse, @babel/generator) |
| Не ломает код | Медленно на больших файлах |
| Понимает контекст | Source maps сломаются |

#### Паттерн B: Regex Replacement (Простой)

```javascript
// Подход: Простая замена строк

function rewriteJsSimple(jsCode, urlToPath) {
  let result = jsCode;
  for (const [url, local] of urlToPath) {
    const escaped = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    result = result.replace(new RegExp(escaped, 'g'), local);
  }
  return result;
}
```

| Плюсы | Минусы |
|-------|--------|
| Нет зависимостей | Заменит URL в комментариях |
| Быстро | Не поймает динамические конструкции |
| Просто реализовать | ~70% точность |

#### Паттерн C: Runtime Config Injection

```html
<!-- Подход: Инжектим конфиг ДО загрузки JS -->

<head>
  <!-- Injected by Srappy -->
  <script>
    window.__SCRAPED_ASSETS__ = {
      baseUrl: "/assets/external/lusion.dev/",
      modelPath: "/assets/external/lusion.dev/assets/models/"
    };
  </script>
  <script>
    // Патчим глобальные переменные
    if (window.__SCRAPED_ASSETS__) {
      window.MODEL_PATH = window.__SCRAPED_ASSETS__.modelPath;
    }
  </script>
  <!-- Original scripts -->
  <script src="assets/same-origin/_astro/hoisted.js"></script>
</head>
```

| Плюсы | Минусы |
|-------|--------|
| Не модифицирует JS | Требует knowledge о переменных |
| Работает с любым бандлером | Нужен анализ кода для имён переменных |
| CSP-friendly (внешний файл) | Не поможет если URL константы |

#### Паттерн D: Service Worker Interception

```javascript
// Подход: SW перехватывает fetch и возвращает локальные файлы

self.addEventListener('fetch', (event) => {
  if (event.request.url.includes('lusion.dev/assets/')) {
    const localUrl = event.request.url.replace(
      'https://lusion.dev/assets/',
      '/assets/external/lusion.dev/assets/'
    );
    event.respondWith(fetch(localUrl));
  }
});
```

| Плюсы | Минусы |
|-------|--------|
| Не модифицирует JS | Требует HTTPS или localhost |
| Прозрачно для кода | SW не работает с file:// |

---

## 4. Рекомендация: Гибридный подход

### 4.1 Выбор

**Для Srappy рекомендую:** Regex (Phase 1) → Babel (Phase 2, если нужно)

**Причины:**
1. lusion.co использует **статические URL** в строках — Regex достаточно
2. Regex **не требует зависимостей** — быстрая реализация
3. Если Regex не справится — Babel как fallback

### 4.2 Архитектура решения

```
┌─────────────────────────────────────────────────────────────┐
│  JsUrlDiscovery (НОВЫЙ)                                     │
├─────────────────────────────────────────────────────────────┤
│  Аналог CssAnalyzer:                                        │
│  - Regex поиск URL в JS (https://..., http://...)          │
│  - Извлечение для скачивания через AssetRegistry            │
│  - Регистрация в AssetUrlRegistry                           │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│  JsRewriter (НОВЫЙ)                                         │
├─────────────────────────────────────────────────────────────┤
│  Phase 1: Regex replacement                                 │
│  - Замена известных URL на локальные пути                   │
│  - Fallback: оставить оригинальный URL                      │
│                                                             │
│  Phase 2 (опционально): Babel AST                           │
│  - Если Regex не справился                                  │
│  - Точный анализ и замена                                   │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│  Runtime Config Injection (НОВЫЙ)                           │
├─────────────────────────────────────────────────────────────┤
│  Добавить в HTML перед <script>:                            │
│  <script>window.__SCRAPED_BASE__ = "/assets/...";</script>  │
│                                                             │
│  Заменить в JS:                                             │
│  const MODEL_PATH = "https://...";                          │
│  → const MODEL_PATH = window.__SCRAPED_BASE__ || "https://";│
└─────────────────────────────────────────────────────────────┘
```

---

## 5. План реализации

### 5.1 Этапы

| # | Этап | Файл | Сложность |
|---|------|------|-----------|
| 1 | **JsAnalyzer** — извлечение URL из JS | `src/assets/JsAnalyzer.ts` | Средняя |
| 2 | **Интеграция в AssetRegistry** — скачивание найденных ресурсов | `src/assets/AssetRegistry.ts` | Низкая |
| 3 | **JsRewriter** — замена URL на локальные | `src/assets/JsRewriter.ts` | Средняя |
| 4 | **Runtime Config Injection** — window.__SCRAPED_ASSETS__ | `src/output/HtmlWriter.ts` | Низкая |
| 5 | **Интеграция в OutputWriter** — JS post-processing | `src/output/OutputWriter.ts` | Низкая |

### 5.2 Зависимости

**Для Regex подхода:**
- Зависимости не требуются

**Для Babel подхода (опционально):**
```json
{
  "@babel/parser": "^7.24.0",
  "@babel/traverse": "^7.24.0",
  "@babel/generator": "^7.24.0"
}
```

### 5.3 API Design

```typescript
// JsAnalyzer
export interface JsAnalysisResult {
  assetUrls: string[];  // Найденные URL для скачивания
}

export class JsAnalyzer {
  analyze(jsContent: string, baseUrl: string): JsAnalysisResult;
}

// JsRewriter
export class JsRewriter {
  constructor(registry: AssetUrlRegistry, logger: ILogger);
  
  rewriteFile(jsPath: string, jsBaseUrl: string): Promise<void>;
  rewriteInline(jsContent: string, baseUrl: string): string;
}
```

---

## 6. Риски и митигация

| Риск | Вероятность | Влияние | Митигация |
|------|-------------|---------|-----------|
| Regex ломает JS | Средняя | Высокое | Babel fallback |
| Динамические URL не ловятся | Высокая | Среднее | Runtime config injection |
| Source maps сломаны | Высокая | Низкое | Отключить или пересоздать |
| CSP блокирует inline script | Низкая | Среднее | Внешний config.js файл |

---

## 7. Метрики успеха

| Метрика | До | После |
|---------|-----|-------|
| WebGL canvas | Пустой | Рендерит 3D |
| CORS ошибки | 50+ | 0 |
| .buf файлы | Не загружаются | Загружаются локально |
| Работоспособность | 20% | 90%+ |

---

## 8. Ссылки

### Web Resources

- [SingleFile Wiki](https://github.com/gildas-lormeau/SingleFile/wiki) — custom fetch bypass
- [Webpack Public Path](https://webpack.js.org/guides/public-path/) — runtime override
- [Babel Parser](https://babeljs.io/docs/babel-parser) — AST parsing
- [Three.js Forum CORS](https://discourse.threejs.org/t/http-request-blocked-by-cors-policy/7954) — local server solution
- [HTTrack Limitations](https://forum.httrack.com/readmsg/28550/index.html) — JS parsing issues

### Internal References

- `src/assets/CssAnalyzer.ts` — аналог для CSS
- `src/assets/CssRewriter.ts` — паттерн для JS Rewriter
- `src/crawler/interceptors/ResourceInterceptor.ts` — захват WebGL ресурсов
- `src/core/constants/blocklist.ts` — социальные API в blocklist

---

## 9. Заключение

**Проблема:** JavaScript URL не переписываются, что блокирует WebGL при локальном запуске.

**Решение:** Реализовать JsAnalyzer + JsRewriter по аналогии с существующим CSS pipeline.

**Приоритет:** Высокий — критично для WebGL сайтов.

**Оценка времени:** 2-4 часа для Regex версии, +2-3 часа для Babel fallback.
