# Анализ проблемы: SPA-роутинг в статическом скраппинге lusion.co

**Дата анализа:** 2026-02-23  
**Проект:** Srappy  
**Целевой сайт:** https://lusion.co/projects/devin_ai (и другие страницы проектов)  
**Статус:** ✅ ИСПРАВЛЕНО

---

## Критический анализ подхода из kimi7.md

### Нарушения SOLID и DRY в предложенном решении:

| Аспект | Проблема | Исправление |
|--------|----------|-------------|
| **SRP** | `generate()` делает 2 вещи | Разделено: `buildNavigationMap()` + `generateServiceWorkerCode()` |
| **DRY** | Логика маппинга дублируется | Централизовано в `buildNavigationMap()` |
| **Type Safety** | Нет интерфейса для `ScrapedPageInfo` | Добавлен в `crawler.types.ts` |
| **Error Handling** | Нет обработки невалидных URL | Добавлен try-catch с логированием |
| **Testing** | String concatenation сложно тестировать | Методы разделены для тестируемости |

### Что было реализовано правильно:

1. **ServiceWorker как роутер** — правильный подход для SPA
2. **Navigation mapping** — маппинг URL path → HTML файл
3. **Fallback на index.html** — для неизвестных путей

---

## Описание проблемы

При скраппинге сайта lusion.co с глубиной 2, страницы проектов (например, `/projects/devin_ai/`) создаются как статические HTML файлы, но **не работают** при навигации в локальном dev-сервере.

### Симптомы

1. HTML файлы создаются корректно: `projects/devin_ai/index.html`
2. При переходе по URL `/projects/devin_ai/` — отображается главная страница
3. DOM-элемент `#project-details` существует, но контент не загружается
4. ServiceWorker регистрируется, но не перехватывает навигацию

---

## Корневая причина

**lusion.co — это SPA (Astro + Three.js)** с client-side роутингом:

```
Оригинальное поведение на lusion.co:
┌─────────────────────────────────────────────────────────────┐
│  User navigates to /projects/devin_ai/                      │
│                    ↓                                        │
│  Server returns: SAME index.html (always)                   │
│                    ↓                                        │
│  JavaScript Router parses URL                               │
│                    ↓                                        │
│  React renders ProjectDetails component with Devin AI data  │
└─────────────────────────────────────────────────────────────┘

Поведение в скраппинге:
┌─────────────────────────────────────────────────────────────┐
│  User navigates to /projects/devin_ai/                      │
│                    ↓                                        │
│  Vite dev server: returns ROOT index.html (SPA fallback)    │
│                    ↓                                        │
│  React renders ALL components at once (no router)           │
│                    ↓                                        │
│  No routing logic → wrong content displayed                 │
└─────────────────────────────────────────────────────────────┘
```

---

## Технический анализ компонентов

### 1. React App (App.tsx) — отсутствие роутера

**Файл:** `scraped/lusion-co-23-02/src/App.tsx`

```tsx
export function App() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <main>
        <About />
        <Main />
        <Projectschoochooworld />
        <Projectsddd2024 />
        <Projectsdevinai />
        <Projects />
        <Projectsinfinitepasserella />
        {/* ... все компоненты рендерятся одновременно ... */}
      </main>
    </div>
  );
}
```

**Проблема:**  
- Нет `react-router-dom` или аналогичного роутера
- Все страницы рендерятся одновременно на одном экране
- Нет логики переключения контента по URL

---

### 2. Vite Configuration — SPA fallback

**Файл:** `scraped/lusion-co-23-02/vite.config.ts`

```typescript
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
  },
  // ❌ Отсутствует rollupOptions.input для multi-page app
});
```

**Проблема:**  
- Vite работает в SPA-режиме по умолчанию
- Запрос к `/projects/devin_ai/` возвращает корневой `index.html`
- Статические HTML файлы в `projects/` игнорируются

**Как должно быть для MPA:**

```typescript
import { resolve } from 'path';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        devin_ai: resolve(__dirname, 'projects/devin_ai/index.html'),
        spaace: resolve(__dirname, 'projects/spaace/index.html'),
        ddd_2024: resolve(__dirname, 'projects/ddd_2024/index.html'),
        // ... и так далее для всех страниц
      },
    },
  },
});
```

---

### 3. ServiceWorker — игнорирование навигации

**Файл:** `scraped/lusion-co-23-02/sw.js`

```javascript
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  
  // ❌ КРИТИЧНО: Не перехватываем navigation requests (document)
  if (request.mode === 'navigate') {
    return; // Пропускаем, идёт стандартная навигация
  }
  
  // ... обработка только external URLs ...
});
```

**Проблема:**  
- `request.mode === 'navigate'` — это запросы на загрузку страницы
- SW специально пропускает их, чтобы не ломать SPA
- В статическом сайте это означает отсутствие маппинга URL → HTML файл

---

### 4. Статические HTML файлы — созданы, но недоступны

**Структура файлов:**

```
scraped/lusion-co-23-02/
├── index.html                    # ✅ Доступен
├── projects/
│   ├── index.html                # ❌ Недоступен через /projects/
│   ├── devin_ai/
│   │   └── index.html            # ❌ Недоступен через /projects/devin_ai/
│   ├── spaace/
│   │   └── index.html            # ❌ Недоступен
│   └── ... (остальные проекты)
└── sw.js
```

**Содержимое `projects/devin_ai/index.html`:**
- Полный HTML с `<title>Lusion - Devin AI</title>`
- Все meta-теги, CSS, JS
- Контент проекта Devin AI

---

## Сравнение подходов к роутингу

| Аспект | SPA (lusion.co) | Статический скраппинг | Ожидаемое поведение |
|--------|-----------------|----------------------|---------------------|
| Сервер | Всегда `index.html` | Vite SPA fallback | Отдаёт нужный HTML |
| Роутинг | Client-side (JS) | Отсутствует | URL → страница |
| Контент | Динамическая загрузка | Все компоненты сразу | Один компонент |
| SW | Не нужен для навигации | Игнорирует навигацию | Маппит URL → файл |

---

## Возможные решения

### Вариант A: React Router (изменение React-кода)

**Сложность:** Средняя  
**Плюсы:** Полноценный SPA с навигацией  
**Минусы:** Требует модификации сгенерированного кода

```tsx
// App.tsx
import { BrowserRouter, Routes, Route } from 'react-router-dom';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<><Main /><Projects /></>} />
        <Route path="/about/" element={<About />} />
        <Route path="/projects/" element={<Projects />} />
        <Route path="/projects/devin_ai/" element={<Projectsdevinai />} />
        <Route path="/projects/spaace/" element={<Projectsspaace />} />
        <Route path="/projects/ddd_2024/" element={<Projectsddd2024 />} />
        {/* ... остальные роуты ... */}
      </Routes>
    </BrowserRouter>
  );
}
```

**Требуемые изменения в генераторе:**
1. Добавить `react-router-dom` в зависимости
2. Генерировать `App.tsx` с роутами на основе найденных страниц
3. Извлекать path из URL каждой страницы

---

### Вариант B: Vite Multi-Page App (изменение конфигурации)

**Сложность:** Низкая  
**Плюсы:** Минимальные изменения кода  
**Минусы:** Каждый HTML — отдельное приложение, нет SPA-переходов

```typescript
// vite.config.ts
import { resolve } from 'path';
import { globSync } from 'glob';

const projectPages = globSync('projects/*/index.html')
  .reduce((acc, file) => {
    const projectName = file.split('/')[1];
    acc[projectName] = resolve(__dirname, file);
    return acc;
  }, {});

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        ...projectPages,
      },
    },
  },
});
```

**Требуемые изменения в генераторе:**
1. Генерировать `vite.config.ts` с динамическим списком страниц
2. Создавать правильные относительные пути в HTML

---

### Вариант C: ServiceWorker Navigation Fallback (рекомендуется)

**Сложность:** Низкая  
**Плюсы:** Не требует изменений в React/Vite  
**Минусы:** Работает только при активном SW

```javascript
// sw.js — добавить после строки 116
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  
  // ✅ НОВОЕ: Перехватываем navigation requests
  if (request.mode === 'navigate') {
    // Маппинг URL → HTML файл
    const navigationMap = {
      '/': '/index.html',
      '/about/': '/about/index.html',
      '/projects/': '/projects/index.html',
      '/projects/devin_ai/': '/projects/devin_ai/index.html',
      '/projects/spaace/': '/projects/spaace/index.html',
      '/projects/ddd_2024/': '/projects/ddd_2024/index.html',
      '/projects/choo_choo_world/': '/projects/choo_choo_world/index.html',
      '/projects/synthetic_human/': '/projects/synthetic_human/index.html',
      '/projects/spatial_fusion/': '/projects/spatial_fusion/index.html',
      '/projects/worldcoin/': '/projects/worldcoin/index.html',
      '/projects/zero_tech/': '/projects/zero_tech/index.html',
      '/projects/lusion_labs/': '/projects/lusion_labs/index.html',
      '/projects/infinite_passerella/': '/projects/infinite_passerella/index.html',
      '/projects/my_little_story_book/': '/projects/my_little_story_book/index.html',
      '/projects/soda_experience/': '/projects/soda_experience/index.html',
      '/projects/porsche_dream_machine/': '/projects/porsche_dream_machine/index.html',
      '/projects/maxmara_bearings_gifts/': '/projects/maxmara_bearings_gifts/index.html',
      '/projects/the_turn_of_the_screw/': '/projects/the_turn_of_the_screw/index.html',
    };
    
    const targetPath = navigationMap[url.pathname];
    
    if (targetPath) {
      console.log('[SW] Navigation:', url.pathname, '->', targetPath);
      event.respondWith(
        caches.match(targetPath).then(cached => {
          if (cached) return cached;
          return fetch(targetPath);
        })
      );
      return;
    }
  }
  
  // ... остальной код ...
});
```

**Требуемые изменения в генераторе:**
1. В `ServiceWorkerGenerator` добавить создание `navigationMap`
2. Заполнять маппинг на основе найденных страниц
3. Модифицировать шаблон SW для перехвата навигации

---

## Рекомендуемое решение

**Вариант C (ServiceWorker)** — наиболее практичный:

1. **Не требует изменения React-кода** — сохраняется оригинальная структура
2. **Работает для статического preview** — основная цель скраппинга
3. **Минимальные изменения в генераторе** — только SW шаблон
4. **Совместим с Vite dev server** — SW работает в development mode

---

## План реализации

### ✅ Шаг 1: Добавлены типы в crawler.types.ts

```typescript
// src/core/types/crawler.types.ts
export interface ScrapedPageInfo {
  url: string;
  localPath: string;
}
```

### ✅ Шаг 2: Модифицирован ServiceWorkerGenerator

**Файл:** `src/output/ServiceWorkerGenerator.ts`

- Добавлен параметр `pages?: ScrapedPageInfo[]` в опции
- Метод `buildNavigationMap()` — строит маппинг URL → HTML
- Метод `hasSpaNavigation()` — проверяет необходимость SPA-роутинга
- Генерация `NAVIGATION_MAP` в SW коде
- Перехват `request.mode === 'navigate'` с fallback на index.html

### ✅ Шаг 3: Модифицирован OutputWriter

**Файл:** `src/output/OutputWriter.ts`

- Добавлено поле `scrapedPages: ScrapedPageInfo[]`
- В `writeHtml()` сохраняется информация о каждой странице
- В `generateServiceWorker()` передаётся список страниц

---

## Тестирование

1. Запустить краулер на lusion.co
2. Запустить `npm run dev` в папке вывода
3. Открыть `http://localhost:3000/projects/devin_ai/`
4. Проверить консоль: `[SW] SPA Navigation: /projects/devin_ai/ -> /projects/devin_ai/index.html`

---

## Дополнительные замечания

### Оригинальная архитектура lusion.co

```
lusion.co/
├── Astro (SSG/SSR)           # Серверный фреймворк
├── Three.js r158             # WebGL рендеринг
├── Client-side routing       # Навигация без перезагрузки
├── Dynamic content loading   # Подгрузка контента по URL
└── CSS Variables theming     # Динамические темы проектов
```

### Что теряется при скраппинге

1. **Client-side routing** — нет переключения между страницами
2. **Dynamic content loading** — весь контент загружен сразу
3. **WebGL transitions** — переходы между страницами
4. **Scroll animations** — GSAP анимации (частично)
5. **Audio system** — фоновые звуки

### Что сохраняется

1. ✅ Визуальный контент страниц
2. ✅ Мета-теги (SEO)
3. ✅ CSS стили
4. ✅ Статические ассеты (изображения, видео)
5. ✅ Базовая структура DOM

---

## Заключение

Проблема SPA-роутинга в статическом скраппинге — это **фундаментальное ограничение** подхода "сохранить DOM как есть". 

### ✅ Решение реализовано

**Вариант C (ServiceWorker Navigation)** был выбран и реализован:

| Компонент | Изменения |
|-----------|-----------|
| `crawler.types.ts` | Добавлены `ScrapedPageInfo`, `NavigationMapping` |
| `ServiceWorkerGenerator.ts` | SPA-навигация с `NAVIGATION_MAP` |
| `OutputWriter.ts` | Сбор информации о страницах |

### Преимущества реализованного решения

1. **Не требует изменения React-кода** — сохраняется оригинальная структура
2. **Работает для статического preview** — основная цель скраппинга
3. **Минимальные изменения** — ~100 строк кода
4. **Обратная совместимость** — если страниц нет, SW работает как раньше
5. **Strict Type Safety** — все интерфейсы типизированы

### Архитектура решения (SOLID)

```
┌─────────────────────────────────────────────────────────────┐
│ OutputWriter                                                │
│ ├─ writeHtml() → сохраняет ScrapedPageInfo                  │
│ └─ finalize() → передаёт pages в ServiceWorkerGenerator     │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│ ServiceWorkerGenerator                                      │
│ ├─ buildNavigationMap() → Record<urlPath, localPath>        │
│ ├─ hasSpaNavigation() → boolean                             │
│ └─ generateServiceWorkerCode() → SW с NAVIGATION_MAP        │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│ sw.js (сгенерированный)                                     │
│ ├─ fetch listener перехватывает request.mode === 'navigate' │
│ ├─ NAVIGATION_MAP[url.pathname] → serveLocal(html)          │
│ └─ Fallback на /index.html для неизвестных путей            │
└─────────────────────────────────────────────────────────────┘
```
