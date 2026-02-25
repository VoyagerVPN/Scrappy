# Архитектурный анализ: Canonical CDN Resources

## Проблема

При скрапинге lusion.co ресурсы с lusion.dev CDN:
1. **Скачались** в `_external/lusion.dev/assets/...`
2. **Не переписались** в `assets/...`
3. **JS ожидает** их по относительным путям `/assets/...`

## Паттерн недостающих ресурсов

```
Источник: lusion.dev (canonical CDN для lusion.co)
Загрузка: Динамически через JS после WebGL инициализации
Путь: /assets/{projects,textures,models,audios}/...
Manifest: Отсутствуют (CDP capture работает, но путь неверный)
```

## Корневые причины

### 1. Timing Issue
```
waitForWebGlReady() ждёт canvas.width > 0
НО многие ресурсы загружаются ПОСЛЕ этого момента
```

### 2. Path Resolution Issue
```
URL: https://lusion.dev/assets/projects/devin_ai/home.webp
PathResolver: _external/lusion.dev/assets/projects/devin_ai/home.webp
JS ожидает: /assets/projects/devin_ai/home.webp
```

### 3. Service Worker Limitation
```
SW перехватывает только external URLs
Same-origin /assets/... идут напрямую → 404
```

## Решение: Post-Crawl Canonical CDN Sync

### Этап 1: Определение Canonical CDN (РЕАЛИЗОВАНО)
```typescript
// CanonicalCdnStrategy.ts
export const CANONICAL_CDN_PAIRS: CanonicalCdnPair[] = [
  {
    siteDomain: 'lusion.co',
    cdnDomain: 'lusion.dev',
    pathPatterns: [/^\/assets\//],
  },
];
```

### Этап 2: Интеграция в PathResolver (РЕАЛИЗОВАНО)
```typescript
// AssetPathResolver.ts
if (isCanonicalCdn(url, opts.baseUrl)) {
  return pathname; // Без _external/ префикса
}
```

### Этап 3: Post-Processing Sync (НУЖНО ДОБАВИТЬ)

```typescript
// CanonicalCdnSync.ts - NEW FILE

/**
 * Post-crawl синхронизация canonical CDN ресурсов
 * 
 * Копирует файлы из _external/{cdn}/assets/ в assets/
 * для динамически загружаемых ресурсов, которые JS ожидает
 * по относительным путям.
 */
export class CanonicalCdnSync {
  constructor(
    private readonly logger: ILogger
  ) {}

  /**
   * Синхронизирует canonical CDN ресурсы
   * 
   * @param outputDir - папка со скрапленным сайтом
   * @param baseUrl - базовый URL сайта (для определения canonical CDN)
   */
  async sync(outputDir: string, baseUrl: string): Promise<SyncResult> {
    const cdnPairs = CANONICAL_CDN_PAIRS.filter(
      pair => pair.siteDomain === new URL(baseUrl).hostname
    );
    
    if (cdnPairs.length === 0) {
      return { copied: 0, skipped: 0 };
    }

    let copied = 0;
    let skipped = 0;

    for (const pair of cdnPairs) {
      const externalDir = path.join(outputDir, '_external', pair.cdnDomain);
      const targetDir = outputDir;

      // Рекурсивно копируем все файлы
      const files = await this.getAllFiles(externalDir);
      
      for (const file of files) {
        const relativePath = path.relative(externalDir, file);
        const targetPath = path.join(targetDir, relativePath);

        // Проверяем path patterns
        const matchesPattern = pair.pathPatterns?.some(
          pattern => pattern.test('/' + relativePath.replace(/\\/g, '/'))
        ) ?? true;

        if (!matchesPattern) {
          continue;
        }

        // Копируем если не существует
        if (!fs.existsSync(targetPath)) {
          await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
          await fs.promises.copyFile(file, targetPath);
          copied++;
          this.logger.debug('Copied canonical CDN resource', { from: file, to: targetPath });
        } else {
          skipped++;
        }
      }
    }

    this.logger.info('Canonical CDN sync completed', { copied, skipped });
    return { copied, skipped };
  }

  private async getAllFiles(dir: string): Promise<string[]> {
    const files: string[] = [];
    
    async function walk(currentDir: string) {
      const entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
      
      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          await walk(fullPath);
        } else {
          files.push(fullPath);
        }
      }
    }

    if (fs.existsSync(dir)) {
      await walk(dir);
    }
    
    return files;
  }
}

export interface SyncResult {
  copied: number;
  skipped: number;
}
```

### Этап 4: Интеграция в CrawlerOrchestrator

```typescript
// CrawlerOrchestrator.ts - добавить после завершения краулинга

// After all pages are processed
const sync = new CanonicalCdnSync(this.logger);
await sync.sync(outputDir, baseUrl);
```

## Альтернативный подход: Pre-flight Resource Discovery

Более агрессивное решение - анализировать JS файлы ДО выполнения:

```typescript
// JsResourceScanner.ts - NEW FILE

/**
 * Сканирует JS файлы для обнаружения URL паттернов
 * 
 * Ищет строки типа:
 * - "assets/projects/" + this.id + "/home.webp"
 * - settings.PROJECT_PATH + "/textures/" + name
 */
export class JsResourceScanner {
  scan(jsContent: string, baseUrl: string): string[] {
    const patterns = [
      /["']assets\/[^"']+["']/g,
      /["']\/assets\/[^"']+["']/g,
      /PROJECT_PATH\s*\+\s*["'][^"']+["']/g,
    ];
    
    const urls: string[] = [];
    
    for (const pattern of patterns) {
      const matches = jsContent.match(pattern) || [];
      urls.push(...matches.map(m => this.resolveUrl(m, baseUrl)));
    }
    
    return [...new Set(urls)];
  }
}
```

## Рекомендация

**Приоритет 1:** Post-Processing Sync (простой, надёжный)
**Приоритет 2:** JsResourceScanner (более полный, но сложный)

Post-processing подход:
- ✅ Не влияет на производительность краулинга
- ✅ Простой в реализации
- ✅ Работает для всех canonical CDN
- ✅ Покрывает динамически загружаемые ресурсы
