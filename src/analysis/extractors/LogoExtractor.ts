/**
 * Извлечение логотипа из HTML
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Только извлечение информации о логотипе
 */

import type { ILogoExtractor } from '../interfaces';
import type { LogoInfo } from '../types';

export class LogoExtractor implements ILogoExtractor {
  extract(html: string, baseUrl: string): LogoInfo | undefined {
    // 1. Ищем логотип по class с "logo"
    const imgClassMatch = html.match(/<img[^>]*class=["'][^"']*\blogo\b[^"']*["'][^>]*src=["']([^"']+)["']/i);
    if (imgClassMatch && imgClassMatch[1]) {
      const fullTag = this.findFullTag(html, imgClassMatch[1]);
      const sizes = this.extractSizes(fullTag);
      return {
        url: this.resolveUrl(imgClassMatch[1], baseUrl),
        ...sizes,
      };
    }

    // 2. SVG logo
    const svgMatch = html.match(/<svg[^>]*class=["'][^"']*\blogo\b[^"']*["']/i);
    if (svgMatch) {
      return { url: 'inline-svg' };
    }

    // 3. Favicon
    const iconMatch = html.match(/<link[^>]*rel=["']icon["'][^>]*href=["']([^"']+)["']/i);
    if (iconMatch && iconMatch[1]) {
      return {
        url: this.resolveUrl(iconMatch[1], baseUrl),
        width: 32,
        height: 32,
      };
    }

    // 4. Apple touch icon
    const appleMatch = html.match(/<link[^>]*rel=["']apple-touch-icon["'][^>]*href=["']([^"']+)["']/i);
    if (appleMatch && appleMatch[1]) {
      return {
        url: this.resolveUrl(appleMatch[1], baseUrl),
        width: 180,
        height: 180,
      };
    }

    return undefined;
  }

  private findFullTag(html: string, srcPart: string): string {
    const escaped = this.escapeRegex(srcPart);
    const pattern = new RegExp(`<img[^>]*src=["']${escaped}["'][^>]*>`, 'i');
    const match = html.match(pattern);
    return match?.[0] ?? '';
  }

  private extractSizes(tag: string): { width?: number; height?: number } {
    const result: { width?: number; height?: number } = {};

    const widthMatch = tag.match(/width=["'](\d+)["']/i);
    if (widthMatch && widthMatch[1]) {
      result.width = parseInt(widthMatch[1]);
    }

    const heightMatch = tag.match(/height=["'](\d+)["']/i);
    if (heightMatch && heightMatch[1]) {
      result.height = parseInt(heightMatch[1]);
    }

    return result;
  }

  private resolveUrl(path: string, base: string): string {
    if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
      return path;
    }

    try {
      return new URL(path, base).href;
    } catch {
      return path;
    }
  }

  private escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
