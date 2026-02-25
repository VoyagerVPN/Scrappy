На основе вашего анализа (отличная работа!), вот **архитектурное решение для Srappy**, которое комбинирует лучшие практики Monolith (AST-парсинг) и SingleFile (полнота захвата), избегая ошибок Wget/HTTrack.

## Архитектура: CSS Pipeline с Recursive Discovery

### Проблема Wget (критично избежать)

Wget скачивает `@import url(fonts.css)`, но **не парсит** `fonts.css` для поиска `url(font.woff)` . Это приводит к 404 на шрифтах.

**Решение:** Двухпроходная обработка CSS при скачивании.

### Phase 1: Discovery (При скачивании CSS)

```typescript
// src/assets/CssAnalyzer.ts
import postcss from 'postcss';
import valueParser from 'postcss-value-parser';

export class CssAnalyzer {
  constructor(private registry: AssetUrlRegistry) {}

  async analyze(cssContent: string, cssUrl: string): Promise<string[]> {
    const discoveredUrls: string[] = [];
    const root = postcss.parse(cssContent);

    // 1. Обработка @import (рекурсивно!)
    root.walkAtRules('import', (rule) => {
      const urls = this.extractUrlsFromImport(rule.params);
      for (const url of urls) {
        const absolute = new URL(url, cssUrl).href;
        discoveredUrls.push(absolute);
        
        // Регистрируем для скачивания
        this.registry.scheduleDownload(absolute).then(nestedCss => {
          if (nestedCss) {
            // Рекурсивно анализируем импортированный CSS!
            return this.analyze(nestedCss, absolute);
          }
        });
      }
    });

    // 2. Обработка url() в declarations
    root.walkDecls((decl) => {
      if (decl.value.includes('url(')) {
        const parsed = valueParser(decl.value);
        parsed.walk((node) => {
          if (node.type === 'function' && node.value === 'url') {
            const url = node.nodes[0]?.value.replace(/['"]/g, '');
            if (url) {
              const absolute = new URL(url, cssUrl).href;
              discoveredUrls.push(absolute);
              this.registry.scheduleDownload(absolute);
            }
          }
        });
      }
    });

    // 3. Обработка @font-face (font-display, src)
    root.walkAtRules('font-face', (rule) => {
      rule.walkDecls('src', (decl) => {
        // Парсим формат: url(...) format(...), url(...) format(...)
        const urls = this.extractFontSrcUrls(decl.value);
        urls.forEach(url => {
          const absolute = new URL(url, cssUrl).href;
          this.registry.scheduleDownload(absolute);
        });
      });
    });

    return discoveredUrls;
  }

  private extractUrlsFromImport(params: string): string[] {
    // Обработка: url("style.css") или "style.css"
    const urls: string[] = [];
    const parsed = valueParser(params);
    parsed.walk((node) => {
      if (node.type === 'function' && node.value === 'url') {
        urls.push(node.nodes[0]?.value.replace(/['"]/g, ''));
      } else if (node.type === 'string') {
        urls.push(node.value.replace(/['"]/g, ''));
      }
    });
    return urls;
  }
}
```

### Phase 2: Rewriting (Post-Processing)

```typescript
// src/assets/CssRewriter.ts
export class CssRewriter {
  constructor(private registry: AssetUrlRegistry) {}

  async rewrite(cssContent: string, cssUrl: string): Promise<string> {
    const root = postcss.parse(cssContent);
    
    // Заменяем все url() на локальные пути
    const rewriteUrl = (url: string): string => {
      const absolute = new URL(url, cssUrl).href;
      const local = this.registry.getLocalPath(absolute);
      
      if (!local) return url;
      
      // Конвертируем абсолютный local path в относительный от CSS файла
      const cssDir = path.dirname(new URL(cssUrl).pathname);
      return path.relative(cssDir, local);
    };

    root.walkDecls((decl) => {
      if (decl.value.includes('url(')) {
        const parsed = valueParser(decl.value);
        parsed.walk((node) => {
          if (node.type === 'function' && node.value === 'url') {
            const original = node.nodes[0]?.value.replace(/['"]/g, '');
            if (original) {
              node.nodes[0].value = `"${rewriteUrl(original)}"`;
            }
          }
        });
        decl.value = parsed.toString();
      }
    });

    // Обработка @import - заменяем пути
    root.walkAtRules('import', (rule) => {
      const parsed = valueParser(rule.params);
      parsed.walk((node) => {
        if (node.type === 'function' && node.value === 'url') {
          const original = node.nodes[0]?.value.replace(/['"]/g, '');
          if (original) {
            node.nodes[0].value = `"${rewriteUrl(original)}"`;
          }
        }
      });
      rule.params = parsed.toString();
    });

    return root.toString();
  }
}
```

### Phase 3: Integration (AssetManager)

```typescript
// src/assets/AssetManager.ts
export class AssetManager {
  private cssAnalyzer = new CssAnalyzer(this.registry);
  private cssRewriter = new CssRewriter(this.registry);

  async downloadAsset(url: string, type: AssetType): Promise<void> {
    const response = await fetch(url);
    const content = await response.text();
    
    if (type === 'css') {
      // Phase 1: Discovery (рекурсивно находим все url())
      await this.cssAnalyzer.analyze(content, url);
      
      // Сохраняем оригинал (возможно, сразу переписанный?)
      await this.saveRaw(url, content);
    } else {
      await this.saveRaw(url, await response.arrayBuffer());
    }
  }

  async finalizeCss(): Promise<void> {
    // Phase 2: Rewriting всех CSS файлов после завершения crawl'а
    const cssFiles = await this.findAllCssFiles();
    
    for (const file of cssFiles) {
      const content = await fs.readFile(file.path, 'utf8');
      const rewritten = await this.cssRewriter.rewrite(content, file.originalUrl);
      await fs.writeFile(file.path, rewritten);
    }
  }
}
```

## Ключевые преимущества перед аналогами

| Фича | HTTrack | Wget | Srappy (предлагаемое) |
|------|---------|------|----------------------|
| **@import recursion** | Частично | ❌ Нет | ✅ Полная рекурсия |
| **AST Parsing** | ❌ Regex | ⚠️ Flex | ✅ PostCSS (полный AST) |
| **Font discovery** | ❌ Только explicit | ❌ Только explicit | ✅ Парсинг @font-face |
| **Graceful fallback** | ❌ Ломается на >23KB | ⚠️ Strict | ✅ Try/catch + regex fallback |
| **Inline styles** | ❌ Нет | ❌ Нет | ✅ Обработка HTML style attr |

## Обработка Edge Cases (На основе анализа)

### 1. HTTrack "23KB limit" 
```typescript
// PostCSS не имеет лимита на размер, но добавим защиту:
if (cssContent.length > 10_000_000) { // 10MB
  logger.warn('Large CSS file, using streaming parser');
  // Fallback на построчную обработку или regex
}
```

### 2. Malformed CSS (как у HTTrack с Google Fonts)
```typescript
try {
  return await this.rewriteWithPostCSS(css);
} catch (e) {
  logger.warn('PostCSS failed, using regex fallback', { url: cssUrl });
  // Regex fallback для минифицированного/сломанного CSS
  return css.replace(/url\(["']?(\/[^"')]+)["']?\)/g, (match, p1) => {
    const local = this.registry.getLocalPath(new URL(p1, cssUrl).href);
    return local ? `url("${local}")` : match;
  });
}
```

### 3. Data URI (как в Monolith/SingleFile)
```typescript
// Пропускаем data: URI, не пытаемся скачать
if (url.startsWith('data:')) return;
```

### 4. CSS-in-JS (styled-components, emotion)
```typescript
// Для SPA с CSS-in-JS (не статические .css файлы)
// Нужен доступ к computed styles через Playwright:
const styles = await page.evaluate(() => {
  const sheets = Array.from(document.styleSheets);
  return sheets.map(s => {
    try {
      return Array.from(s.cssRules).map(r => r.cssText).join('\n');
    } catch (e) {
      return ''; // Cross-origin stylesheet
    }
  });
});
```

## Рекомендация по приоритетам

1. **Immediate (Фикс 404):** Реализовать `CssAnalyzer` + `CssRewriter` с PostCSS
2. **Short-term:** Рекурсивная обработка `@import` (критично для шрифтов Google Fonts / Adobe Fonts)
3. **Medium-term:** CSS-in-JS extraction через Playwright API (для современных React/Vue сайтов)

## Сравнение с вашим текущим планом

Ваш план (kimi6.md) **корректен**, но предлагаю **усиление**:

- **Добавить `CssAnalyzer`** как отдельный класс (не только `CssRewriter`), который работает **при скачивании**, а не только при пост-обработке. Это решает проблему Wget с @import.
- **Рекурсия:** `CssAnalyzer` должен возвращать список найденных URL, и `AssetManager` должен рекурсивно их скачивать **до** финализации.

Это обеспечит полноту захвата как у SingleFile, но с offline-структурой как у HTTrack.