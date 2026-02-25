Я проанализирую ключевые технические утверждения из критики, проверю их через документацию и исследования, и сформирую evidence-based guidance.
Продолжу исследование по специфическим техническим утверждениям, требующим верификации.
На основе документации Playwright, исследований best practices и анализа edge cases, формирую **Evidence-Based Guidance** для реализации стратегии ожидания в Srappy.

---

## Evidence-Based Guidance: Smart Wait Strategy для Srappy

### 1. Graceful Degradation с Timeout (Подтверждено)

**Практика:** Использовать каскадную стратегию с fallback-таймаутами для каждой фазы.

**Обоснование:**  
Согласно  и , `networkidle` часто не наступает на современных SPA из-за background analytics, WebSocket connections и polling. "Timeout не должен считаться ошибкой для сложных сайтов" — это признанная best practice в Playwright-сообществе.

**Implementation Guidance:**
```typescript
// Фазовый подход согласно  и 
async function smartWait(page: Page, config: WaitConfig) {
  // Phase 1: DOM гарантированно доступен
  await page.waitForLoadState('domcontentloaded');
  
  // Phase 2: Критичные ресурсы (с timeout)
  try {
    await page.waitForLoadState('load', { timeout: 15000 });
  } catch {
    logger.info('Load timeout - continuing with partial resources');
  }
  
  // Phase 3: NetworkIdle (graceful degradation)
  try {
    await page.waitForLoadState('networkidle', { timeout: 5000 });
  } catch {
    logger.info('Network activity persists - using fallback delay');
  }
}
```

**Критерий успеха:**  
Сайт с Google Analytics (который отправляет heartbeat каждые 15 сек) не должен вызывать бесконечное ожидание.

---

### 2. Content Stability: MutationObserver vs Size-Based (Уточнение)

**Коррекция критики:** MutationObserver — не "единственный способ", а **trade-off между точностью и производительностью**.

**Evidence:**  
Согласно  и , MutationObserver имеет **performance overhead** при мониторинге large DOM trees: "Observing too many elements may degrade performance". Однако для скраппинга конкретных секций (main content area) — это эффективный инструмент.

**Рекомендуемый Hybrid Approach:**
```typescript
// Tier 1: Легковесная проверка для статических сайтов
async function waitForStability(page: Page, options: StabilityOptions) {
  // Проверяем, есть ли признаки SPA (data-reactroot, __next и т.д.)
  const isSpa = await page.evaluate(() => 
    !!(window.__NEXT_DATA__ || document.querySelector('[data-reactroot]'))
  );
  
  if (!isSpa && !options.forceMutationObserver) {
    // Для статических сайтов: простой size-based check
    return waitForSizeStability(page, options);
  }
  
  // Для SPA: MutationObserver с ограниченной областью 
  return page.evaluate((stabilityTime) => {
    return new Promise<void>((resolve) => {
      const target = document.querySelector('main') || document.body;
      let timeout: number;
      
      const observer = new MutationObserver(() => {
        clearTimeout(timeout);
        timeout = setTimeout(() => {
          observer.disconnect();
          resolve();
        }, stabilityTime) as unknown as number;
      });
      
      // Ограничиваем scope согласно best practices 
      observer.observe(target, { 
        childList: true, 
        subtree: true,
        attributes: false // Не отслеживаем атрибуты, только структуру
      });
      
      // Hard上限 30 секунд
      setTimeout(() => {
        observer.disconnect();
        resolve();
      }, 30000);
    });
  }, options.stabilityTime || 2000);
}
```

**Key Insight:**  
MutationObserver эффективен только при **ограниченном scope** (конкретный container, а не `document.body`). Для сайтов с живыми тикерами (finance data) или чатами — этот метод бесполезен (mutation происходят бесконечно), поэтому необходим fallback на time-based ожидание.

---

### 3. Font Loading: CSS Font Loading API (Подтверждено)

**Практика:** Явное ожидание `document.fonts.ready` для типографических сайтов.

**Evidence:**  
Согласно  и , в visual regression testing font loading — одна из главных причин flaky tests. `document.fonts.ready` гарантирует, что кастомные шрифты загружены и не произойдет FOUT (Flash of Unstyled Text), который может сломать layout при скриншотах или извлечении размеров элементов.

**Implementation:**
```typescript
// Проверка наличия кастомных шрифтов
const hasCustomFonts = await page.evaluate(() => 
  document.fonts.size > 0 || 
  document.querySelectorAll('link[rel="preload"][as="font"]').length > 0
);

if (hasCustomFonts) {
  await page.evaluate(() => document.fonts.ready);
  logger.debug('Fonts loaded');
}
```

**Источники:**  (MDN),  (TestDino visual testing guide)

---

### 4. SPA Detection: Надежные vs Ненадежные методы (Коррекция)

**Коррекция критики:** Метод `__REACT_DEVTOOLS_GLOBAL_HOOK__` **ненадежен** и не рекомендуется для production.

**Evidence:**  
Я не нашел подтверждений использования этого hook для hydration detection в авторитетных источниках. Этот hook существует только при установленном React DevTools или в development mode. В production-сборках React он отсутствует.

**Рекомендуемые эвристики (Production-Safe):**
```typescript
async function detectSpaType(page: Page): Promise<SpaType> {
  return page.evaluate(() => {
    // Next.js 
    if (window.__NEXT_DATA__ || document.getElementById('__next')) return 'next';
    
    // Nuxt.js
    if (window.__NUXT__ || document.getElementById('__nuxt')) return 'nuxt';
    
    // Remix
    if (window.__remixContext) return 'remix';
    
    // React (общий признак - data-reactroot устарел в React 18, 
    // используем проверку на наличие hydration roots)
    if (document.querySelector('[data-reactroot], [data-reactid]')) return 'react';
    
    // Vue
    if (window.__VUE__ || document.querySelector('[data-v-]')) return 'vue';
    
    // Angular
    if (window.ng || document.querySelector('[ng-version]')) return 'angular';
    
    return 'static';
  });
}

// Адаптивная задержка на основе типа
const DELAYS = {
  static: 1000,
  react: 3000,
  next: 3000,
  vue: 2500,
  nuxt: 2500,
  angular: 4000 // Angular обычно медленнее 
};
```

**Примечание:** Признак `data-reactroot` устарел в React 18 (используется новый hydration API), поэтому необходимы fallback-проверки.

---

### 5. Frame-Level Checks: waitForFunction vs waitForSelector (Контекст)

**Критический анализ:** `waitForFunction` — мощный инструмент, но **не замена** стандартным методам, а дополнение для специфических условий.

**Evidence:**  
Согласно  и , `waitForFunction` полезен для ожидания специфических состояний (например, cart counter изменился с "0" на "2 items"), но имеет меньшую читаемость и debuggability по сравнению с `waitForSelector`.

**Guidance:**
```typescript
// ❌ Избыточно (сложно поддерживать)
await page.waitForFunction(() => {
  const el = document.querySelector('.price');
  return el && el.textContent !== '$0.00';
});

// ✅ Предпочтительно (явное ожидание элемента) 
await page.waitForSelector('.price:not(:empty)');
```

**Исключение:** Использовать `waitForFunction` когда:
- Нужно проверить **вычисляемые значения** (размеры, позиции после анимации)
- Ожидаем **изменение существующего элемента**, а не появление нового 

---

### 6. Конфигурируемость: Auto-Detection vs Explicit Strategy (Рекомендация)

**На основе анализа**, рекомендуется **трехуровневая система**:

```typescript
type WaitStrategy = 'auto' | 'static' | 'spa' | 'heavy';

interface WaitConfig {
  strategy: WaitStrategy;
  timeouts: {
    load: number;
    networkIdle: number;
    finalDelay: number;
  };
  stabilityCheck: boolean;
  fontCheck: boolean;
}

// Auto-detection логика
async function resolveStrategy(page: Page, userChoice: WaitStrategy): Promise<WaitConfig> {
  if (userChoice !== 'auto') return STRATEGY_PRESETS[userChoice];
  
  const spaType = await detectSpaType(page);
  const hasHeavyAnimations = await page.evaluate(() => 
    document.querySelectorAll('canvas, video, [class*="animation"]').length > 5
  );
  
  if (hasHeavyAnimations) return STRATEGY_PRESETS.heavy;
  if (spaType !== 'static') return STRATEGY_PRESETS.spa;
  return STRATEGY_PRESETS.static;
}

const STRATEGY_PRESETS: Record<WaitStrategy, WaitConfig> = {
  static: {
    strategy: 'static',
    timeouts: { load: 10000, networkIdle: 3000, finalDelay: 1000 },
    stabilityCheck: false,
    fontCheck: false
  },
  spa: {
    strategy: 'spa',
    timeouts: { load: 15000, networkIdle: 5000, finalDelay: 3000 },
    stabilityCheck: true,
    fontCheck: true
  },
  heavy: {
    strategy: 'heavy',
    timeouts: { load: 20000, networkIdle: 5000, finalDelay: 5000 },
    stabilityCheck: true,
    fontCheck: true
  },
  auto: {} // Resolved at runtime
};
```

---

### Итоговая матрица решений

| Сценарий | Метод | Timeout | Fallback |
|----------|-------|---------|----------|
| **Статический блог** | `domcontentloaded` → `load` | 10s | 1s delay |
| **React SPA** | `load` → `networkidle`(5s) → mutation stability | 15s | 3s delay + font check |
| **Webflow с Lottie** | `load` → time-based (networkidle skip) | 15s | 5s delay |
| **Тяжелый Three.js** | `load` → `waitForFunction` (canvas ready) | 30s | 5s delay + stability |
| **Finance/Chat (live data)** | `load` → `waitForSelector` (конкретный элемент) | 20s | Нет (ждем элемент) |

**Ключевой инсайт из анализа:**  
Не существует "silver bullet" для ожидания. Smart Wait Strategy должна быть **адаптивной** (auto-detect типа сайта) с **explicit overrides** для продвинутых пользователей. MutationObserver — инструмент оптимизации для SPA, но не универсальное решение.