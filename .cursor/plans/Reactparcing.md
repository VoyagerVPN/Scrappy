Теперь создаю comprehensive план:

---

# 🚀 REACT GENERATION PIPELINE - COMPREHENSIVE IMPLEMENTATION PLAN

## Executive Summary

| Metric | Value |
|--------|-------|
| **Phases** | 3 (Transform → Build → Output) |
| **New Files** | 15 |
| **Modified Files** | 3 |
| **New Dependencies** | 1 (dompurify) |
| **Estimated LOC** | ~1200 |
| **Timeline** | 7-10 days |

---

## ARCHITECTURE OVERVIEW

```mermaid
flowchart TB
    subgraph "INPUT"
        I1[Scraped HTML]
        I2[DetectedComponent]
        I3[DesignTokens]
        I4[AssetManifest]
    end
    
    subgraph "PHASE 1: TRANSFORM"
        T1[HtmlSanitizer<br/>XSS Protection]
        T2[HtmlToJsxConverter<br/>class→className]
        T3[SvgToJsxTransformer<br/>kebab→camelCase]
        T4[StyleToObjectConverter<br/>CSS→JS object]
        T5[EventHandlerExtractor<br/>onclick→onClick]
    end
    
    subgraph "PHASE 2: BUILD"
        B1[ComponentCodeBuilder<br/>TSX assembly]
        B2[FormComponentBuilder<br/>controlled forms]
        B3[ImportResolver<br/>dependency graph]
    end
    
    subgraph "PHASE 3: OUTPUT"
        O1[ProjectBundler<br/>manifest + files]
        O2[StaticHtmlGenerator<br/>preview HTML]
        O3[ViteProjectGenerator<br/>boilerplate]
    end
    
    subgraph "EXISTING - REUSE"
        E1[HtmlComponentDetector]
        E2[CssTokenExtractor]
        E3[TailwindMapper]
        E4[DI Container]
        E5[IpcRouter]
    end
    
    I1 --> T1
    T1 --> T2 --> T3 --> T4 --> T5
    I2 & I3 & T5 --> B1
    B1 --> B2 --> B3
    B3 --> O1 --> O2 & O3
    E1 & E2 & E3 -.-> B1
    E4 -.-> O1
    E5 -.-> O2
```

---

## PHASE 0: FOUNDATION

### P0.1 - New Directory Structure

**Why:** DRY - centralized generation logic, SOLID - single responsibility per module

```
src/
├── generation/
│   ├── interfaces/           # SOLID: DIP - all abstractions
│   │   ├── IHtmlTransformer.ts
│   │   ├── IComponentBuilder.ts
│   │   ├── IProjectBundler.ts
│   │   ├── ISanitizer.ts
│   │   └── index.ts
│   ├── security/             # SRP: XSS protection only
│   │   └── HtmlSanitizer.ts
│   ├── transformers/         # SRP: one transform per file
│   │   ├── HtmlToJsxConverter.ts
│   │   ├── SvgToJsxTransformer.ts
│   │   ├── StyleToObjectConverter.ts
│   │   └── EventHandlerExtractor.ts
│   ├── builders/             # SRP: one builder per output type
│   │   ├── ComponentCodeBuilder.ts
│   │   ├── FormComponentBuilder.ts
│   │   └── ImportResolver.ts
│   ├── bundlers/
│   │   ├── ProjectBundler.ts
│   │   ├── StaticHtmlGenerator.ts
│   │   └── ViteProjectGenerator.ts
│   ├── types.ts
│   └── index.ts
```

---

### P0.2 - Types Definition

**File:** `src/generation/types.ts`

**Why:** Single source of truth for all generation types

```typescript
// Core transformation types
export interface TransformResult {
  jsx: string;
  imports: Set<string>;
  eventHandlers: Map<string, string>;
  dangerouslySetInnerHTML?: string;  // For sanitized rich content
}

export interface ComponentDefinition {
  name: string;
  jsx: string;
  imports: ImportStatement[];
  props: PropDefinition[];
  hooks: string[];
  path: string;
}

export interface ImportStatement {
  source: string;
  specifiers: string[];
  isDefault: boolean;
}

export interface PropDefinition {
  name: string;
  type: string;
  required: boolean;
  defaultValue?: string;
}

// Output types
export interface ProjectBundle {
  manifest: ProjectManifest;
  files: Map<string, string>;
  assets: Map<string, Buffer>;
}

export interface ProjectManifest {
  name: string;
  version: string;
  entryPoint: string;
  components: string[];
  tokens: DesignTokens;
  createdAt: number;
}

// Security types
export interface SanitizationResult {
  html: string;
  wasSanitized: boolean;
  removedAttributes: string[];
}
```

---

### P0.3 - Interfaces (SOLID: ISP)

**File:** `src/generation/interfaces/IHtmlTransformer.ts`

**Why:** ISP - clients only depend on methods they use

```typescript
import type { TransformResult } from '../types';

export interface IHtmlTransformer {
  /**
   * Transform HTML to JSX
   * @param html Raw HTML content
   * @returns TransformResult with JSX and metadata
   */
  transform(html: string): TransformResult;
  
  /**
   * Check if element needs transformation
   */
  needsTransformation(html: string): boolean;
}
```

**File:** `src/generation/interfaces/ISanitizer.ts`

```typescript
import type { SanitizationResult } from '../types';

export interface ISanitizer {
  /**
   * Sanitize HTML for safe rendering
   * Removes: script tags, inline handlers, javascript: URLs
   */
  sanitize(html: string): SanitizationResult;
  
  /**
   * Check if HTML contains potentially dangerous content
   */
  hasDangerousContent(html: string): boolean;
}
```

---

## PHASE 1: TRANSFORM LAYER

### P1.1 - HtmlSanitizer (P0 - CRITICAL SECURITY)

**File:** `src/generation/security/HtmlSanitizer.ts`

**Problem:** Scraped HTML may contain XSS payloads - inline handlers work even with dangerouslySetInnerHTML

**Solution:** DOMPurify + regex fallback for inline handlers

```typescript
import type { ISanitizer, SanitizationResult } from '../interfaces';
import type { ILogger } from '@core/interfaces';

// DOMPurify will be loaded dynamically to avoid bundling issues
type DOMPurifyType = {
  sanitize: (html: string, opts?: Record<string, unknown>) => string;
};

export class HtmlSanitizer implements ISanitizer {
  private dompurify: DOMPurifyType | null = null;
  
  // Critical: inline handlers that bypass DOMPurify
  private static readonly INLINE_HANDLER_PATTERN = /\s(on[a-z]+)\s*=/gi;
  private static readonly JAVASCRIPT_URL_PATTERN = /javascript\s*:/gi;
  private static readonly DATA_URL_PATTERN = /data\s*:\s*text\/html/gi;
  
  constructor(private readonly logger: ILogger) {}
  
  async initialize(): Promise<void> {
    // Dynamic import for isomorphic support
    if (typeof window !== 'undefined') {
      this.dompurify = await import('dompurify');
    } else {
      // Node.js: use jsdom's DOMPurify
      const { JSDOM } = await import('jsdom');
      const dom = new JSDOM('');
      this.dompurify = (await import('dompurify')).default(dom.window);
    }
  }
  
  sanitize(html: string): SanitizationResult {
    const removedAttributes: string[] = [];
    let wasSanitized = false;
    
    // 1. DOMPurify sanitization
    let clean = this.dompurify?.sanitize(html, {
      ALLOWED_TAGS: this.getAllowedTags(),
      ALLOWED_ATTR: this.getAllowedAttrs(),
      KEEP_CONTENT: true,
    }) ?? html;
    
    // 2. Remove inline handlers (DOMPurify may miss some)
    clean = clean.replace(HtmlSanitizer.INLINE_HANDLER_PATTERN, (match, handler) => {
      removedAttributes.push(handler);
      wasSanitized = true;
      return ' data-blocked-handler=';
    });
    
    // 3. Remove javascript: URLs
    clean = clean.replace(HtmlSanitizer.JAVASCRIPT_URL_PATTERN, () => {
      wasSanitized = true;
      return 'blocked:';
    });
    
    if (wasSanitized) {
      this.logger.warn('HTML sanitized', { removedAttributes });
    }
    
    return { html: clean, wasSanitized, removedAttributes };
  }
  
  hasDangerousContent(html: string): boolean {
    return HtmlSanitizer.INLINE_HANDLER_PATTERN.test(html) ||
           HtmlSanitizer.JAVASCRIPT_URL_PATTERN.test(html);
  }
  
  private getAllowedTags(): string[] {
    return [
      'a', 'abbr', 'address', 'article', 'aside', 'b', 'bdi', 'bdo',
      'blockquote', 'body', 'br', 'button', 'canvas', 'caption', 'cite',
      'code', 'col', 'colgroup', 'data', 'datalist', 'dd', 'del', 'details',
      'dfn', 'dialog', 'div', 'dl', 'dt', 'em', 'fieldset', 'figcaption',
      'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'head', 'header', 'hr', 'html', 'i', 'iframe', 'img', 'input',
      'ins', 'kbd', 'label', 'legend', 'li', 'main', 'map', 'mark',
      'menu', 'menuitem', 'meter', 'nav', 'ol', 'optgroup', 'option',
      'output', 'p', 'param', 'picture', 'pre', 'progress', 'q', 'rp',
      'rt', 'ruby', 's', 'samp', 'section', 'select', 'small', 'source',
      'span', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td',
      'template', 'textarea', 'tfoot', 'th', 'thead', 'time', 'title',
      'tr', 'track', 'u', 'ul', 'var', 'video', 'wbr', 'svg', 'path',
    ];
  }
  
  private getAllowedAttrs(): string[] {
    return [
      'class', 'id', 'style', 'title', 'lang', 'dir', 'hidden',
      'tabindex', 'accesskey', 'draggable', 'spellcheck',
      'href', 'target', 'rel', 'download', 'hreflang', 'type',
      'src', 'alt', 'width', 'height', 'loading', 'decoding',
      'name', 'value', 'placeholder', 'disabled', 'readonly',
      'checked', 'selected', 'multiple', 'accept', 'autocomplete',
      'min', 'max', 'step', 'pattern', 'required', 'autofocus',
      'rows', 'cols', 'wrap', 'for', 'form', 'action', 'method',
      'enctype', 'novalidate', 'autocomplete',
      // ARIA - CRITICAL for accessibility
      'aria-label', 'aria-labelledby', 'aria-describedby',
      'aria-expanded', 'aria-hidden', 'aria-live', 'aria-atomic',
      'aria-disabled', 'aria-selected', 'aria-checked', 'aria-pressed',
      'role',
      // Data attributes
      'data-*',
      // SVG
      'viewBox', 'fill', 'stroke', 'stroke-width', 'd', 'transform',
      'x', 'y', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2',
    ];
  }
}
```

---

### P1.2 - HtmlToJsxConverter (P0 - CORE)

**File:** `src/generation/transformers/HtmlToJsxConverter.ts`

**Problem:** HTML and JSX have different attribute names (class vs className)

**Solution:** Regex-based transformation + preserve ARIA/data-* attributes

```typescript
import type { IHtmlTransformer, TransformResult } from '../interfaces';
import type { ILogger } from '@core/interfaces';

export class HtmlToJsxConverter implements IHtmlTransformer {
  // HTML → JSX attribute mapping
  private static readonly ATTRIBUTE_MAP: Record<string, string> = {
    'class': 'className',
    'for': 'htmlFor',
    'tabindex': 'tabIndex',
    'readonly': 'readOnly',
    'maxlength': 'maxLength',
    'minlength': 'minLength',
    'cellpadding': 'cellPadding',
    'cellspacing': 'cellSpacing',
    'colspan': 'colSpan',
    'rowspan': 'rowSpan',
    'enctype': 'encType',
    'usemap': 'useMap',
    'frameborder': 'frameBorder',
    'contenteditable': 'contentEditable',
    'crossorigin': 'crossOrigin',
    'datetime': 'dateTime',
    'formaction': 'formAction',
    'formenctype': 'formEncType',
    'formmethod': 'formMethod',
    'formnovalidate': 'formNoValidate',
    'formtarget': 'formTarget',
    'inputmode': 'inputMode',
    'srcdoc': 'srcDoc',
    'srcset': 'srcSet',
  };
  
  // Self-closing tags that need / in JSX
  private static readonly VOID_ELEMENTS = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
    'link', 'meta', 'param', 'source', 'track', 'wbr',
  ]);
  
  constructor(private readonly logger: ILogger) {}
  
  transform(html: string): TransformResult {
    const imports = new Set<string>();
    const eventHandlers = new Map<string, string>();
    
    let jsx = html;
    
    // 1. Transform attributes
    jsx = this.transformAttributes(jsx);
    
    // 2. Transform event handlers
    jsx = this.transformEventHandlers(jsx, eventHandlers);
    
    // 3. Transform inline styles
    jsx = this.transformInlineStyles(jsx);
    
    // 4. Close void elements
    jsx = this.closeVoidElements(jsx);
    
    // 5. Transform HTML comments
    jsx = this.transformComments(jsx);
    
    // 6. Add React import if JSX detected
    if (this.isJsx(jsx)) {
      imports.add("import React from 'react';");
    }
    
    return { jsx, imports, eventHandlers };
  }
  
  needsTransformation(html: string): boolean {
    return /\bclass\s*=|<\w+[^>]*\s+onclick/i.test(html);
  }
  
  private transformAttributes(html: string): string {
    let result = html;
    
    // Transform mapped attributes
    for (const [htmlAttr, jsxAttr] of Object.entries(HtmlToJsxConverter.ATTRIBUTE_MAP)) {
      const regex = new RegExp(`\\b${htmlAttr}\\s*=`, 'gi');
      result = result.replace(regex, `${jsxAttr}=`);
    }
    
    // Preserve ARIA attributes (already kebab-case, keep as-is)
    // Preserve data-* attributes (already kebab-case, keep as-is)
    
    return result;
  }
  
  private transformEventHandlers(html: string, handlers: Map<string, string>): string {
    const eventMap: Record<string, string> = {
      'onclick': 'onClick',
      'onchange': 'onChange',
      'onsubmit': 'onSubmit',
      'oninput': 'onInput',
      'onfocus': 'onFocus',
      'onblur': 'onBlur',
      'onkeydown': 'onKeyDown',
      'onkeyup': 'onKeyUp',
      'onkeypress': 'onKeyPress',
      'onmousedown': 'onMouseDown',
      'onmouseup': 'onMouseUp',
      'onmouseover': 'onMouseOver',
      'onmouseout': 'onMouseOut',
      'onmouseenter': 'onMouseEnter',
      'onmouseleave': 'onMouseLeave',
    };
    
    let result = html;
    
    for (const [htmlEvent, jsxEvent] of Object.entries(eventMap)) {
      const regex = new RegExp(`${htmlEvent}\\s*=\\s*["']([^"']*)["']`, 'gi');
      result = result.replace(regex, (match, handler) => {
        const handlerId = `handler_${handlers.size}`;
        handlers.set(handlerId, handler);
        return `${jsxEvent}={${handlerId}}`;
      });
    }
    
    return result;
  }
  
  private transformInlineStyles(html: string): string {
    // style="color: red; font-size: 14px" → style={{ color: 'red', fontSize: '14px' }}
    return html.replace(
      /style\s*=\s*["']([^"']*)["']/gi,
      (_, styleString) => {
        const styleObj = this.parseStyleString(styleString);
        return `style={${JSON.stringify(styleObj)}}`;
      }
    );
  }
  
  private parseStyleString(style: string): Record<string, string> {
    const result: Record<string, string> = {};
    
    style.split(';').forEach(declaration => {
      const [prop, value] = declaration.split(':').map(s => s.trim());
      if (prop && value) {
        const camelProp = prop.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        result[camelProp] = value;
      }
    });
    
    return result;
  }
  
  private closeVoidElements(html: string): string {
    let result = html;
    
    for (const tag of HtmlToJsxConverter.VOID_ELEMENTS) {
      // <img ...> → <img ... />
      const regex = new RegExp(`<(${tag})([^>]*)(?<!\\/)>`, 'gi');
      result = result.replace(regex, '<$1$2 />');
    }
    
    return result;
  }
  
  private transformComments(html: string): string {
    // <!-- comment --> → {/* comment */}
    return html.replace(/<!--([\s\S]*?)-->/g, '{/*$1*/}');
  }
  
  private isJsx(content: string): boolean {
    return /<[A-Z]\w*|className=|onClick=/.test(content);
  }
}
```

---

### P1.3 - SvgToJsxTransformer (P0 - CRITICAL for icons)

**File:** `src/generation/transformers/SvgToJsxTransformer.ts`

**Problem:** SVG uses kebab-case attributes (stroke-width), JSX needs camelCase (strokeWidth)

**Solution:** Complete SVG attribute mapping + namespace handling

```typescript
import type { ILogger } from '@core/interfaces';

export class SvgToJsxTransformer {
  // Complete SVG attribute mapping - CRITICAL for icon libraries
  private static readonly SVG_ATTRIBUTE_MAP: Record<string, string> = {
    // Stroke attributes
    'stroke-width': 'strokeWidth',
    'stroke-linecap': 'strokeLinecap',
    'stroke-linejoin': 'strokeLinejoin',
    'stroke-miterlimit': 'strokeMiterlimit',
    'stroke-dasharray': 'strokeDasharray',
    'stroke-dashoffset': 'strokeDashoffset',
    'stroke-opacity': 'strokeOpacity',
    
    // Fill attributes
    'fill-opacity': 'fillOpacity',
    'fill-rule': 'fillRule',
    
    // Clip attributes
    'clip-path': 'clipPath',
    'clip-rule': 'clipRule',
    
    // Font attributes (SVG text)
    'font-family': 'fontFamily',
    'font-size': 'fontSize',
    'font-size-adjust': 'fontSizeAdjust',
    'font-stretch': 'fontStretch',
    'font-style': 'fontStyle',
    'font-variant': 'fontVariant',
    'font-weight': 'fontWeight',
    
    // Text attributes
    'text-anchor': 'textAnchor',
    'text-decoration': 'textDecoration',
    'text-rendering': 'textRendering',
    'unicode-bidi': 'unicodeBidi',
    'word-spacing': 'wordSpacing',
    'letter-spacing': 'letterSpacing',
    
    // Gradient attributes
    'gradient-units': 'gradientUnits',
    'gradient-transform': 'gradientTransform',
    'spread-method': 'spreadMethod',
    
    // Namespace attributes
    'xlink:href': 'xlinkHref',
    'xlink:title': 'xlinkTitle',
    'xlink:role': 'xlinkRole',
    'xlink:arcrole': 'xlinkArcrole',
    'xlink:show': 'xlinkShow',
    'xlink:actuate': 'xlinkActuate',
    'xml:lang': 'xmlLang',
    'xml:space': 'xmlSpace',
    'xml:base': 'xmlBase',
    
    // Other common attributes
    'alignment-baseline': 'alignmentBaseline',
    'baseline-shift': 'baselineShift',
    'color-interpolation': 'colorInterpolation',
    'color-interpolation-filters': 'colorInterpolationFilters',
    'color-profile': 'colorProfile',
    'color-rendering': 'colorRendering',
    'dominant-baseline': 'dominantBaseline',
    'enable-background': 'enableBackground',
    'flood-color': 'floodColor',
    'flood-opacity': 'floodOpacity',
    'image-rendering': 'imageRendering',
    'lighting-color': 'lightingColor',
    'marker-start': 'markerStart',
    'marker-mid': 'markerMid',
    'marker-end': 'markerEnd',
    'mask-type': 'maskType',
    'paint-order': 'paintOrder',
    'shape-rendering': 'shapeRendering',
    'stop-color': 'stopColor',
    'stop-opacity': 'stopOpacity',
    'writing-mode': 'writingMode',
    
    // Animation attributes
    'attribute-name': 'attributeName',
    'attribute-type': 'attributeType',
    'calc-mode': 'calcMode',
    'key-times': 'keyTimes',
    'key-splines': 'keySplines',
    'key-points': 'keyPoints',
    'repeat-count': 'repeatCount',
    'repeat-dur': 'repeatDur',
    
    // Preserve viewBox as-is (camelCase already)
    // 'viewBox' stays 'viewBox'
  };
  
  constructor(private readonly logger: ILogger) {}
  
  transform(svgHtml: string): string {
    let result = svgHtml;
    
    // Check if this is actually an SVG
    if (!/<svg[\s>]/i.test(result)) {
      return result;
    }
    
    // Transform all SVG attributes
    for (const [htmlAttr, jsxAttr] of Object.entries(SvgToJsxTransformer.SVG_ATTRIBUTE_MAP)) {
      // Match attribute with various quote styles
      const regex = new RegExp(`(${htmlAttr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\s*=`, 'gi');
      result = result.replace(regex, jsxAttr + '=');
    }
    
    return result;
  }
}
```

---

### P1.4 - EventHandlerExtractor (P1)

**File:** `src/generation/transformers/EventHandlerExtractor.ts`

**Problem:** CSS :hover states need React equivalents

**Solution:** Parse CSS pseudo-classes → generate React state/handlers

```typescript
import type { ILogger } from '@core/interfaces';

export interface ExtractedEvent {
  type: 'hover' | 'focus' | 'active' | 'click';
  cssSelector: string;
  cssProperties: Record<string, string>;
  reactHandler: string;
  hookCode: string;
}

export class EventHandlerExtractor {
  // CSS pseudo-classes to React handlers mapping
  private static readonly PSEUDO_MAP = {
    ':hover': { event: 'onMouseEnter', leaveEvent: 'onMouseLeave', state: 'isHovered' },
    ':focus': { event: 'onFocus', leaveEvent: 'onBlur', state: 'isFocused' },
    ':active': { event: 'onMouseDown', leaveEvent: 'onMouseUp', state: 'isActive' },
  };
  
  constructor(private readonly logger: ILogger) {}
  
  extractFromCss(css: string): ExtractedEvent[] {
    const events: ExtractedEvent[] = [];
    
    for (const [pseudo, config] of Object.entries(EventHandlerExtractor.PSEUDO_MAP)) {
      // Match .class:hover { ... }
      const regex = new RegExp(`([^{]+)${pseudo.replace(':', '\\:')}\\s*\\{([^}]+)\\}`, 'gi');
      let match;
      
      while ((match = regex.exec(css)) !== null) {
        const selector = match[1].trim();
        const properties = this.parseProperties(match[2]);
        
        events.push({
          type: pseudo.slice(1) as 'hover' | 'focus' | 'active',
          cssSelector: selector,
          cssProperties: properties,
          reactHandler: config.event,
          hookCode: this.generateHookCode(config.state, config.event, config.leaveEvent),
        });
      }
    }
    
    return events;
  }
  
  private parseProperties(cssBlock: string): Record<string, string> {
    const result: Record<string, string> = {};
    
    cssBlock.split(';').forEach(decl => {
      const [prop, value] = decl.split(':').map(s => s.trim());
      if (prop && value) {
        result[prop] = value;
      }
    });
    
    return result;
  }
  
  private generateHookCode(stateName: string, enterEvent: string, leaveEvent: string): string {
    return `const [${stateName}, set${stateName.charAt(0).toUpperCase() + stateName.slice(1)}] = useState(false);`;
  }
}
```

---

## PHASE 2: BUILD LAYER

### P2.1 - ComponentCodeBuilder (CORE)

**File:** `src/generation/builders/ComponentCodeBuilder.ts`

**Problem:** Need to assemble TSX from HTML + tokens + imports

**Solution:** Template-based component generation with proper typing

```typescript
import type { DetectedComponent } from '@analysis/types';
import type { DesignTokens } from '@analysis/types';
import type { ComponentDefinition, TransformResult } from '../types';
import type { ILogger } from '@core/interfaces';
import type { IHtmlTransformer } from '../interfaces';
import { SvgToJsxTransformer } from '../transformers/SvgToJsxTransformer';

export class ComponentCodeBuilder {
  private svgTransformer: SvgToJsxTransformer;
  
  constructor(
    private readonly htmlTransformer: IHtmlTransformer,
    private readonly logger: ILogger,
  ) {
    this.svgTransformer = new SvgToJsxTransformer(logger);
  }
  
  build(
    detected: DetectedComponent,
    tokens: DesignTokens,
    transformResult: TransformResult,
  ): ComponentDefinition {
    const name = this.toPascalCase(detected.name);
    
    // 1. Transform SVG attributes if present
    let jsx = this.svgTransformer.transform(transformResult.jsx);
    
    // 2. Apply design tokens as CSS custom properties
    jsx = this.applyTokens(jsx, tokens);
    
    // 3. Generate props interface
    const props = this.inferProps(detected);
    
    // 4. Assemble component
    const component = this.assembleComponent(name, jsx, props, transformResult);
    
    return {
      name,
      jsx: component,
      imports: this.generateImports(transformResult),
      props,
      hooks: this.extractHooks(transformResult),
      path: `src/components/${name}.tsx`,
    };
  }
  
  private assembleComponent(
    name: string,
    jsx: string,
    props: PropDefinition[],
    transformResult: TransformResult,
  ): string {
    const propsInterface = props.length > 0
      ? `interface ${name}Props {\n${props.map(p => `  ${p.name}${p.required ? '' : '?'}: ${p.type};`).join('\n')}\n}`
      : '';
    
    const propsParam = props.length > 0 ? `{ ${props.map(p => p.name).join(', ')} }: ${name}Props` : '';
    
    const hooksSection = transformResult.eventHandlers.size > 0
      ? '\n  // Event handlers would be generated here'
      : '';
    
    return `${propsInterface}

export const ${name}: React.FC${props.length > 0 ? `<${name}Props>` : ''} = (${propsParam}) => {${hooksSection}
  return (
${this.indent(jsx, 4)}
  );
};`;
  }
  
  private applyTokens(jsx: string, tokens: DesignTokens): string {
    // Replace hardcoded colors with token references
    // This is simplified - real implementation would use CSS custom properties
    return jsx;
  }
  
  private inferProps(detected: DetectedComponent): PropDefinition[] {
    const props: PropDefinition[] = [];
    
    // Common props for all components
    props.push({ name: 'className', type: 'string', required: false });
    
    // Component-specific props based on type
    if (detected.type === 'section') {
      props.push({ name: 'title', type: 'string', required: false });
      props.push({ name: 'children', type: 'React.ReactNode', required: false });
    }
    
    if (detected.type === 'widget') {
      props.push({ name: 'variant', type: "'primary' | 'secondary'", required: false });
    }
    
    return props;
  }
  
  private generateImports(transformResult: TransformResult): ImportStatement[] {
    const imports: ImportStatement[] = [];
    
    if (transformResult.imports.size > 0) {
      imports.push({
        source: 'react',
        specifiers: ['React', 'useState', 'useEffect'],
        isDefault: false,
      });
    }
    
    return imports;
  }
  
  private extractHooks(transformResult: TransformResult): string[] {
    const hooks: string[] = [];
    
    if (transformResult.eventHandlers.size > 0) {
      hooks.push('useState');
    }
    
    return hooks;
  }
  
  private toPascalCase(str: string): string {
    return str
      .replace(/[-_\s]+(.)?/g, (_, c) => c ? c.toUpperCase() : '')
      .replace(/^(.)/, c => c.toUpperCase());
  }
  
  private indent(str: string, spaces: number): string {
    const indent = ' '.repeat(spaces);
    return str.split('\n').map(line => indent + line).join('\n');
  }
}
```

---

### P2.2 - ImportResolver (SRP)

**File:** `src/generation/builders/ImportResolver.ts`

**Problem:** Components may depend on each other, need correct import order

**Solution:** Build dependency graph and resolve paths

```typescript
import type { ComponentDefinition, ImportStatement } from '../types';
import type { ILogger } from '@core/interfaces';

export class ImportResolver {
  constructor(private readonly logger: ILogger) {}
  
  /**
   * Resolve imports between components
   * Returns components in correct dependency order
   */
  resolveOrder(components: ComponentDefinition[]): ComponentDefinition[] {
    // Build dependency graph
    const graph = this.buildDependencyGraph(components);
    
    // Topological sort for correct import order
    return this.topologicalSort(components, graph);
  }
  
  /**
   * Generate import statements for a component
   */
  generateImports(component: ComponentDefinition, allComponents: ComponentDefinition[]): string[] {
    const imports: string[] = [];
    
    // React import
    imports.push("import React from 'react';");
    
    // Component imports (children)
    for (const child of component.imports) {
      const childComponent = allComponents.find(c => c.name === child.source);
      if (childComponent) {
        const relativePath = this.getRelativePath(component.path, childComponent.path);
        imports.push(`import { ${child.source} } from '${relativePath}';`);
      }
    }
    
    return imports;
  }
  
  private buildDependencyGraph(components: ComponentDefinition[]): Map<string, Set<string>> {
    const graph = new Map<string, Set<string>>();
    
    for (const comp of components) {
      const deps = new Set<string>();
      
      // Check JSX for child component usage
      for (const other of components) {
        if (comp.name !== other.name && comp.jsx.includes(`<${other.name}`)) {
          deps.add(other.name);
        }
      }
      
      graph.set(comp.name, deps);
    }
    
    return graph;
  }
  
  private topologicalSort(
    components: ComponentDefinition[],
    graph: Map<string, Set<string>>,
  ): ComponentDefinition[] {
    const visited = new Set<string>();
    const result: ComponentDefinition[] = [];
    
    const visit = (name: string) => {
      if (visited.has(name)) return;
      visited.add(name);
      
      const deps = graph.get(name) || new Set();
      for (const dep of deps) {
        visit(dep);
      }
      
      const component = components.find(c => c.name === name);
      if (component) result.push(component);
    };
    
    for (const comp of components) {
      visit(comp.name);
    }
    
    return result;
  }
  
  private getRelativePath(from: string, to: string): string {
    // Simplified path resolution
    const fromDir = from.substring(0, from.lastIndexOf('/'));
    const toDir = to.substring(0, to.lastIndexOf('/'));
    
    if (fromDir === toDir) {
      return `./${to.split('/').pop()?.replace('.tsx', '')}`;
    }
    
    return `../${to.split('/').pop()?.replace('.tsx', '')}`;
  }
}
```

---

## PHASE 3: OUTPUT LAYER

### P3.1 - ProjectBundler

**File:** `src/generation/bundlers/ProjectBundler.ts`

**Problem:** Need to package all components, assets, and config into deployable format

**Solution:** Generate manifest + file map + asset bundle

```typescript
import type { ComponentDefinition, ProjectBundle, ProjectManifest } from '../types';
import type { DesignTokens } from '@analysis/types';
import type { ILogger } from '@core/interfaces';

export class ProjectBundler {
  constructor(private readonly logger: ILogger) {}
  
  bundle(
    components: ComponentDefinition[],
    tokens: DesignTokens,
    projectName: string,
  ): ProjectBundle {
    const files = new Map<string, string>();
    const assets = new Map<string, Buffer>();
    
    // 1. Generate component files
    for (const comp of components) {
      files.set(comp.path, this.generateComponentFile(comp));
    }
    
    // 2. Generate App.tsx
    files.set('src/App.tsx', this.generateAppFile(components));
    
    // 3. Generate index.css with tokens
    files.set('src/index.css', this.generateCssFile(tokens));
    
    // 4. Generate main.tsx entry point
    files.set('src/main.tsx', this.generateEntryFile());
    
    // 5. Generate package.json
    files.set('package.json', this.generatePackageJson(projectName));
    
    // 6. Generate manifest
    const manifest: ProjectManifest = {
      name: projectName,
      version: '1.0.0',
      entryPoint: 'src/main.tsx',
      components: components.map(c => c.path),
      tokens,
      createdAt: Date.now(),
    };
    
    return { manifest, files, assets };
  }
  
  private generateComponentFile(comp: ComponentDefinition): string {
    const imports = comp.imports.map(i => 
      i.isDefault 
        ? `import ${i.specifiers[0]} from '${i.source}';`
        : `import { ${i.specifiers.join(', ')} } from '${i.source}';`
    ).join('\n');
    
    return `${imports}

${comp.jsx}
`;
  }
  
  private generateAppFile(components: ComponentDefinition[]): string {
    const imports = components.map(c => 
      `import { ${c.name} } from './components/${c.name}';`
    ).join('\n');
    
    const usage = components.map(c => `      <${c.name} />`).join('\n');
    
    return `${imports}

export function App() {
  return (
    <div className="min-h-screen">
${usage}
    </div>
  );
}
`;
  }
  
  private generateCssFile(tokens: DesignTokens): string {
    return `@tailwind base;
@tailwind components;
@tailwind utilities;

:root {
  --color-primary: ${tokens.colors.primary};
  --color-secondary: ${tokens.colors.secondary};
  --color-accent: ${tokens.colors.accent};
  --color-background: ${tokens.colors.background};
  --color-text: ${tokens.colors.text};
}

body {
  font-family: ${tokens.fonts.body ?? 'system-ui, sans-serif'};
  background-color: var(--color-background);
  color: var(--color-text);
}
`;
  }
  
  private generateEntryFile(): string {
    return `import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
`;
  }
  
  private generatePackageJson(name: string): string {
    return JSON.stringify({
      name: name.toLowerCase().replace(/\s+/g, '-'),
      version: '1.0.0',
      type: 'module',
      scripts: {
        dev: 'vite',
        build: 'vite build',
        preview: 'vite preview',
      },
      dependencies: {
        react: '^19.0.0',
        'react-dom': '^19.0.0',
      },
      devDependencies: {
        '@types/react': '^19.0.0',
        '@types/react-dom': '^19.0.0',
        '@vitejs/plugin-react': '^5.0.0',
        typescript: '^5.0.0',
        vite: '^7.0.0',
        tailwindcss: '^4.0.0',
      },
    }, null, 2);
  }
}
```

---

## PHASE 4: DI INTEGRATION

### P4.1 - Update DI Container

**File:** `src/di/container.ts` (MODIFY)

**Why:** Integrate new generation modules with existing DI pattern

```typescript
// ADD to imports
import { HtmlSanitizer } from '@generation/security/HtmlSanitizer';
import { HtmlToJsxConverter } from '@generation/transformers/HtmlToJsxConverter';
import { SvgToJsxTransformer } from '@generation/transformers/SvgToJsxTransformer';
import { ComponentCodeBuilder } from '@generation/builders/ComponentCodeBuilder';
import { ImportResolver } from '@generation/builders/ImportResolver';
import { ProjectBundler } from '@generation/bundlers/ProjectBundler';

// ADD to Container interface
export interface Container {
  // ... existing ...
  // Generation modules
  htmlSanitizer: HtmlSanitizer;
  htmlToJsxConverter: HtmlToJsxConverter;
  svgTransformer: SvgToJsxTransformer;
  componentBuilder: ComponentCodeBuilder;
  importResolver: ImportResolver;
  projectBundler: ProjectBundler;
}

// ADD to createContainer function
// 16. Create generation layer
const htmlSanitizer = new HtmlSanitizer(logger);
await htmlSanitizer.initialize(); // Load DOMPurify

const htmlToJsxConverter = new HtmlToJsxConverter(logger);
const svgTransformer = new SvgToJsxTransformer(logger);
const componentBuilder = new ComponentCodeBuilder(htmlToJsxConverter, logger);
const importResolver = new ImportResolver(logger);
const projectBundler = new ProjectBundler(logger);

// ADD to return object
return {
  // ... existing ...
  htmlSanitizer,
  htmlToJsxConverter,
  svgTransformer,
  componentBuilder,
  importResolver,
  projectBundler,
};
```

---

## COMPLETE TODO CHECKLIST

### PHASE 0: FOUNDATION (Day 1)

| # | Task | File | Priority | Est. |
|---|------|------|----------|------|
| 0.1 | Create generation/ directory structure | - | P0 | 10m |
| 0.2 | Define types.ts | src/generation/types.ts | P0 | 30m |
| 0.3 | Define IHtmlTransformer interface | src/generation/interfaces/ | P0 | 15m |
| 0.4 | Define ISanitizer interface | src/generation/interfaces/ | P0 | 15m |
| 0.5 | Define IComponentBuilder interface | src/generation/interfaces/ | P0 | 15m |
| 0.6 | Create index.ts barrel export | src/generation/index.ts | P0 | 10m |
| 0.7 | Add dompurify to package.json | package.json | P0 | 5m |

### PHASE 1: TRANSFORM (Days 2-3)

| # | Task | File | Priority | Est. |
|---|------|------|----------|------|
| 1.1 | Implement HtmlSanitizer | src/generation/security/HtmlSanitizer.ts | P0 | 2h |
| 1.2 | Implement HtmlToJsxConverter | src/generation/transformers/HtmlToJsxConverter.ts | P0 | 2h |
| 1.3 | Implement SvgToJsxTransformer | src/generation/transformers/SvgToJsxTransformer.ts | P0 | 1.5h |
| 1.4 | Implement StyleToObjectConverter | src/generation/transformers/StyleToObjectConverter.ts | P1 | 1h |
| 1.5 | Implement EventHandlerExtractor | src/generation/transformers/EventHandlerExtractor.ts | P1 | 1h |
| 1.6 | Write unit tests for transformers | src/generation/__tests__/ | P1 | 1h |

### PHASE 2: BUILD (Days 4-5)

| # | Task | File | Priority | Est. |
|---|------|------|----------|------|
| 2.1 | Implement ComponentCodeBuilder | src/generation/builders/ComponentCodeBuilder.ts | P0 | 2h |
| 2.2 | Implement FormComponentBuilder | src/generation/builders/FormComponentBuilder.ts | P1 | 1.5h |
| 2.3 | Implement ImportResolver | src/generation/builders/ImportResolver.ts | P0 | 1h |
| 2.4 | Write integration tests | src/generation/__tests__/ | P1 | 1h |

### PHASE 3: OUTPUT (Days 6-7)

| # | Task | File | Priority | Est. |
|---|------|------|----------|------|
| 3.1 | Implement ProjectBundler | src/generation/bundlers/ProjectBundler.ts | P0 | 2h |
| 3.2 | Implement StaticHtmlGenerator | src/generation/bundlers/StaticHtmlGenerator.ts | P1 | 1h |
| 3.3 | Implement ViteProjectGenerator | src/generation/bundlers/ViteProjectGenerator.ts | P2 | 1h |

### PHASE 4: INTEGRATION (Days 8-10)

| # | Task | File | Priority | Est. |
|---|------|------|----------|------|
| 4.1 | Update DI container | src/di/container.ts | P0 | 30m |
| 4.2 | Add IPC handlers for generation | src/main/ipc-handlers.ts | P0 | 1h |
| 4.3 | Add React tab to Electron UI | src/renderer/src/components/ | P1 | 2h |
| 4.4 | End-to-end testing | - | P0 | 2h |
| 4.5 | Documentation | docs/react-generation.md | P2 | 1h |

---

## DEPENDENCIES

### Required (1)

```json
{
  "dompurify": "^3.0.0"
}
```

### Already Have (REUSE - DRY)

- `playwright` - DOM parsing via page.evaluate()
- `postcss` - CSS parsing (already in CssTokenExtractor)
- `@babel/parser` - JS AST (already in JsAnalyzer)
- `typescript` - Type generation

### NOT NEEDED (Over-engineering avoided)

- ~~jsdom~~ - Playwright already does DOM
- ~~cheerio~~ - Playwright already does parsing
- ~~svgo~~ - SVG optimization not critical

---

## RISK MITIGATION

| Risk | Probability | Mitigation |
|------|-------------|------------|
| XSS bypass | Medium | DOMPurify + regex double-check |
| SVG attr missed | Low | Complete attribute map from spec |
| Form state bugs | Medium | Extensive test fixtures |
| Import cycle | Low | Topological sort in ImportResolver |
| Memory leak | Low | Streaming output for large sites |