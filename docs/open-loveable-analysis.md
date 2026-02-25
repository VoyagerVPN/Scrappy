# 📊 Анализ Open Lovable: Полное руководство по интеграции практик в Srappy

**Дата анализа:** 2025-01-15  
**Версия open-loveable:** Latest (commit main)  
**Цель:** Извлечение полезных паттернов для конвертации scraped сайтов в React компоненты

---

## 📑 Оглавление

1. [Overview](#overview)
2. [Архитектура Open Lovable](#архитектура-open-lovable)
3. [Ключевые модули](#ключевые-модули)
4. [Сравнение со Srappy](#сравнение-со-srappy)
5. [Практики для интеграции](#практики-для-интеграции)
6. [AI Integration](#ai-integration)
7. [Пайплайн конвертации](#пайплайн-конвертации)
8. [Рекомендации по реализации](#рекомендации-по-реализации)

---

## 1. Overview

### Что такое Open Lovable?

Open Lovable — это open-source AI-powered инструмент для клонирования веб-сайтов в React/Next.js приложения. Основан на Firecrawl API для scraping и использует AI модели (GPT, Claude, Groq, Gemini) для генерации кода.

### Ключевые характеристики

```
┌─────────────────────────────────────────────────────────┐
│              OPEN LOVABLE ARCHITECTURE                   │
└─────────────────────────────────────────────────────────┘

Input:  URL → Firecrawl API → Scraped Content
Process: AI Analysis → Context Selection → Code Generation
Output: React/Next.js App with Tailwind CSS
```

### Отличия от Srappy

| Характеристика | Open Lovable | Srappy |
|----------------|--------------|--------|
| **Scraping метод** | Firecrawl API (cloud) | Playwright browser (local) |
| **WebGL support** | ❌ Нет | ✅ Полный (CDP + Interceptor) |
| **CSS-in-JS** | ❌ Не извлекает | ✅ CssInJsExtractor |
| **JS Structure analysis** | ✅ FileParser | ❌ Отсутствует |
| **Component boundaries** | ✅ Regex-based | ❌ Не определяет |
| **Live preview** | ✅ Vercel Sandbox | ✅ Electron preview |

---

## 2. Архитектура Open Lovable

### Общая схема

```
┌──────────────────────────────────────────────────────────────────────┐
│                         OPEN LOVABLE PIPELINE                         │
└──────────────────────────────────────────────────────────────────────┘

┌─────────────┐    ┌─────────────┐    ┌─────────────┐    ┌─────────────┐
│   USER      │    │  FIRECRAWL  │    │   AI CODE   │    │   SANDBOX   │
│   INPUT     │───>│   SCRAPER   │───>│  GENERATOR  │───>│   RUNNER    │
└─────────────┘    └─────────────┘    └─────────────┘    └─────────────┘
      │                  │                  │                  │
      ▼                  ▼                  ▼                  ▼
┌─────────────┐    ┌─────────────┐    ┌─────────────┐    ┌─────────────┐
│  Prompt +   │    │  HTML +     │    │  XML File   │    │  Vercel/    │
│  Context    │    │  Markdown   │    │  Blocks     │    │  E2B Sandbox│
└─────────────┘    └─────────────┘    └─────────────┘    └─────────────┘
```

### Core модули

```
open-loveable/
├── lib/
│   ├── ai/
│   │   └── provider-manager.ts      # Унификация AI провайдеров
│   ├── file-parser.ts               # Regex-based JS analysis
│   ├── context-selector.ts          # Умный выбор файлов для AI
│   ├── edit-intent-analyzer.ts      # Классификация intent пользователя
│   ├── file-search-executor.ts      # Поиск кода в файлах
│   ├── edit-examples.ts             # Примеры для обучения AI
│   ├── morph-fast-apply.ts          # Хирургическое редактирование
│   └── build-validator.ts           # Проверка сборки
├── types/
│   ├── file-manifest.ts             # Типы для карты проекта
│   ├── conversation.ts              # История диалога
│   └── sandbox.ts                   # Типы sandbox
├── config/
│   └── app.config.ts                # Централизованная конфигурация
└── styles/
    └── design-system/
        ├── colors.css               # CSS Variables + P3 support
        ├── typography.css
        └── animations.css
```

---

## 3. Ключевые модули

### 3.1 File Manifest System

**Файл:** `types/file-manifest.ts`

**Назначение:** Создаёт карту проекта с метаданными о каждом файле.

```typescript
interface FileManifest {
  files: Record<string, FileInfo>;
  routes: RouteInfo[];
  componentTree: ComponentTree;  // Зависимости между компонентами
  entryPoint: string;            // App.jsx
  styleFiles: string[];
  timestamp: number;
}

interface FileInfo {
  content: string;
  type: 'component' | 'page' | 'style' | 'config' | 'utility' | 'layout' | 'hook' | 'context';
  exports?: string[];
  imports?: ImportInfo[];
  componentInfo?: ComponentInfo;  // React-specific metadata
  lastModified: number;
}

interface ComponentInfo {
  name: string;
  hooks?: string[];              // useState, useEffect, etc
  hasState: boolean;
  childComponents?: string[];    // Components rendered inside
}
```

**Применение в Srappy:**
- Анализ scraped HTML → определение component boundaries
- Извлечение CSS → классификация как style/utility/layout
- Построение dependency graph между HTML-блоками

---

### 3.2 File Parser (JS Analysis)

**Файл:** `lib/file-parser.ts`

**Назначение:** Извлечение метаданных из JS/TS файлов через regex.

```typescript
// Извлечение imports
function extractImports(content: string): ImportInfo[] {
  const importRegex = /import\s+(?:(.+?)\s+from\s+)?['"](.+?)['"]/g;
  
  // Примеры:
  // import React from 'react' → { defaultImport: 'React', source: 'react' }
  // import { useState } from 'react' → { imports: ['useState'], source: 'react' }
}

// Извлечение React component info
function extractComponentInfo(content: string): ComponentInfo | undefined {
  // Определяет:
  // - Component name (function Header(), const Header = () =>)
  // - Hooks used (useState, useEffect, etc)
  // - Child components (<Navigation />, <Logo />)
  // - Has state
}

// Классификация типа файла
function determineFileType(filePath: string, content: string): FileInfo['type'] {
  // component, page, style, config, utility, layout, hook, context
}
```

**Regex patterns:**
```typescript
// Import detection
/import\s+(?:(.+?)\s+from\s+)?['"](.+?)['"]/g

// Function component
/(?:export\s+)?(?:default\s+)?function\s+([A-Z]\w*)\s*\(/

// Arrow function component  
/(?:export\s+)?(?:default\s+)?(?:const|let)\s+([A-Z]\w*)\s*=\s*(?:\([^)]*\)|[^=])*=>/

// Hooks
/use[A-Z]\w*/g

// Child components
/<([A-Z]\w*)[^>]*(?:\/?>|>)/g
```

**Важно:** JsParser работает только с **исходным** (не минифицированным) кодом. Для scraped сайтов (минифицированные бандлы) НЕ применим!

---

### 3.3 Edit Intent Analyzer

**Файл:** `lib/edit-intent-analyzer.ts`

**Назначение:** Классификация intent пользователя по regex-паттернам.

```typescript
enum EditType {
  UPDATE_COMPONENT = 'UPDATE_COMPONENT',    // "update the header"
  ADD_FEATURE = 'ADD_FEATURE',              // "add a videos page"
  FIX_ISSUE = 'FIX_ISSUE',                  // "fix the styling"
  REFACTOR = 'REFACTOR',                    // "reorganize code"
  FULL_REBUILD = 'FULL_REBUILD',            // "start over"
  UPDATE_STYLE = 'UPDATE_STYLE',            // "change colors"
  ADD_DEPENDENCY = 'ADD_DEPENDENCY'         // "install package"
}

const patterns: IntentPattern[] = [
  {
    patterns: [/add\s+(a\s+)?new\s+(\w+)\s+(page|section|component)/i],
    type: EditType.ADD_FEATURE,
    fileResolver: (prompt, manifest) => findFeatureInsertionPoints(prompt, manifest),
  },
  {
    patterns: [/update\s+(the\s+)?(\w+)\s+(component|section)/i],
    type: EditType.UPDATE_COMPONENT,
    fileResolver: (prompt, manifest) => findComponentByContent(prompt, manifest),
  },
  // ... еще 5 паттернов
];
```

**Пример работы:**
```
User: "Remove the 'Contact Us' button from the header"

Analysis:
1. Intent: UPDATE_COMPONENT
2. Keywords: ["Contact Us", "button", "header"]
3. Target files: ["src/components/Header.jsx"]
4. Confidence: 0.85

Search execution:
- Searching in Header.jsx...
- Found "Contact Us" at line 45
- Context: <button className="...">Contact Us</button>

Result: Edit Header.jsx at line 45
```

---

### 3.4 Context Selector

**Файл:** `lib/context-selector.ts`

**Назначение:** Умный выбор файлов для AI контекста.

```typescript
function selectFilesForEdit(
  userPrompt: string,
  manifest: FileManifest
): FileContext {
  const editIntent = analyzeEditIntent(userPrompt, manifest);
  
  // Primary files = то, что редактируем
  const primaryFiles = editIntent.targetFiles;
  
  // Context files = только для чтения
  const keyFiles = [
    findFile('App.jsx'),           // Точка входа
    findFile('tailwind.config'),   // Дизайн-система
    findFile('index.css'),         // Глобальные стили
    findFile('package.json'),      // Зависимости
  ];
  
  const contextFiles = allFiles.filter(f => !primaryFiles.includes(f));
  
  // Enhanced system prompt с context
  const systemPrompt = buildSystemPrompt(editIntent, primaryFiles, contextFiles);
  
  return { primaryFiles, contextFiles, systemPrompt, editIntent };
}
```

**Пример output:**
```typescript
{
  primaryFiles: ['src/components/Header.jsx'],
  contextFiles: [
    'src/App.jsx',
    'tailwind.config.js',
    'src/index.css',
    // ... остальные файлы
  ],
  systemPrompt: `
    ## Files to Edit
    - src/components/Header.jsx (Header component)
    
    ## Context Files (for reference only)
    - src/App.jsx
    - tailwind.config.js
    - ...
    
    ## Edit Type: UPDATE_COMPONENT
    Confidence: 85%
    
    Make ONLY the requested change. Do not modify other files.
  `
}
```

---

### 3.5 File Search Executor

**Файл:** `lib/file-search-executor.ts`

**Назначение:** Поиск кода в файлах с context extraction.

```typescript
interface SearchResult {
  filePath: string;
  lineNumber: number;
  lineContent: string;
  matchedTerm?: string;
  contextBefore: string[];  // 3 lines before
  contextAfter: string[];   // 3 lines after
  confidence: 'high' | 'medium' | 'low';
}

function executeSearchPlan(
  searchPlan: SearchPlan,
  files: Record<string, string>
): SearchExecutionResult {
  // 1. Search by terms
  for (const term of searchPlan.searchTerms) {
    // Case-insensitive search
    if (line.toLowerCase().includes(term.toLowerCase())) {
      // Extract context
      const contextBefore = lines.slice(i - 3, i);
      const contextAfter = lines.slice(i + 1, i + 4);
      
      // Determine confidence
      confidence = line.includes('function') ? 'high' : 'medium';
    }
  }
  
  // 2. Fallback search if no results
  if (results.length === 0 && fallbackSearch) {
    // Try fallback terms/patterns
  }
  
  // 3. Sort by confidence
  results.sort((a, b) => confidenceOrder[b.confidence] - confidenceOrder[a.confidence]);
}
```

**Форматирование для AI:**
```
🔍 SEARCH RESULTS - EXACT LOCATIONS FOUND:

📄 FILE: src/components/Header.jsx

  📍 Line 45 (high confidence)
     Matched: "Contact Us"
     Code: <button className="btn btn-primary">Contact Us</button>
     Context:
       <nav className="flex gap-4">
         <a href="/">Home</a>
     → <button className="btn btn-primary">Contact Us</button>
       </nav>

🎯 RECOMMENDED ACTION:
Edit src/components/Header.jsx at line 45
```

---

### 3.6 AI Provider Manager

**Файл:** `lib/ai/provider-manager.ts`

**Назначение:** Унификация доступа к разным AI провайдерам.

```typescript
type ProviderName = 'openai' | 'anthropic' | 'groq' | 'google';

function getProviderForModel(modelId: string): ProviderResolution {
  // 1. Check custom model config
  const configured = appConfig.ai.modelApiConfig?.[modelId];
  if (configured) {
    return getOrCreateClient(configured.provider, configured.apiKey, configured.baseURL);
  }
  
  // 2. Auto-detect by prefix
  if (modelId.startsWith('anthropic/')) return createAnthropic(...);
  if (modelId.startsWith('openai/')) return createOpenAI(...);
  if (modelId.startsWith('google/')) return createGoogleGenerativeAI(...);
  
  // 3. Default to Groq
  return createGroq(...);
}

// Caching for performance
const clientCache = new Map<string, ProviderClient>();
```

**Поддерживаемые провайдеры:**
- OpenAI (GPT-4, GPT-5)
- Anthropic (Claude Sonnet)
- Groq (Kimi K2)
- Google (Gemini 3 Pro)

---

### 3.7 Design System (CSS Variables)

**Файл:** `styles/design-system/colors.css`

**Назначение:** Централизованная система цветов с P3 support.

```css
/* sRGB values (fallback) */
:root {
  /* Base colors */
  --white: #ffffff;
  --black: #000000;
  
  /* Heat colors (fire-inspired) */
  --heat-4: rgba(250, 93, 25, 0.039);
  --heat-100: #fa5d19;
  
  /* Accent colors */
  --accent-black: #262626;
  --accent-amethyst: #9061ff;
  --accent-bluetron: #2a6dfb;
  
  /* Black alpha variants */
  --black-alpha-1: rgba(0, 0, 0, 0.012);
  --black-alpha-40: rgba(38, 38, 38, 0.400);
}

/* P3 color space enhancement */
@supports (color: color(display-p3 1 1 1)) {
  :root {
    --white: color(display-p3 1 1 1);
    --heat-100: color(display-p3 0.98 0.36 0.09);
  }
}
```

**Применение в Srappy:**
- Extraction CSS variables из scraped CSS
- Автоматическая генерация P3 variants
- Mapping в Tailwind config

---

### 3.8 Conversation Memory

**Файл:** `types/conversation.ts`

**Назначение:** Сохранение контекста диалога.

```typescript
interface ConversationState {
  conversationId: string;
  startedAt: number;
  lastUpdated: number;
  context: {
    messages: ConversationMessage[];
    edits: ConversationEdit[];
    projectEvolution: {
      majorChanges: string[];
    };
    userPreferences: {
      preferredEditStyle: 'targeted' | 'comprehensive';
    };
  };
}

interface ConversationEdit {
  timestamp: number;
  userRequest: string;
  editType: EditType;
  targetFiles: string[];
  confidence: number;
  outcome: 'success' | 'failure';
}
```

**Применение:**
- Запоминание созданных компонентов
- Избегание дубликатов
- Адаптация под стиль пользователя

---

## 4. Сравнение со Srappy

### 4.1 Метод сбора данных

| Характеристика | Open Lovable | Srappy |
|----------------|--------------|--------|
| **Подход** | API-based (Firecrawl) | Browser-based (Playwright) |
| **Рендеринг** | Server-side | Полный WebGL/Canvas |
| **Динамический контент** | ⚠️ Ограниченно | ✅ CDP capture |
| **WebGL ресурсы** | ❌ | ✅ ResourceInterceptor |
| **CSS-in-JS** | ❌ | ✅ CssInJsExtractor |
| **Анимации** | ❌ | ✅ AnimationWaiter |
| **Глубина crawling** | Single page | Multi-depth (HTTrack-style) |

### 4.2 Извлечение ассетов

| Тип ассета | Open Lovable | Srappy |
|------------|--------------|--------|
| **CSS файлы** | ✅ Из markdown | ✅ link[rel="stylesheet"] |
| **JS файлы** | ⚠️ Только ссылки | ✅ script[src] + modules |
| **Изображения** | ✅ Из HTML | ✅ img + srcset + picture |
| **Favicon** | ❌ | ✅ link[rel="icon"] |
| **WebGL текстуры** | ❌ | ✅ CDP + Interceptor |
| **Шрифты** | ❌ | ✅ FontLoader |
| **Audio/Video** | ❌ | ✅ AudioVideoExtractor |

### 4.3 Структурный анализ

| Возможность | Open Lovable | Srappy |
|-------------|--------------|--------|
| **JS structure analysis** | ✅ FileParser | ❌ |
| **Import extraction** | ✅ Regex | ❌ |
| **Component detection** | ✅ JSX detection | ❌ |
| **Hooks extraction** | ✅ useState/useEffect | ❌ |
| **Component tree** | ✅ buildComponentTree | ❌ |
| **File classification** | ✅ component/page/hook | ❌ |

---

## 5. Практики для интеграции

### 5.1 Что можно скопировать напрямую

#### ✅ 1. Types System

```typescript
// src/types/manifest.ts - Новый файл для Srappy
export interface ScrapedManifest {
  assets: AssetManifest;
  structure: StructureManifest;
  componentTree: ComponentTree;
}

export interface StructureManifest {
  components: DetectedComponent[];
  routes: RouteInfo[];
  styles: StyleInfo[];
}

export interface DetectedComponent {
  name: string;
  htmlPath: string;
  cssClasses: string[];
  hooks?: string[];
  childComponents?: string[];
}
```

#### ✅ 2. Regex Patterns

```typescript
// src/utils/patterns.ts - Переиспользование из file-parser.ts
export const JS_PATTERNS = {
  import: /import\s+(?:(.+?)\s+from\s+)?['"](.+?)['"]/g,
  functionComponent: /(?:export\s+)?(?:default\s+)?function\s+([A-Z]\w*)\s*\(/,
  arrowComponent: /(?:export\s+)?(?:default\s+)?(?:const|let)\s+([A-Z]\w*)\s*=\s*(?:\([^)]*\)|[^=])*=>/,
  hooks: /use[A-Z]\w*/g,
  childComponents: /<([A-Z]\w*)[^>]*(?:\/?>|>)/g,
};

export const EDIT_INTENT_PATTERNS = [
  { pattern: /add\s+(a\s+)?new\s+(\w+)/i, type: 'ADD_FEATURE' },
  { pattern: /update\s+(the\s+)?(\w+)/i, type: 'UPDATE_COMPONENT' },
  { pattern: /remove\s+(the\s+)?(\w+)/i, type: 'REMOVE_ELEMENT' },
  // ...
];
```

#### ✅ 3. Context Selector Logic

```typescript
// src/analysis/ContextSelector.ts - Новый модуль
export class ContextSelector {
  selectForGeneration(
    userPrompt: string,
    scrapedData: ScrapedManifest
  ): GenerationContext {
    const intent = this.analyzeIntent(userPrompt);
    const primaryComponents = this.findTargetComponents(intent, scrapedData);
    const contextComponents = this.findContextComponents(primaryComponents, scrapedData);
    
    return {
      primaryComponents,
      contextComponents,
      systemPrompt: this.buildPrompt(intent, primaryComponents, contextComponents),
    };
  }
}
```

#### ✅ 4. CSS Variables Architecture

```css
/* src/styles/design-tokens.css - Новый файл */
:root {
  /* Извлечено из scraped CSS */
  --color-primary: #fa5d19;
  --color-secondary: #9061ff;
  
  /* Spacing */
  --spacing-xs: 0.25rem;
  --spacing-sm: 0.5rem;
  --spacing-md: 1rem;
  
  /* Typography */
  --font-sans: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --font-mono: 'IBM Plex Mono', monospace;
}
```

### 5.2 Что нужно адаптировать

#### ⚠️ 1. FileParser → HTML Component Detector

```typescript
// НЕ для минифицированных JS бандлов!
// Вместо этого - анализ HTML структуры

// src/analysis/HtmlComponentDetector.ts
export class HtmlComponentDetector {
  detectComponents(html: string): DetectedComponent[] {
    // 1. Find semantic HTML elements
    const header = this.findElement(html, 'header');
    const footer = this.findElement(html, 'footer');
    const sections = this.findAllElements(html, 'section');
    
    // 2. Extract CSS classes
    const components: DetectedComponent[] = [];
    
    if (header) {
      components.push({
        name: 'Header',
        html: header.outerHTML,
        cssClasses: this.extractClasses(header),
      });
    }
    
    // 3. Detect component boundaries by class patterns
    const heroSection = sections.find(s => 
      s.className.includes('hero') || 
      s.className.includes('banner')
    );
    
    if (heroSection) {
      components.push({
        name: 'Hero',
        html: heroSection.outerHTML,
        cssClasses: this.extractClasses(heroSection),
      });
    }
    
    return components;
  }
}
```

#### ⚠️ 2. Search Executor → CSS Class Search

```typescript
// Вместо поиска в JS коде - поиск в CSS
export class CssClassSearcher {
  findClassDefinition(className: string, cssFiles: CssFile[]): SearchResult {
    for (const file of cssFiles) {
      const regex = new RegExp(`\\.${className}\\s*\\{([^}]*)\\}`, 'g');
      const match = regex.exec(file.content);
      
      if (match) {
        return {
          file: file.path,
          line: this.getLineNumber(file.content, match.index),
          properties: this.parseProperties(match[1]),
        };
      }
    }
  }
}
```

### 5.3 Что НЕ нужно

#### ❌ 1. JsParser для scraped бандлов

Минифицированные бандлы (`hoisted.81170750.js`) невозможно анализировать regex-ом.

#### ❌ 2. Sandbox Management

Srappy использует Electron preview, не нужен Vercel/E2B sandbox.

#### ❌ 3. Firecrawl API

Уже есть Playwright crawling.

---

## 6. AI Integration

### 6.1 Точки интеграции

```
┌─────────────────────────────────────────────────────────────────┐
│                    AI INTEGRATION POINTS                         │
└─────────────────────────────────────────────────────────────────┘

1. Component Detection
   Input: Scraped HTML + CSS
   AI Task: "Определи компонентные границы"
   Output: ComponentManifest

2. CSS → Tailwind Conversion
   Input: CSS classes + values
   AI Task: "Конвертируй в Tailwind classes"
   Output: Tailwind className strings

3. HTML → JSX Generation
   Input: HTML structure + Tailwind classes
   AI Task: "Сгенерируй React компонент"
   Output: JSX code

4. Intent Classification
   Input: User prompt
   AI Task: "Классифицируй тип редактирования"
   Output: EditType enum

5. Context Selection
   Input: User prompt + ComponentManifest
   AI Task: "Выбери нужные компоненты"
   Output: Primary + Context components
```

### 6.2 Prompt Engineering (из open-loveable)

**System Prompt Template:**
```typescript
const SYSTEM_PROMPT = `
You are converting scraped websites to React components.

CRITICAL RULES:
1. Use ONLY standard Tailwind classes
   - ✅ CORRECT: bg-white, text-black, bg-blue-500
   - ❌ WRONG: bg-background, text-foreground, bg-primary

2. NEVER use inline styles
   - ❌ WRONG: style={{ color: 'red' }}
   - ✅ CORRECT: className="text-red-500"

3. Component structure:
   - One component per file
   - Functional components with hooks
   - Export default

4. File naming:
   - PascalCase: Header.jsx, HeroSection.jsx
   - Match class names to semantic meaning

OUTPUT FORMAT:
<file path="src/components/Header.jsx">
// Complete React component
</file>

<file path="src/index.css">
@tailwind base;
@tailwind components;
@tailwind utilities;
</file>
`;
```

**User Prompt Template:**
```typescript
const USER_PROMPT = `
Scraped HTML:
${htmlContent}

Extracted CSS Variables:
${cssVariables}

Detected Components:
${componentList}

Generate React components with Tailwind CSS.
`;
```

### 6.3 Streaming Response Handling

```typescript
// Из generate-ai-code-stream/route.ts
for await (const textPart of result.textStream) {
  // 1. Detect package imports
  if (text.includes('import') && text.includes('from')) {
    const packages = extractPackages(text);
    await sendProgress({ type: 'package', packages });
  }
  
  // 2. Parse file boundaries
  if (text.includes('<file path="')) {
    const filePath = extractFilePath(text);
    await sendProgress({ type: 'component', name: getComponentName(filePath) });
  }
  
  // 3. Stream to frontend
  await sendProgress({ type: 'stream', text: textPart });
}
```

### 6.4 Truncation Recovery

```typescript
// Обнаружение обрезанного кода
const warnings = detectTruncation(generatedCode);

if (warnings.length > 0) {
  for (const truncatedFile of warnings) {
    const completionPrompt = `
Complete the following file that was truncated:

File: ${truncatedFile.path}
Original request: ${prompt}

Provide the COMPLETE file content without truncation.
`;

    const completedContent = await ai.generate(completionPrompt);
    generatedCode = replaceTruncated(generatedCode, completedContent);
  }
}
```

---

## 7. Пайплайн конвертации

### 7.1 Полный пайплайн для Srappy

```
┌─────────────────────────────────────────────────────────────────┐
│               SRAPPY → REACT CONVERSION PIPELINE                 │
└─────────────────────────────────────────────────────────────────┘

Phase 1: Scraping (существующий)
├── PlaywrightCrawler
├── CDP Network Capture
├── ResourceInterceptor (WebGL)
├── AssetExtractor
└── Output: ScrapedManifest { html, css, assets }

Phase 2: Analysis (НОВОЕ)
├── HtmlComponentDetector
│   └── Detect semantic elements → Component boundaries
├── CssVariableExtractor
│   └── Extract --color-*, --spacing-* → Design tokens
├── CssClassAnalyzer
│   └── Map CSS classes → Tailwind equivalents
└── Output: StructureManifest { components, tokens }

Phase 3: AI Generation (НОВОЕ)
├── Context Selector
│   └── Choose components for generation
├── Prompt Builder
│   └── Build system + user prompts
├── AI Provider
│   └── Generate React code
└── Output: GeneratedCode { files[], packages[] }

Phase 4: Output (НОВОЕ)
├── File Writer
│   └── Write .jsx, .css files
├── Package Installer
│   └── npm install detected packages
└── Preview
    └── Electron dev server
```

### 7.2 Detailed Phase 2: Analysis

```typescript
// src/analysis/ConversionAnalyzer.ts
export class ConversionAnalyzer {
  async analyze(scrapedData: ScrapedManifest): Promise<StructureManifest> {
    // 1. Detect components from HTML
    const components = await this.detectComponents(scrapedData.html);
    
    // 2. Extract design tokens from CSS
    const tokens = await this.extractTokens(scrapedData.css);
    
    // 3. Build component relationships
    const tree = this.buildComponentTree(components);
    
    // 4. Map CSS to Tailwind
    const tailwindMap = await this.mapToTailwind(scrapedData.css);
    
    return {
      components,
      tokens,
      tree,
      tailwindMap,
    };
  }
  
  private async detectComponents(html: string): Promise<DetectedComponent[]> {
    // Semantic HTML elements
    const semantic = {
      header: this.findTag(html, 'header'),
      footer: this.findTag(html, 'footer'),
      nav: this.findTag(html, 'nav'),
      main: this.findTag(html, 'main'),
      aside: this.findTag(html, 'aside'),
    };
    
    // Class-based detection
    const byClass = [
      { pattern: /hero|banner/i, name: 'Hero' },
      { pattern: /features|services/i, name: 'Features' },
      { pattern: /testimonials|reviews/i, name: 'Testimonials' },
      { pattern: /pricing|plans/i, name: 'Pricing' },
      { pattern: /contact|newsletter/i, name: 'Contact' },
    ];
    
    const components: DetectedComponent[] = [];
    
    // Map semantic elements
    for (const [tag, element] of Object.entries(semantic)) {
      if (element) {
        components.push({
          name: capitalize(tag),
          html: element.outerHTML,
          cssClasses: this.extractClasses(element),
          type: 'semantic',
        });
      }
    }
    
    // Map class-based elements
    for (const { pattern, name } of byClass) {
      const element = this.findByClass(html, pattern);
      if (element) {
        components.push({
          name,
          html: element.outerHTML,
          cssClasses: this.extractClasses(element),
          type: 'class-based',
        });
      }
    }
    
    return components;
  }
  
  private async extractTokens(css: string): Promise<DesignTokens> {
    const tokens: DesignTokens = {};
    
    // CSS Variables
    const varRegex = /--([\w-]+):\s*([^;]+);/g;
    let match;
    
    while ((match = varRegex.exec(css)) !== null) {
      const [, name, value] = match;
      
      if (name.includes('color')) {
        tokens.colors = tokens.colors || {};
        tokens.colors[name] = value;
      } else if (name.includes('spacing') || name.includes('gap')) {
        tokens.spacing = tokens.spacing || {};
        tokens.spacing[name] = value;
      } else if (name.includes('font')) {
        tokens.typography = tokens.typography || {};
        tokens.typography[name] = value;
      }
    }
    
    return tokens;
  }
}
```

### 7.3 Detailed Phase 3: AI Generation

```typescript
// src/generation/ReactGenerator.ts
export class ReactGenerator {
  async generate(
    analysis: StructureManifest,
    options: GenerationOptions
  ): Promise<GeneratedCode> {
    // 1. Build context
    const context = this.buildContext(analysis, options);
    
    // 2. Generate via AI
    const response = await this.aiProvider.stream({
      model: options.model,
      messages: [
        { role: 'system', content: this.buildSystemPrompt(context) },
        { role: 'user', content: this.buildUserPrompt(context) },
      ],
    });
    
    // 3. Parse response
    const files: GeneratedFile[] = [];
    const packages: string[] = [];
    
    for await (const chunk of response.textStream) {
      // Detect file boundaries
      const fileMatches = chunk.matchAll(/<file path="([^"]+)">/g);
      
      for (const match of fileMatches) {
        const filePath = match[1];
        const content = this.extractFileContent(chunk, filePath);
        
        files.push({ path: filePath, content });
        
        // Extract packages from imports
        const imports = this.extractImports(content);
        packages.push(...imports);
      }
    }
    
    return { files, packages };
  }
  
  private buildSystemPrompt(context: GenerationContext): string {
    return `
You are converting scraped website to React components.

SCRAPED DATA:
- Components: ${context.components.map(c => c.name).join(', ')}
- Design Tokens: ${JSON.stringify(context.tokens, null, 2)}
- CSS Classes: ${context.cssClasses.slice(0, 50).join(', ')}

RULES:
1. Use ONLY Tailwind classes from the official docs
2. Map scraped CSS classes to Tailwind equivalents
3. Create functional components with hooks
4. Export each component as default

OUTPUT FORMAT:
<file path="src/components/ComponentName.jsx">
// Complete component
</file>

Generate all components detected in the scraped data.
`;
  }
  
  private buildUserPrompt(context: GenerationContext): string {
    const componentDetails = context.components.map(comp => `
COMPONENT: ${comp.name}
HTML Structure:
${comp.html.slice(0, 500)}...

CSS Classes: ${comp.cssClasses.join(', ')}
`).join('\n---\n');

    return `
Generate React components for the following scraped data:

${componentDetails}

Create clean, maintainable React code with Tailwind CSS.
`;
  }
}
```

---

## 8. Рекомендации по реализации

### 8.1 Приоритет 1: HTML Component Detection

**Задача:** Определить границы компонентов из HTML структуры.

**Реализация:**
```typescript
// src/analysis/HtmlComponentDetector.ts (новый файл)
export class HtmlComponentDetector {
  detect(html: string): DetectedComponent[] {
    // 1. Semantic elements
    // 2. Class-based patterns
    // 3. Section boundaries
  }
}
```

**Почему важно:** Без этого невозможно разбить monolithic HTML на компоненты.

---

### 8.2 Приоритет 2: CSS Variable Extraction

**Задача:** Извлечь дизайн-токены из CSS.

**Реализация:**
```typescript
// src/analysis/CssTokenExtractor.ts (новый файл)
export class CssTokenExtractor {
  extract(css: string): DesignTokens {
    // Regex-based extraction
    // --color-*, --spacing-*, --font-*
  }
}
```

**Почему важно:** Централизованная темизация, mapping в Tailwind config.

---

### 8.3 Приоритет 3: Tailwind Mapper

**Задача:** Конвертировать CSS classes в Tailwind.

**Реализация:**
```typescript
// src/analysis/TailwindMapper.ts (новый файл)
export class TailwindMapper {
  mapToTailwind(cssClass: string, cssContent: string): string {
    // 1. Extract CSS properties
    // 2. Map to Tailwind utilities
    // Example: .bg-primary { background: #fa5d19; } → bg-orange-500
  }
}
```

**Почему важно:** React компоненты должны использовать Tailwind, не custom CSS.

---

### 8.4 Приоритет 4: AI Provider Integration

**Задача:** Интеграция AI для генерации кода.

**Реализация:**
```typescript
// src/ai/AiProvider.ts (новый файл)
export class AiProvider {
  async generateReactCode(context: GenerationContext): Promise<string> {
    // Streaming API call
    // Parse response
    // Extract files + packages
  }
}
```

**Почему важно:** Автоматическая генерация JSX из HTML.

---

### 8.5 Архитектура файлов

```
src/
├── analysis/                    # НОВОЕ
│   ├── HtmlComponentDetector.ts
│   ├── CssTokenExtractor.ts
│   ├── TailwindMapper.ts
│   └── ConversionAnalyzer.ts
├── ai/                          # НОВОЕ
│   ├── AiProvider.ts
│   ├── PromptBuilder.ts
│   └── ResponseParser.ts
├── types/                       # НОВОЕ
│   ├── manifest.ts
│   ├── component.ts
│   └── generation.ts
├── generation/                  # НОВОЕ
│   ├── ReactGenerator.ts
│   ├── FileWriter.ts
│   └── PackageInstaller.ts
└── crawler/                     # СУЩЕСТВУЕТ
    └── ... (текущий код)
```

---

## 9. Итоговая таблица практик

| Практика | Источник | Приоритет | Сложность |
|----------|----------|-----------|-----------|
| FileManifest types | types/file-manifest.ts | HIGH | Low |
| EditIntent patterns | lib/edit-intent-analyzer.ts | MEDIUM | Low |
| Context Selector logic | lib/context-selector.ts | HIGH | Medium |
| Search Executor | lib/file-search-executor.ts | MEDIUM | Medium |
| AI Provider Manager | lib/ai/provider-manager.ts | HIGH | Medium |
| CSS Variables architecture | styles/design-system/ | HIGH | Low |
| Conversation Memory | types/conversation.ts | LOW | Medium |
| **Html Component Detector** | НОВОЕ | **CRITICAL** | High |
| **CSS Token Extractor** | НОВОЕ | **CRITICAL** | Medium |
| **Tailwind Mapper** | НОВОЕ | **CRITICAL** | High |
| **AI Code Generator** | НОВОЕ | **CRITICAL** | High |

---

## 10. Заключение

### Что перенять из open-loveable:

1. **Regex patterns для анализа** — переиспользовать для CSS/HTML analysis
2. **Context selection logic** — умный выбор компонентов для генерации
3. **Types system** — структура данных для scraped content
4. **Prompt engineering** — templates для AI generation
5. **Streaming response handling** — real-time прогресс генерации

### Что НЕ нужно:

1. **JsParser для минифицированных бандлов** — не работает
2. **Firecrawl API** — уже есть Playwright
3. **Sandbox management** — Electron preview достаточно

### Критические отличия:

**Open Lovable:**
- Scraping → Markdown/HTML
- AI генерация с нуля
- Нет WebGL, CSS-in-JS, animations

**Srappy:**
- Scraping → Full assets (WebGL, CSS-in-JS, fonts)
- AI конвертация HTML → JSX
- Сохранение сложных visual effects

### Следующие шаги:

1. Реализовать `HtmlComponentDetector`
2. Реализовать `CssTokenExtractor`
3. Реализовать `TailwindMapper`
4. Интегрировать AI Provider
5. Создать end-to-end pipeline

---

**Документ подготовлен:** 2025-01-15  
**Версия:** 1.0  
**Автор:** AI Assistant
