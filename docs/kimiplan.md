План **архитектурно корректен** и соответствует best practices (HTTrack/Wget подход). Ниже конструктивный фидбек для усиления перед реализацией.

## ✅ Что сделано правильно

| Аспект | Оценка | Обоснование |
|--------|--------|-------------|
| **PostCSS choice** | Отлично | Уже в зависимостях, парсит CSS в AST (безопаснее regex) |
| **Фазовая архитектура** | Отлично | Разделение ответственности: Crawl → HTML Rewrite → CSS Post-process |
| **Fallback для download бага** | Отлично | Учтен Playwright Issue #30656 |
| **AssetUrlRegistry интеграция** | Хорошо | Централизованный маппинг URL → local path |

## ⚠️ Что нужно дополнить/изменить

### 1. Обработка @import в CSS (критично)

**Проблема:** CSS файлы могут содержать `@import url('/fonts/fonts.css')`. Если не обработать, шрифты не загрузятся.

**Решение:** Добавить рекурсивную обработку в `CssRewriter`:

```typescript
// В CssRewriter.rewriteFile()
root.walkAtRules('import', (rule) => {
  const url = extractUrlFromImport(rule.params);
  if (url) {
    // 1. Скачать импортированный CSS
    // 2. Рекурсивно обработать его
    // 3. Заменить путь в @import на локальный
    // 4. Объединить (inline) или оставить как separate file
  }
});
```

**Рекомендация:** Использовать **Inlining** для @import (как делает SiteSucker) — это надежнее, чем сохранять структуру импортов.

### 2. Inline Styles в HTML (упущено)

**Проблема:** HTML может содержать:
```html
<div style="background: url(/assets/bg.jpg)">
```

**Где обрабатывать:** В `AssetUrlRegistry.rewriteHtml()` добавить парсинг inline styles через тот же PostCSS.

```typescript
// Добавить в rewriteHtml()
html = html.replace(/style="([^"]*)"/g, (match, styleContent) => {
  const rewritten = this.cssRewriter.rewriteContent(styleContent, pageUrl);
  return `style="${rewritten}"`;
});
```

### 3. Graceful Degradation для malformed CSS

**Проблема:** Минифицированный CSS или CSS с syntax errors может сломать PostCSS.

**Решение:** Fallback на regex-based rewriting:

```typescript
async rewriteFile(cssPath: string, baseUrl: string): Promise<void> {
  const css = await fs.readFile(cssPath, 'utf8');
  
  try {
    const result = await postcss([this.plugin]).process(css, { from: cssPath });
    await fs.writeFile(cssPath, result.css);
  } catch (error) {
    // Fallback: простая regex замена
    logger.warn(`PostCSS failed for ${cssPath}, using regex fallback`);
    const fallbackCss = css.replace(/url\(["']?(\/[^"')]+)["']?\)/g, ...);
    await fs.writeFile(cssPath, fallbackCss);
  }
}
```

### 4. Относительные пути в CSS (../images/logo.png)

**Проблема:** В `getLocalPathForCss` нужно правильно резолвить относительные пути относительно CSS файла.

**Уточнение:**
```typescript
// Если CSS в /assets/css/style.css
// и url(../images/logo.png)
// то absolute = /assets/images/logo.png
const absolute = new URL(url, cssBaseUrl).href; // Это работает корректно
```

**Но:** После rewriting путь должен быть относительным **от CSS файла к ассету**, а не от корня сайта.

```typescript
// CSS: assets/same-origin/css/style.css
// Logo: assets/same-origin/images/logo.png
// Результат: url("../images/logo.png") а не url("assets/same-origin/images/logo.png")
```

### 5. Source Maps (nice to have)

Если CSS содержит `/*# sourceMappingURL=style.css.map */`, нужно либо:
- Скачать source map
- Удалить комментарий (чтобы не было 404 на .map файл)

## 📝 Уточненная диаграмма

```
┌─────────────────────────────────────────────────────────────────┐
│  Phase 1: Crawling                                              │
├─────────────────────────────────────────────────────────────────┤
│  1. PageHandler извлекает HTML/CSS/JS                          │
│  2. ResourceInterceptor перехватывает dynamic assets (opt)     │
│  3. AssetManager сохраняет файлы как есть                       │
│  4. AssetUrlRegistry заполняется маппингами                    │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│  Phase 2: HTML Rewriting                                        │
├─────────────────────────────────────────────────────────────────┤
│  1. Замена href/src в тегах                                    │
│  2. Замена url() в inline styles (через CssRewriter)           │
│  3. Замена srcset в <img>                                      │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│  Phase 3: CSS Post-processing                                   │
├─────────────────────────────────────────────────────────────────┤
│  1. Найти все .css файлы                                        │
│  2. Для каждого:                                                │
│     a. Парсить через PostCSS                                    │
│     b. Рекурсивно обработать @import (inline или save)         │
│     c. Переписать url() на относительные пути                  │
│  3. Graceful fallback на regex при ошибках                      │
└─────────────────────────────────────────────────────────────────┘
```

## 🎯 Приоритеты (скорректированные)

1. **CssRewriter + @import handling** — Критично, без этого шрифты не работают
2. **Inline styles handling** — Высокий (часто встречается в SPA)
3. **ResourceInterceptor** — Средний (только для WebGL сайтов)
4. **Graceful degradation** — Средний (production readiness)

## Итог

План **готов к реализации** после добавления:
- Обработки @import (рекурсивная)
- Inline styles в HTML
- Graceful fallback для malformed CSS

Эти три пункта критичны для production-ready решения. Остальное можно добавлять итеративно.