/**
 * Детектор HTML компонентов
 *
 * Использует Playwright page.evaluate() - БЕЗ новых зависимостей
 *
 * SOLID: Dependency Inversion Principle (DIP)
 * Зависит от абстракции IHtmlComponentDetector
 */

import type { Page } from 'playwright';
import type { ILogger } from '@core/interfaces/ILogger';
import type { IHtmlComponentDetector } from './interfaces';
import type { DetectedComponent, ComponentManifest } from './types';

type ComponentType = DetectedComponent['type'];

interface DetectedComponentRaw {
  id: string;
  name: string;
  type: ComponentType;
  selector: string;
  depth: number;
  cssClasses: string[];
  html: string;
}

const SEMANTIC_MAP: Record<string, { name: string; type: ComponentType }> = {
  'header': { name: 'Header', type: 'layout' },
  'footer': { name: 'Footer', type: 'layout' },
  'nav': { name: 'Navigation', type: 'layout' },
  'main': { name: 'Main', type: 'layout' },
  'aside': { name: 'Sidebar', type: 'layout' },
  'article': { name: 'Article', type: 'section' },
  'section': { name: 'Section', type: 'section' },
};

const CLASS_PATTERNS: Array<{ pattern: RegExp; name: string; type: ComponentType }> = [
  { pattern: /hero|banner/i, name: 'Hero', type: 'section' },
  { pattern: /features?|services|offerings/i, name: 'Features', type: 'section' },
  { pattern: /testimonials?|reviews|feedback/i, name: 'Testimonials', type: 'section' },
  { pattern: /pricing|plans|packages/i, name: 'Pricing', type: 'section' },
  { pattern: /contact|newsletter|subscribe/i, name: 'Contact', type: 'section' },
  { pattern: /gallery|portfolio|works/i, name: 'Gallery', type: 'section' },
  { pattern: /about|team|company/i, name: 'About', type: 'section' },
  { pattern: /faq|questions|help/i, name: 'FAQ', type: 'section' },
  { pattern: /cta|call-to-action|action/i, name: 'CTA', type: 'widget' },
  { pattern: /card|item|box/i, name: 'Card', type: 'widget' },
  { pattern: /modal|dialog|popup/i, name: 'Modal', type: 'widget' },
  { pattern: /slider|carousel/i, name: 'Slider', type: 'widget' },
  { pattern: /btn|button/i, name: 'Button', type: 'element' },
  { pattern: /logo|brand/i, name: 'Logo', type: 'element' },
];

export class HtmlComponentDetector implements IHtmlComponentDetector {
  constructor(private readonly logger: ILogger) {}

  async detectFromPage(page: Page, baseUrl: string): Promise<ComponentManifest> {
    this.logger.info('Detecting components from page', { baseUrl });

    const components = await page.evaluate(
      ({ semanticMap, classPatterns }) => {
        const results: DetectedComponentRaw[] = [];
        let counter = 0;
        const seenSelectors = new Set<string>();

        // 1. Semantic elements
        for (const [tag, config] of Object.entries(semanticMap)) {
          const elements = document.querySelectorAll(tag);
          elements.forEach((el, idx) => {
            const selector = `${tag}:nth-of-type(${idx + 1})`;
            if (seenSelectors.has(selector)) return;
            seenSelectors.add(selector);

            results.push({
              id: `${config.name.toLowerCase()}-${idx}`,
              name: config.name,
              type: config.type,
              selector,
              depth: 0,
              cssClasses: Array.from(el.classList),
              html: el.outerHTML,
            });
          });
        }

        // 2. Class-based patterns
        for (const { pattern, name, type } of classPatterns) {
          const allElements = document.querySelectorAll('*');
          allElements.forEach((el) => {
            const classes = Array.from(el.classList);
            const matchingClass = classes.find(c => pattern.test(c));
            
            if (matchingClass) {
              const selector = `.${matchingClass}`;
              const isAlreadyIncluded = results.some(r => 
                r.html.includes(el.outerHTML.substring(0, 100))
              );
              
              if (!isAlreadyIncluded && el.outerHTML.length < 50000) {
                results.push({
                  id: `${name.toLowerCase()}-${counter++}`,
                  name,
                  type,
                  selector,
                  depth: 0,
                  cssClasses: classes,
                  html: el.outerHTML,
                });
              }
            }
          });
        }

        return results;
      },
      { semanticMap: SEMANTIC_MAP, classPatterns: CLASS_PATTERNS }
    );

    const classMapping = this.buildClassMapping(components);

    this.logger.info('Components detected', { 
      count: components.length,
      types: [...new Set(components.map(c => c.type))]
    });

    return {
      baseUrl,
      timestamp: Date.now(),
      components,
      classMapping,
    };
  }

  detectFromHtml(html: string, baseUrl: string): ComponentManifest {
    this.logger.warn('detectFromHtml is less accurate than detectFromPage');

    const components: DetectedComponent[] = [];
    let counter = 0;

    // Semantic elements
    for (const [tag, config] of Object.entries(SEMANTIC_MAP)) {
      const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'gi');
      let match: RegExpExecArray | null;
      while ((match = regex.exec(html)) !== null) {
        if (!match[0]) continue;
        components.push({
          id: `${config.name.toLowerCase()}-${counter++}`,
          name: config.name,
          type: config.type,
          selector: tag,
          depth: 0,
          cssClasses: this.extractClasses(match[0]),
          html: match[0],
        });
      }
    }

    // Class patterns
    for (const { pattern, name, type } of CLASS_PATTERNS) {
      const regex = new RegExp(
        `<([a-z]+)[^>]*class=["'][^"']*${pattern.source}[^"']*["'][^>]*>([\\s\\S]*?)<\\/\\1>`,
        'gi'
      );
      let match: RegExpExecArray | null;
      while ((match = regex.exec(html)) !== null) {
        if (!match[0]) continue;
        if (!components.some(c => c.html.includes(match![0].substring(0, 100)))) {
          components.push({
            id: `${name.toLowerCase()}-${counter++}`,
            name,
            type,
            selector: `.${pattern.source}`,
            depth: 0,
            cssClasses: this.extractClasses(match[0]),
            html: match[0],
          });
        }
      }
    }

    const classMapping = this.buildClassMapping(components);

    return {
      baseUrl,
      timestamp: Date.now(),
      components,
      classMapping,
    };
  }

  private buildClassMapping(components: DetectedComponent[]): Record<string, string[]> {
    const mapping: Record<string, string[]> = {};
    for (const comp of components) {
      for (const cls of comp.cssClasses) {
        if (!mapping[cls]) mapping[cls] = [];
        if (!mapping[cls].includes(comp.id)) {
          mapping[cls].push(comp.id);
        }
      }
    }
    return mapping;
  }

  private extractClasses(html: string): string[] {
    const classMatch = html.match(/class=["']([^"']+)["']/);
    if (!classMatch || !classMatch[1]) return [];
    return classMatch[1].split(/\s+/).filter(Boolean);
  }
}
