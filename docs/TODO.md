# 🚀 Srappy TODO — Roadmap

**Последнее обновление:** 2026-02-22
**Версия:** 3.1 (реализован Component Detection)

---

## 📋 Статус проектов

| Проект | Статус | Приоритет |
|--------|--------|-----------|
| Core Scraping | ✅ Готов | Stable |
| WebGL/CSS-in-JS | ✅ Готов | Stable |
| AI Integration | 🔴 Не начат | **HIGH** |
| **Component Detection** | ✅ Готов | ~~HIGH~~ |
| React Generation | 🔴 Не начат | **MEDIUM** |
| **Firecrawl Features** | ✅ Готов (частично) | ~~HIGH~~ |

---

## 🤖 PHASE 1: AI Integration (HIGH PRIORITY)

### 1.1 Provider Management

**Источник:** `useful-code/open-loveable/lib/ai/provider-manager.ts`

**Задачи:**

- [ ] Создать `src/ai/ProviderManager.ts`
  - Унификация доступа к OpenAI, Anthropic, Groq, Google
  - Кэширование клиентов
  - Fallback логика по префиксам модели

**Реализация:**

```typescript
// src/ai/ProviderManager.ts
import { createGroq } from '@ai-sdk/groq';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';

type ProviderName = 'openai' | 'anthropic' | 'groq' | 'google';

const clientCache = new Map<string, ProviderClient>();

export function getProviderForModel(modelId: string): ProviderResolution {
  // 1) Check explicit config
  // 2) Auto-detect by prefix (anthropic/, openai/, google/)
  // 3) Default to Groq
}
```

**Зависимости:**

```bash
npm install @ai-sdk/openai @ai-sdk/anthropic @ai-sdk/groq @ai-sdk/google ai
```

---

### 1.2 Streaming Response Handler

**Источник:** `useful-code/open-loveable/app/api/generate-ai-code-stream/route.ts`

**Задачи:**

- [ ] Создать `src/ai/StreamingHandler.ts`
  - Server-Sent Events (SSE) для real-time прогресса
  - Обнаружение package imports
  - Парсинг file boundaries (`<file path="...">`)
  - Truncation recovery

**Реализация:**

```typescript
// src/ai/StreamingHandler.ts
export async function streamGeneration(
  prompt: string,
  onProgress: (data: ProgressData) => void
): Promise<GeneratedCode> {
  const result = await streamText({
    model: provider(modelId),
    messages: [...]
  });

  for await (const textPart of result.textStream) {
    // 1. Detect packages
    if (text.includes('import') && text.includes('from')) {
      onProgress({ type: 'package', packages: extractPackages(text) });
    }

    // 2. Detect file boundaries
    if (text.includes('<file path="')) {
      onProgress({ type: 'component', name: extractFilePath(text) });
    }

    // 3. Stream content
    onProgress({ type: 'stream', text: textPart });
  }
}
```

---

## 🧩 PHASE 2: Component Detection ✅ РЕАЛИЗОВАНО

### 2.1 HTML Component Detector ✅

**Файл:** `src/analysis/HtmlComponentDetector.ts`

**Реализовано:**

- [x] Semantic elements: `<header>`, `<footer>`, `<nav>`, `<main>`, `<aside>`, `<article>`, `<section>`
- [x] Class patterns: hero, features, testimonials, pricing, contact, gallery, about, faq, cta, card, modal, slider, button, logo
- [x] Data attributes: `data-section`, `data-component`, `role="region"`
- [x] Playwright `page.evaluate()` - БЕЗ новых зависимостей

---

### 2.2 CSS Token Extractor ✅

**Файл:** `src/analysis/CssTokenExtractor.ts`

**Реализовано:**

- [x] Colors: `--color-*`, `--primary`, `--accent`, `--bg-*`, `--text-*`
- [x] Spacing: `--spacing-*`, `--gap-*`, `--pad-*`
- [x] Typography: `--font-*`, `--text-*`, `--type-*`
- [x] Radii: `--radius-*`, `--border-radius-*`
- [x] Shadows: `--shadow-*`, `--elevation-*`
- [x] PostCSS parsing + regex fallback

---

### 2.3 Branding Extractor ✅

**Файл:** `src/analysis/BrandingExtractor.ts`

**Реализовано (SRP - каждый экстрактор отдельно):**

- [x] **ColorExtractor** - цвета из CSS vars, meta theme-color, frequency analysis
- [x] **FontExtractor** - шрифты из CSS, Google Fonts links
- [x] **LogoExtractor** - логотип (см. паттерны ниже)
- [x] Brand name: og:site_name > title > h1 > domain
- [x] Color scheme detection: dark/light

**LogoExtractor паттерны:**

| Паттерн | Приоритет | Пример |
|---------|-----------|--------|
| `<img class="logo">` | HIGH | `<img class="site-logo" src="...">` |
| `<svg class="logo">` | HIGH | inline SVG |
| `<link rel="icon">` | MEDIUM | favicon (32x32) |
| `<link rel="apple-touch-icon">` | MEDIUM | iOS icon (180x180) |

---

### 2.4 Tailwind Mapper ✅

**Файл:** `src/analysis/TailwindMapper.ts`

**Реализовано (OCP - стратегии):**

- [x] **FlexboxMappingStrategy** - display, flex-direction, justify, align, gap
- [x] **SpacingMappingStrategy** - padding, margin, gap (rem → Tailwind scale)
- [x] **TypographyMappingStrategy** - font-weight, text-align, font-size, line-height
- [x] **PositionSizingStrategy** - position, width, height, overflow, z-index
- [x] Tailwind config generation from DesignTokens

---

### 2.5 DI Integration ✅

**Файл:** `src/di/container.ts`

**Реализовано:**

- [x] `componentDetector: IHtmlComponentDetector`
- [x] `brandingExtractor: IBrandingExtractor`
- [x] `cssTokenExtractor: ICssTokenExtractor`
- [x] `tailwindMapper: ITailwindMapper`

---

## ⚛️ PHASE 3: React Generation (MEDIUM PRIORITY)

### 3.1 HTML → JSX Converter

**Задачи:**

- [ ] Создать `src/generation/HtmlToJsxConverter.ts`

**Трансформации:**

- `class` → `className`
- `for` → `htmlFor`
- `style="..."` → `style={{...}}`
- Self-closing tags

### 3.2 Component File Generator

**Задачи:**

- [ ] Создать `src/generation/ComponentGenerator.ts`
- [ ] Создать `src/generation/TailwindConfigGenerator.ts`
- [ ] Создать `src/generation/PackageJsonGenerator.ts`
