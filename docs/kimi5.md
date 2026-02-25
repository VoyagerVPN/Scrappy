Анализирую проблему CSS rewriting и динамических ресурсов WebGL.
На основе анализа существующих решений (HTTrack, Wget, SiteSucker) и специфики WebGL/SPA сайтов, вот **production-ready архитектура** для Srappy:

## Как делают профессиональные инструменты

### HTTrack: Двухфазный подход с кешированием 
- **Phase 1:** Сканирование и скачивание в `hts-cache/`
- **Phase 2:** Пост-обработка (переписывание) всех файлов после завершения crawl'а
- **CSS/JS rewriting:** Выполняется после того, как все файлы скачаны, используя маппинг из кеша

### Wget: Deferred Link Conversion 
- `--convert-links` работает **только после завершения** всего процесса 
- Создает временный файл `.wget-tmp` с оригиналами, затем перезаписывает
- CSS обрабатывается как текст, ссылки в `url()` конвертируются в относительные пути

### SiteSucker: Regex-based Replace 
- Использует пользовательские regex паттерны для замены путей
- Поддерживает backreferences (`$1`, `$2`) для структурирования локальных путей

---

## Рекомендуемая архитектура для Srappy

### 1. CSS Rewriting: Stream Processing (Вариант 2 из вашего анализа, но с отложенным выполнением)

**Почему не пост-обработка (Вариант 1):** При работе с CDN (Contentful) CSS файлы могут содержать импорты других CSS ( `@import url('/fonts/fonts.css')` ), которые должны быть скачаны и переписаны рекурсивно.

**Решение:** **Streaming rewrite при сохранении**, но с **lazy resolution** неизвестных URL.

```typescript
// core/CssRewriter.ts
import postcss from 'postcss';
import valueParser from 'postcss-value-parser';

export class CssRewriter {
  constructor(
    private registry: AssetRegistry,
    private baseUrl: string,
    private onDiscover: (url: string) => Promise<string> // Callback для скачивания зависимостей
  ) {}

  async process(css: string): Promise<string> {
    const root = postcss.parse(css);
    const pendingImports: Promise<void>[] = [];

    root.walkAtRules('import', (rule) => {
      // Обработка @import url('...')
      const parsed = valueParser(rule.params);
      parsed.walk((node) => {
        if (node.type === 'string' || node.type === 'function') {
          const url = this.extractUrl(node);
          if (url) {
            pendingImports.push(this.handleImport(url, rule));
          }
        }
      });
    });

    root.walkDecls((decl) => {
      if (decl.value.includes('url(')) {
        decl.value = this.rewriteUrlsInValue(decl.value);
      }
    });

    // Ждем скачивания всех @import перед возвратом
    await Promise.all(pendingImports);
    return root.toString();
  }

  private rewriteUrlsInValue(value: string): string {
    const parsed = valueParser(value);
    
    parsed.walk((node) => {
      if (node.type === 'function' && node.value === 'url') {
        const urlNode = node.nodes[0];
        const originalUrl = urlNode.value.replace(/['"]/g, '');
        
        // Резолвим относительно CSS файла
        const absoluteUrl = new URL(originalUrl, this.baseUrl).href;
        const localPath = this.registry.getLocalPath(absoluteUrl);
        
        if (localPath) {
          // Конвертируем в относительный путь от текущего CSS файла
          urlNode.value = `"${this.makeRelative(localPath)}"`;
        }
      }
    });

    return parsed.toString();
  }

  private async handleImport(url: string, rule: postcss.AtRule): Promise<void> {
    const absoluteUrl = new URL(url, this.baseUrl).href;
    const localPath = await this.onDiscover(absoluteUrl);
    
    // Заменяем @import url на локальный путь
    rule.params = `"${this.makeRelative(localPath)}"`;
  }
}
```

### 2. Динамические ресурсы WebGL/Three.js: Network Interception

**Проблема:** Three.js загружает шейдеры, текстуры и модели через `fetch()` или `XMLHttpRequest`, которые не видны в статическом HTML/CSS .

**Решение:** Перехват сетевых запросов во время скраппинга (Playwright Network Interception).

```typescript
// crawler/interceptors/ResourceInterceptor.ts
export class ResourceInterceptor {
  private dynamicAssets = new Set<string>();

  async attach(page: Page, registry: AssetRegistry): Promise<void> {
    await page.route('**/*', async (route) => {
      const request = route.request();
      const url = request.url();
      const resourceType = request.resourceType();

      // Перехватываем XHR/Fetch для WebGL ресурсов
      if (['xhr', 'fetch'].includes(resourceType)) {
        // Пропускаем JSON API calls, но перехватываем бинарные данные
        const response = await route.fetch();
        const contentType = response.headers()['content-type'] || '';

        if (this.isAssetContentType(contentType)) {
          // Регистрируем как ассет
          const localPath = await registry.register(url);
          this.dynamicAssets.add(url);
          
          // Сохраняем содержимое
          await this.saveAsset(localPath, await response.body());
        }
        
        route.continue();
      } else {
        route.continue();
      }
    });
  }

  private isAssetContentType(contentType: string): boolean {
    return [
      'image/', 'font/', 'model/', 'application/octet-stream',
      'text/plain' // для шейдеров .glsl, .vert, .frag
    ].some(t => contentType.includes(t));
  }
}
```

### 3. Font Loading API Interception 

**Проблема:** Шрифты, загружаемые через `new FontFace()` в JavaScript, не видны в CSS .

**Решение:** Инжекция скрипта для перехвата FontFace API.

```typescript
// crawler/interceptors/FontInterceptor.ts
export class FontInterceptor {
  async attach(page: Page, registry: AssetRegistry): Promise<void> {
    await page.addInitScript(() => {
      const originalFontFace = window.FontFace;
      const registry = (window as any).__ASSET_REGISTRY__;

      window.FontFace = class extends originalFontFace {
        constructor(family: string, source: string | ArrayBuffer, descriptors?: any) {
          // Если source - URL (строка), регистрируем его
          if (typeof source === 'string' && source.includes('url(')) {
            const urlMatch = source.match(/url\(["']?([^"')]+)["']?\)/);
            if (urlMatch && registry) {
              // Уведомляем registry о динамическом шрифте
              registry.registerDynamicFont(urlMatch[1]);
            }
          }
          super(family, source, descriptors);
        }
      };
    });
  }
}
```

### 4. Итоговая архитектура обработки

```
┌─────────────────────────────────────────────────────────────┐
│  Phase 1: Crawling (выполняется для каждой страницы)       │
├─────────────────────────────────────────────────────────────┤
│  1. PageHandler извлекает HTML ассеты (link, img, etc)     │
│  2. CssRewriter обрабатывает CSS при скачивании:           │
│     - Переписывает url() → относительные пути              │
│     - Рекурсивно скачивает @import                         │
│  3. ResourceInterceptor перехватывает fetch/XHR            │
│  4. FontInterceptor перехватывает FontFace API             │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│  Phase 2: Finalization (после crawl'а всех страниц)        │
├─────────────────────────────────────────────────────────────┤
│  1. HTML Rewriting: Замена всех абсолютных URL             │
│     (как в Wget --convert-links)                           │
│  2. CSS Re-processing: Проверка неразрешенных url()        │
│  3. Генерация отчета о недостающих ресурсах                │
└─────────────────────────────────────────────────────────────┘
```

### 5. Обработка специфичных для Lusion.co кейсов

**Для WebGL текстур (Three.js):**
```typescript
// Проверяем, является ли URL текстурой для WebGL
private isWebGLTexture(url: string): boolean {
  return /\.(ktx2|dds|webp|png|jpg)$/i.test(url) && 
         this.pageContent.includes('THREE.');
}

// Сохраняем в структуре, сохраняющей оригинальные пути
// (важно для .glsl шейдеров, которые хардкодят пути)
await page.evaluate(() => {
  // Переопределяем THREE.TextureLoader
  const originalLoad = THREE.TextureLoader.prototype.load;
  THREE.TextureLoader.prototype.load = function(url, onLoad, onProgress, onError) {
    // Заменяем URL на локальный при загрузке
    const localUrl = window.__ASSET_MAP__.get(url) || url;
    return originalLoad.call(this, localUrl, onLoad, onProgress, onError);
  };
});
```

## Рекомендации по реализации

### Immediate (для фикса 404 в CSS):
1. **Внедрить CssRewriter** с использованием PostCSS (уже есть в зависимостях README)
2. **Сделать отложенное разрешение путей**: Если в CSS есть `/assets/fonts/...`, а файл еще не скачан, создать placeholder и заполнить его в Phase 2

### Short-term (для WebGL/SPA):
3. **Добавить ResourceInterceptor** для перехвата XHR/fetch
4. **Создать AssetRegistry** с поддержкой "lazy resolution" (обещания, которые разрешаются когда ассет скачан)

### Config:
```bash
# Для сайтов с WebGL (Lusion.co)
npx tsx src/cli/index.ts https://lusion.co --spa-mode heavy --intercept-dynamic

# Флаги
--intercept-dynamic    # Перехватывать fetch/XHR для ресурсов
--font-api-hook       # Перехватывать FontFace API
--webgl-patch         # Патчить THREE.js loaders
```

Эта архитектура позволит корректно обработать как статические CSS с `url()`, так и динамические WebGL ресурсы Lusion.co, следуя best practices HTTrack и Wget .