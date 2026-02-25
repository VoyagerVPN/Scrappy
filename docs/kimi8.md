Отличный анализ! Давайте выберем **оптимальное решение** для Srappy с учётом вашей архитектуры.

## 🎯 Рекомендация: Комбинированный подход

```
┌─────────────────────────────────────────────────────────────────────────┐
│           РЕКОМЕНДУЕМОЕ РЕШЕНИЕ ДЛЯ SRAPPY                              │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  PRIMARY: Computed Style Snapshot (Solution 4)                         │
│  ├─ Захватывает финальные CSS переменные после анимаций                │
│  ├─ Инъектирует как inline styles перед capture                        │
│  ├─ Работает с React-генерацией                                        │
│  └─ Надёжно для production                                             │
│                                                                         │
│  FALLBACK: Scroll Position Capture (Solution 1 variant)                │
│  ├─ Для sticky элементов — захват в "средней" позиции                  │
│  └─ Опционально, если primary даёт артефакты                           │
│                                                                         │
│  BONUS: Animation State Detection                                      │
│  ├─ Определяем GSAP/ScrollTrigger на странице                          │
│  └─ Адаптируем стратегию под тип анимаций                              │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 📦 Реализация: Computed Style Snapshot

### 1. AnimationStateCapture — основной модуль

```typescript
// src/crawler/capture/AnimationStateCapture.ts

export interface AnimationState {
  selector: string;
  computedStyles: Record<string, string>;
  cssVariables: Record<string, string>;
  transform?: string;
  opacity?: string;
}

export interface CaptureConfig {
  includeCSSVariables: boolean;
  includeTransforms: boolean;
  includeOpacity: boolean;
  attributePrefix: string; // 'data-captured-'
}

export class AnimationStateCapture {
  private config: CaptureConfig;

  constructor(config: Partial<CaptureConfig> = {}) {
    this.config = {
      includeCSSVariables: true,
      includeTransforms: true,
      includeOpacity: true,
      attributePrefix: 'data-captured-',
      ...config,
    };
  }

  /**
   * Захватывает состояние всех анимированных элементов
   */
  async capture(page: Page): Promise<AnimationState[]> {
    return page.evaluate((config) => {
      const states: AnimationState[] = [];
      
      // Находим элементы с CSS переменными (GSAP ScrollTrigger marker)
      const animatedElements = document.querySelectorAll(
        '[style*="--"], [class*="gsap"], [data-scroll-trigger], [data-aos], [data-sal]'
      );
      
      animatedElements.forEach((el) => {
        const computed = window.getComputedStyle(el);
        const state: AnimationState = {
          selector: this.getUniqueSelector(el),
          computedStyles: {},
          cssVariables: {},
        };
        
        // Захватываем CSS переменные
        if (config.includeCSSVariables) {
          for (let i = 0; i < computed.length; i++) {
            const prop = computed[i];
            if (prop.startsWith('--')) {
              state.cssVariables[prop] = computed.getPropertyValue(prop);
            }
          }
        }
        
        // Захватываем transform
        if (config.includeTransforms) {
          const transform = computed.transform;
          if (transform && transform !== 'none') {
            state.transform = transform;
          }
        }
        
        // Захватываем opacity
        if (config.includeOpacity) {
          const opacity = computed.opacity;
          if (opacity && opacity !== '1') {
            state.opacity = opacity;
          }
        }
        
        // Захватываем visibility/display
        const visibility = computed.visibility;
        if (visibility !== 'visible') {
          state.computedStyles.visibility = visibility;
        }
        
        states.push(state);
      });
      
      return states;
    }, this.config);
  }

  /**
   * Инъектирует захваченные стили в HTML
   */
  injectStates(html: string, states: AnimationState[]): string {
    const dom = new JSDOM(html);
    const document = dom.window.document;
    
    for (const state of states) {
      try {
        const element = document.querySelector(state.selector);
        if (!element) continue;
        
        // Создаём inline style с захваченными значениями
        const inlineStyles: string[] = [];
        
        // CSS переменные
        for (const [prop, value] of Object.entries(state.cssVariables)) {
          inlineStyles.push(`${prop}: ${value}`);
        }
        
        // Transform
        if (state.transform) {
          inlineStyles.push(`transform: ${state.transform}`);
        }
        
        // Opacity
        if (state.opacity) {
          inlineStyles.push(`opacity: ${state.opacity}`);
        }
        
        // Другие computed styles
        for (const [prop, value] of Object.entries(state.computedStyles)) {
          inlineStyles.push(`${prop}: ${value}`);
        }
        
        // Применяем inline style
        const existingStyle = element.getAttribute('style') || '';
        const newStyle = existingStyle 
          ? `${existingStyle}; ${inlineStyles.join('; ')}`
          : inlineStyles.join('; ');
        
        element.setAttribute('style', newStyle);
        
        // Добавляем marker для отладки
        element.setAttribute(`${this.config.attributePrefix}state`, 'captured');
        
      } catch (e) {
        console.warn(`Failed to inject state for ${state.selector}:`, e);
      }
    }
    
    return dom.serialize();
  }

  /**
   * Генерирует уникальный селектор для элемента
   */
  private getUniqueSelector(el: Element): string {
    // Пробуем id
    if (el.id) return `#${el.id}`;
    
    // Пробуем data-атрибуты
    for (const attr of ['data-id', 'data-testid', 'data-scroll-trigger']) {
      const value = el.getAttribute(attr);
      if (value) return `[${attr}="${value}"]`;
    }
    
    // Генерируем path
    const path: string[] = [];
    let current: Element | null = el;
    
    while (current && current.tagName !== 'BODY') {
      let selector = current.tagName.toLowerCase();
      
      if (current.className) {
        const classes = current.className.toString().split(' ').slice(0, 2);
        selector += `.${classes.join('.')}`;
      }
      
      const siblings = Array.from(current.parentElement?.children || [])
        .filter(s => s.tagName === current!.tagName);
      
      if (siblings.length > 1) {
        const index = siblings.indexOf(current) + 1;
        selector += `:nth-of-type(${index})`;
      }
      
      path.unshift(selector);
      current = current.parentElement;
    }
    
    return path.join(' > ');
  }
}
```

---

### 2. Интеграция в PageHandler

```typescript
// src/crawler/handlers/PageHandler.ts

import { AnimationStateCapture } from '../capture/AnimationStateCapture';

export class PageHandler {
  private animationCapture: AnimationStateCapture;

  constructor(/* ... */) {
    this.animationCapture = new AnimationStateCapture({
      includeCSSVariables: true,
      includeTransforms: true,
      includeOpacity: true,
    });
  }

  async handle(page: Page, context: PageContext): Promise<PageResult> {
    // 1. Обычная обработка
    await this.resourceInterceptor.attach(page);
    await this.applyTrackerBlocker(page);
    await handleCookieConsent(page);
    await waitForPageReady(page, config, this.logger);

    // 2. Определяем тип анимаций на странице
    const animationType = await this.detectAnimationType(page);
    this.logger.info('Animation type detected', { type: animationType });

    // 3. Специфичная обработка по типу
    let animationStates: AnimationState[] = [];
    
    if (animationType === 'scroll-trigger') {
      // GSAP ScrollTrigger — скроллим и захватываем
      await this.handleScrollTrigger(page);
      animationStates = await this.animationCapture.capture(page);
    } else if (animationType === 'entrance') {
      // AOS/Sal — ждём окончания анимаций
      await this.waitForEntranceAnimations(page);
      animationStates = await this.animationCapture.capture(page);
    }

    // 4. Получаем HTML
    let html = await page.content();

    // 5. Инъектируем захваченные состояния
    if (animationStates.length > 0) {
      html = this.animationCapture.injectStates(html, animationStates);
      this.logger.info('Animation states injected', { 
        count: animationStates.length 
      });
    }

    // 6. Продолжаем обычную обработку
    const cssInJsResult = await extractAndInjectStyles(page, html);
    html = cssInJsResult.html;
    
    const links = extractLinks(html, context.baseUrl, context.originDomain);
    html = this.registry.rewriteHtml(html, context.baseUrl);

    return { html, links, assets: [], depth: context.currentDepth };
  }

  /**
   * Определяет тип анимаций на странице
   */
  private async detectAnimationType(page: Page): Promise<string> {
    return page.evaluate(() => {
      // GSAP ScrollTrigger
      if (window.gsap || window.ScrollTrigger) return 'scroll-trigger';
      
      // AOS
      if (window.AOS) return 'entrance';
      
      // Sal.js
      if (window.sal) return 'entrance';
      
      // Intersection Observer based
      if (document.querySelector('[data-aos], [data-sal]')) return 'entrance';
      
      // CSS animations
      const hasAnimations = Array.from(document.querySelectorAll('*'))
        .some(el => {
          const style = window.getComputedStyle(el);
          return style.animationName !== 'none' || 
                 style.transitionProperty !== 'all';
        });
      
      return hasAnimations ? 'css-animations' : 'none';
    });
  }

  /**
   * Обрабатывает GSAP ScrollTrigger
   */
  private async handleScrollTrigger(page: Page): Promise<void> {
    // Получаем все scroll-trigger позиции
    const scrollPositions = await page.evaluate(() => {
      if (!window.ScrollTrigger) return [];
      
      return window.ScrollTrigger.getAll().map(st => ({
        start: st.start,
        end: st.end,
        progress: st.progress,
      }));
    });

    if (scrollPositions.length === 0) return;

    // Скроллим к каждому триггеру и делаем "снапшот"
    for (const pos of scrollPositions) {
      if (pos.start) {
        await page.evaluate((start) => {
          window.scrollTo(0, parseInt(start));
        }, pos.start);
        
        await page.waitForTimeout(100); // Даём время на анимацию
      }
    }

    // Возвращаемся наверх для финального capture
    await page.evaluate(() => window.scrollTo(0, 0));
  }

  /**
   * Ждёт окончания entrance анимаций
   */
  private async waitForEntranceAnimations(page: Page): Promise<void> {
    // AOS
    await page.evaluate(() => {
      if (window.AOS) {
        window.AOS.refresh();
      }
    });
    
    // Ждём завершения CSS transitions
    await page.waitForFunction(() => {
      const elements = document.querySelectorAll('[data-aos], [data-sal]');
      return Array.from(elements).every(el => {
        const style = window.getComputedStyle(el);
        return style.opacity === '1' && style.transform === 'none';
      });
    }, { timeout: 5000 }).catch(() => {
      // Timeout — продолжаем
    });
  }
}
```

---

## 🎨 Результат

```html
<!-- До захвата -->
<div class="globe-s_city" style="--mask-size: 0%; opacity: 0; transform: translateY(50px);">
  City Name
</div>

<!-- После захвата (после скролла и инъекции) -->
<div class="globe-s_city" 
     style="--mask-size: 100%; opacity: 1; transform: translateY(0);"
     data-captured-state="captured">
  City Name
</div>
```

---

## 📊 Сравнение решений для Srappy

| Критерий | Solution 1 | Solution 2 | Solution 3 | **Solution 4** |
|----------|------------|------------|------------|----------------|
| **Сохраняет анимации** | ⚠️ Частично | ✅ Да | ✅ Да | ✅ Да |
| **Sticky элементы** | ❌ Ломаются | ✅ OK | ✅ OK | ✅ OK |
| **React-генерация** | ✅ Да | ❌ Нет | ✅ Да | ✅ Да |
| **Простота** | ✅ Высокая | ⚠️ Средняя | ⚠️ Сложная | ⚠️ Средняя |
| **Надёжность** | ⚠️ Средняя | ✅ Высокая | ⚠️ Средняя | ✅ Высокая |
| **Размер HTML** | ✅ Минимальный | ⚠️ Большой | ✅ Минимальный | ⚠️ Средний |

---

## ✅ Итог

**Solution 4 (Computed Style Snapshot)** — оптимальный выбор для Srappy потому что:

1. ✅ **Совместим с React-генерацией** — работает на уровне HTML/CSS
2. ✅ **Надёжно** — не зависит от внутренней структуры анимаций
3. ✅ **Гибко** — можно настроить что захватывать
4. ✅ **Production-ready** — используется в Webrecorder/Browsertrix

**Хочешь, чтобы я подготовил PR с полной реализацией?**
