Анализирую подходы существующих краулеров к рерайту URL.
На основе анализа существующих решений, вот как решают проблему URL rewriting профессиональные инструменты:

## 1. HTTrack (Website Copier) — Двухфазная архитектура

**Подход:** Разделение discovery и rewriting 

```
Phase 1 (Crawl): Сканирование и скачивание
- Парсит HTML/CSS/JS (extended parsing %P)
- Сохраняет маппинг: абсолютный URL → локальный путь в кеше (hts-cache)
- Скачивает файлы в исходную структуру директорий

Phase 2 (Rewrite): Пост-обработка после завершения
- Читает каждый HTML/CSS файл
- Заменяет ссылки используя registry из кеша
- Конвертирует в относительные пути (опция -K0 по умолчанию)
```

**Ключевой инсайт:** HTTrack **никогда** не модифицирует DOM в памяти. Он работает с сохраненными файлами на диске после завершения crawl'а .

**Обработка относительных URL:**
- При парсинге: `new URL("./css/style.css", baseUrl)` → абсолютный URL
- В registry ключом является **нормализованный абсолютный URL**
- При рерайте: заменяет на относительный путь от текущего файла к целевому

## 2. Wget (--convert-links) — Deferred Rewriting

**Подход:** Конвертация ссылок происходит **только после завершения всей загрузки** 

```c
// Из исходников wget (convert.c):
/* This function is called when the retrieval is done to convert the 
   links that have been downloaded. It has to be called at the end of
   the retrieval, because only then does Wget know conclusively which 
   URLs have been downloaded, and which not... */

convert_all_links();  // Вызывается перед exit()
cleanup();
exit();
```

**Почему так:** Wget не знает заранее, какие файлы будут успешно скачаны (404, редиректы). Рерайт делается в самом конце, когда известен полный набор загруженных ресурсов .

**Алгоритм конвертации:**
1. Сканирует все скачанные HTML/CSS файлы
2. Находит ссылки (теги `<a>`, `<img>`, `url()` в CSS)
3. Если целевой URL есть в множестве скачанных → рерайтит в относительный путь
4. Если нет → оставляет оригинальный URL (или заменяет на error page)

## 3. SingleFile — Inline Rewriting

**Подход:** Поскольку это браузерное расширение, оно работает с **живым DOM** после полного рендера 

```
1. Ждет полной загрузки страницы (включая lazy images)
2. Обрабатывает DOM:
   - Извлекает ресурсы (картинки, CSS, fonts)
   - Конвертирует в base64 data URI или blob URLs
   - Инлайнит CSS (заменяет @import и url() на base64)
3. Сохраняет как один HTML файл
```

**Ограничение:** SingleFile создает **single-file archive**, а не структуру сайта. Подходит для одной страницы, но не для многостраничного сайта с навигацией.

## Сравнение подходов к маппингу URL

| Инструмент | Ключ в Registry | Значение | Рерайт |
|------------|----------------|----------|---------|
| **HTTrack** | `https://site.com/css/style.css` | `site.com/css/style.css` | Относительный путь |
| **Wget** | `https://site.com/css/style.css` | `./css/style.css` | Относительный путь |
| **SingleFile** | `https://site.com/img.png` | `data:image/png;base64,iVBOR...` | Data URI |

## Рекомендация для Srappy: Гибридный подход

Учитывая, что Srappy использует **Playwright** (браузер), оптимальная стратегия:

### Phase 1: Discovery (в браузере)
```typescript
// При извлечении ассетов из DOM
const href = await link.getAttribute('href'); // "./css/style.css"
const absoluteUrl = new URL(href, pageUrl).href; // "https://site.com/css/style.css"
const localPath = generateLocalPath(absoluteUrl); // "assets/css/style.css"

// Сохраняем в registry ОБА представления
registry.set(absoluteUrl, localPath);     // Для внешних ссылок
registry.set(href, localPath);            // Для exact match
```

### Phase 2: Snapshot Rewriting (после page.content())
```typescript
// Получаем финальный HTML (после hydration)
let html = await page.content();

// Заменяем ВСЕ формы URL на локальные пути
html = rewriteUrls(html, (url) => {
  const absolute = new URL(url, pageUrl).href;
  return registry.get(absolute) || registry.get(url) || url;
});
```

### Phase 3: CSS Processing (PostCSS)
```typescript
// Для каждого скачанного CSS файла
const css = await fs.readFile(cssPath, 'utf8');
const processed = await postcss([
  urlRewritePlugin({ registry, baseUrl: cssUrl })
]).process(css, { from: cssPath });
```

## Почему не "Immediate Replacement" (как предлагалось ранее)

1. **Hydration conflict:** Если заменить `href` в HTML строке, но React/Vue еще не сделал hydrate, при hydration ссылки восстановятся из виртуального DOM
2. **Dynamic imports:** Webpack runtime может подгружать чанки асинхронно после "завершения" загрузки
3. **Service Workers:** Они могут перехватывать запросы и кэшировать оригинальные URL

**Вывод:** Двухфазный подход HTTrack/Wget (discovery → rewrite) является **industry standard** для многостраничных сайтов. Для Srappy рекомендуется адаптировать его с учетом SPA-специфики (ожидание полного рендера перед Phase 2).