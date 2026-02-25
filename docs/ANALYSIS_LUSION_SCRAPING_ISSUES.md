# Анализ проблем скраппинга lusion.co

**Дата:** 2026-02-21  
**Версия:** 1.0  
**Статус:** В процессе исследования

---

## Обзор проблем

После скраппинга https://lusion.co выявлены следующие критические проблемы:

| # | Проблема | Приоритет | Статус |
|---|----------|-----------|--------|
| 1 | Slot-machine эффект дублирует буквы | 🔴 HIGH | 🔍 Исследуется |
| 2 | NEXT PAGE навигация не работает | 🔴 HIGH | 🔍 Исследуется |
| 3 | WebGL буквы обрезаны | 🔴 HIGH | 🔍 Исследуется |
| 4 | CDP Fetch interceptor TLS ошибки | 🟡 MEDIUM | 🔍 Исследуется |
| 5 | Отсутствуют критические ресурсы | 🔴 HIGH | ✅ Частично исправлено |

---

## 1. Slot-machine эффект дублирует буквы

### Симптом

```
DOM Path: div#ui > div#page-container > ... > div.project-item-footer
HTML Element: <div class="project-item-footer">
  WEB • DESIGN • DEVELOPMENT • 3D M M M M M M M M M M M M M M M M e e e e e e e e e e e e e e e e t t t t t t t t t t t t t t t t a a a a a a a a a a a a a a a a : : : : : : : : : : : : : : : : S S S S
</div>
```

### Ожидаемое поведение

```
WEB • DESIGN • DEVELOPMENT • 3D Meta: S
```

### Анализ

Lusion.co использует сложный **slot-machine эффект** для анимации текста:
- Каждая буква дублируется 16+ раз с разной прозрачностью
- CSS анимация показывает/скрывает буквы последовательно
- JavaScript управляет timing анимации

### Причина проблемы

`AnimationStateReset` захватывает HTML **во время выполнения анимации**:
1. JS загружает страницу
2. Slot-machine анимация стартует
3. `page.content()` вызывается в случайный момент
4. Буквы в промежуточном состоянии (множество span'ов)

### Файлы для исследования

- `src/crawler/handlers/AnimationStateReset.ts`
- `src/crawler/handlers/PageHandler.ts` (timing захвата)
- `src/crawler/handlers/SmartWait.ts`

### Возможные решения

1. **Ждать завершения CSS анимаций** — добавить `animationend` listener
2. **Форсировать финальное состояние** — инжектить CSS который останавливает анимацию
3. **Пост-обработка HTML** — удалить дубликаты span'ов

---

## 2. NEXT PAGE навигация не работает

### Симптом

```
DOM Path: div#ui > div#page-container > ... > div#scroll-nav-next
HTML Element: <div id="scroll-nav-next">NEXT PAGE</div>
Position: top=634px, left=850px, width=200px, height=17px
```

Клик на "NEXT PAGE" не вызывает переход на следующую страницу.

### Анализ

Lusion.co использует **SPA навигацию**:
- Клик обрабатывается JavaScript
- `history.pushState()` меняет URL
- Контент загружается динамически
- `scroll-nav-next` связан с project ID через data attributes

### Возможные причины

1. **JS event handlers не привязаны** — Service Worker не выполняет JS
2. **Отсутствует project data** — данные для навигации не загружены
3. **CSS pointer-events** — родительский элемент блокирует клики
4. **data-cursor-element-id конфликт** — кастомный курсор перехватывает события

### Файлы для исследования

- `src/output/ServiceWorkerGenerator.ts`
- `src/assets/AssetUrlRegistry.ts`
- `scraped/lusion-co-21-1244/sw.js`

### Возможные решения

1. **Преобразовать SPA ссылки в обычные** — заменить `data-id` на `href`
2. **Сохранить project mapping** — создать JSON с маппингом проектов
3. **Исправить Service Worker** — обрабатывать навигационные запросы

---

## 3. WebGL буквы обрезаны

### Симптом

```
DOM Path: div#ui > div#page-container > ... > div#end-section-content-crosses
HTML Element: <div id="end-section-content-crosses"></div>
Position: top=168px, left=273px, width=819px, height=429px
```

Буквы в секции обрезаны или не отображаются.

### Анализ

Lusion.co использует **Three.js для рендеринга 3D букв**:
- WebGL canvas рендерит буквы
- Модели загружаются из `.buf` файлов
- Текстуры и материалы применяются динамически
- Canvas позиционируется через CSS

### Возможные причины

1. **Отсутствуют .buf модели** — WebGL не может загрузить геометрию
2. **Отсутствуют текстуры** — материалы не применяются
3. **Canvas не захватывается** — только `<canvas>` элемент без содержимого
4. **CSS overflow: hidden** — контейнер обрезает контент

### Критические ресурсы для проверки

```
assets/models/about/logo_text.buf
assets/models/about/letter_placements.buf
assets/models/home/cross.buf
assets/textures/home/matcap.exr
```

### Возможные решения

1. **Убедиться что все .buf файлы скачаны** — проверить CDP capture
2. **Сохранить canvas как изображение** — `canvas.toDataURL()`
3. **Добавить fallback изображение** — рендерить WebGL offline

---

## 4. CDP Fetch interceptor TLS ошибки

### Симптом

```
[WARN] Fetch interceptor error {"url":"https://vod-adaptive-ak.vimeocdn.com/...",
  "error":"route.fetch: Client network socket disconnected before secure TLS connection was established"}
```

Множественные ошибки при попытке перехватить запросы к Vimeo CDN.

### Анализ

CDP Fetch domain перехватывает **все** запросы, включая:
- Vimeo video streaming (HLS/DASH)
- Vimeo playlist.json (metadata)
- Cross-origin requests с signed URLs

Проблема возникает когда:
1. Страница закрывается до завершения TLS handshake
2. Vimeo URL имеет истёкший signature
3. Request timeout превышен (120s)

### Затронутые файлы

- `src/crawler/interceptors/CdpNetworkCapture.ts`
- `src/crawler/interceptors/ResourceInterceptor.ts`

### Возможные решения

1. **Игнорировать streaming endpoints** — фильтровать video CDN URLs
2. **Сократить timeout** — не ждать 120s для streaming
3. **Graceful error handling** — не логировать expected failures
4. **Фильтровать по content-type** — не перехватывать video/audio

---

## 5. Отсутствуют критические ресурсы

### Сравнение с reference

| Категория | lusion-refactor6 | lusion-co-21-1244 | Разница |
|-----------|------------------|-------------------|---------|
| models/   | 66 файлов        | ~20 файлов        | -70%    |
| audios/   | 5+ файлов        | 0 файлов          | -100%   |
| textures/ | 30+ файлов       | 2 файла           | -93%    |
| fonts/    | 12 файлов        | 12 файлов         | ✅      |
| projects/ | 30+ папок        | 17 папок          | -43%    |

### Исправления (выполненные)

1. ✅ Добавлен `preNavigationHooks` для early CDP attach
2. ✅ Отключён JsAnalyzer (генерировал phantom URLs)
3. ✅ Добавлена очистка Dataset между запусками

### Оставшиеся проблемы

- [ ] Аудио файлы не захватываются (CDP не перехватывает `<audio>`)
- [ ] Часть .buf моделей отсутствует
- [ ] textures/home/ и textures/reel/ папки пустые

---

## План исправлений

### Фаза 1: Критические ресурсы

1. **Улучшить CDP capture для audio/video**
   - Добавить обработку `<audio>` и `<video>` elements
   - Перехватывать blob: URLs

2. **Валидация скачанных файлов**
   - Проверять что .buf файлы не пустые
   - Сравнивать размер с reference

### Фаза 2: Визуальные проблемы

3. **Исправить AnimationStateReset**
   - Ждать завершения CSS animations
   - Форсировать финальное состояние slot-machine

4. **Исправить WebGL рендеринг**
   - Сохранять canvas как fallback image
   - Проверять наличие всех .buf моделей

### Фаза 3: Навигация

5. **Исправить SPA навигацию**
   - Преобразовать data-id в href
   - Создать manifest.json с routing

6. **Улучшить Service Worker**
   - Обрабатывать все типы навигации
   - Добавить offline fallback

---

## Файлы проекта

### Исходный код

```
src/crawler/
├── handlers/
│   ├── AnimationStateReset.ts   ← Slot-machine fix
│   ├── PageHandler.ts           ← Timing fix
│   └── SmartWait.ts             ← Animation wait
├── interceptors/
│   ├── CdpNetworkCapture.ts     ← TLS error fix
│   └── ResourceInterceptor.ts   ← Audio/video capture
└── CrawleeAdapter.ts            ← preNavigationHooks ✅

src/output/
├── ServiceWorkerGenerator.ts    ← Navigation fix
└── OutputWriter.ts

src/assets/
├── AssetRegistry.ts             ← JsAnalyzer disabled ✅
└── AssetDownloader.ts
```

### Reference данные

```
scraped/lusion-refactor6/        ← Эталонный скрап (195 файлов)
scraped/lusion-co-21-1244/       ← Текущий скрап (~68 файлов)
```

---

## Метрики успеха

| Метрика | До | После | Цель |
|---------|-----|-------|------|
| Всего файлов | 68 | ? | 195+ |
| models/*.buf | 20 | ? | 66 |
| audios/*.ogg | 0 | ? | 5+ |
| Slot-machine | ❌ | ? | ✅ |
| NEXT PAGE | ❌ | ? | ✅ |
| WebGL буквы | ❌ | ? | ✅ |

---

## История изменений

| Дата | Изменение |
|------|-----------|
| 2026-02-21 | Создан документ |
| 2026-02-21 | Добавлен preNavigationHooks для CDP |
| 2026-02-21 | Отключён JsAnalyzer (phantom URLs) |
| 2026-02-21 | Добавлена очистка Dataset |

---

## Ссылки

- [Crawlee Documentation](https://crawlee.dev/api/playwright-crawler/)
- [Chrome DevTools Protocol](https://chromedevtools.github.io/devtools-protocol/)
- [Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)
- [Three.js Documentation](https://threejs.org/docs/)
