/**
 * Извлечение цветов из HTML и CSS
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Только извлечение цветовой палитры
 */

import type { IColorExtractor } from '../interfaces';
import type { ColorTokens } from '../types';

const CSS_COLOR_VARS: Record<keyof ColorTokens, string[]> = {
  primary: [
    '--color-primary', '--primary', '--primary-color', '--brand-color',
    '--accent-color', '--accent', '--main-color', '--theme-color',
  ],
  secondary: [
    '--color-secondary', '--secondary', '--secondary-color',
  ],
  accent: [
    '--accent', '--accent-color', '--highlight-color', '--emphasis-color',
  ],
  background: [
    '--background', '--bg', '--bg-color', '--background-color',
    '--surface', '--surface-color', '--body-bg',
  ],
  text: [
    '--text-color', '--text', '--foreground', '--color-text',
    '--font-color', '--body-color',
  ],
};

const EMPTY_COLORS = new Set([
  'transparent', 'inherit', 'initial', 'none',
  'rgba(0,0,0,0)', 'rgba(0, 0, 0, 0)',
]);

export class ColorExtractor implements IColorExtractor {
  extract(html: string, css: string): ColorTokens {
    const colors: ColorTokens = {
      primary: '',
      secondary: '',
      accent: '',
      background: '',
      text: '',
    };

    this.extractFromCssVars(css, colors);
    this.extractFromMeta(html, colors);
    this.extractFromFrequency(css, colors);

    return colors;
  }

  private extractFromCssVars(css: string, colors: ColorTokens): void {
    for (const key of Object.keys(CSS_COLOR_VARS) as Array<keyof ColorTokens>) {
      if (colors[key]) continue;

      const vars = CSS_COLOR_VARS[key];
      if (!vars) continue;

      for (const varName of vars) {
        const regex = new RegExp(`${this.escapeRegex(varName)}\\s*:\\s*([^;]+)`, 'i');
        const match = css.match(regex);
        if (match && match[1] && !EMPTY_COLORS.has(match[1].trim().toLowerCase())) {
          colors[key] = match[1].trim();
          break;
        }
      }
    }
  }

  private extractFromMeta(html: string, colors: ColorTokens): void {
    if (!colors.primary) {
      const themeMatch = html.match(
        /<meta\s+[^>]*name=["']theme-color["'][^>]*content=["']([^"']+)["']/i
      );
      if (themeMatch && themeMatch[1] && !EMPTY_COLORS.has(themeMatch[1].toLowerCase())) {
        colors.primary = themeMatch[1];
      }
    }

    if (!colors.primary) {
      const tileMatch = html.match(
        /<meta\s+[^>]*name=["']msapplication-TileColor["'][^>]*content=["']([^"']+)["']/i
      );
      if (tileMatch && tileMatch[1] && !EMPTY_COLORS.has(tileMatch[1].toLowerCase())) {
        colors.primary = tileMatch[1];
      }
    }

    if (!colors.background) {
      const appleMatch = html.match(
        /<meta\s+[^>]*name=["']apple-mobile-web-app-status-bar-style["'][^>]*content=["']([^"']+)["']/i
      );
      if (appleMatch && appleMatch[1]) {
        const style = appleMatch[1].toLowerCase();
        if (style === 'black-translucent' || style === 'black') {
          colors.background = '#000000';
        }
      }
    }
  }

  private extractFromFrequency(css: string, colors: ColorTokens): void {
    if (colors.background && colors.text && colors.primary) return;

    const colorPattern = /(?:#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\))/g;
    const colorCounts = new Map<string, number>();

    let match;
    while ((match = colorPattern.exec(css)) !== null) {
      const color = match[0].toLowerCase();
      if (EMPTY_COLORS.has(color)) continue;
      colorCounts.set(color, (colorCounts.get(color) ?? 0) + 1);
    }

    const sorted = [...colorCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([color]) => color);

    if (!colors.background && sorted.length > 0) {
      const lightColor = sorted.find(c => this.isLightColor(c));
      if (lightColor) colors.background = lightColor;
    }

    if (!colors.text && sorted.length > 1) {
      const darkColor = sorted.find(c => this.isDarkColor(c));
      if (darkColor) colors.text = darkColor;
    }

    if (!colors.primary && sorted.length > 2) {
      const accentColor = sorted.find(c => this.isAccentColor(c));
      if (accentColor) colors.primary = accentColor;
    }
  }

  private escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private isLightColor(color: string): boolean {
    const rgb = this.parseColorToRgb(color);
    if (!rgb) return false;
    const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
    return luminance > 0.7;
  }

  private isDarkColor(color: string): boolean {
    const rgb = this.parseColorToRgb(color);
    if (!rgb) return false;
    const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
    return luminance < 0.3;
  }

  private isAccentColor(color: string): boolean {
    const rgb = this.parseColorToRgb(color);
    if (!rgb) return false;
    const max = Math.max(rgb.r, rgb.g, rgb.b);
    const min = Math.min(rgb.r, rgb.g, rgb.b);
    const saturation = max === 0 ? 0 : (max - min) / max;
    return saturation > 0.5;
  }

  private parseColorToRgb(color: string): { r: number; g: number; b: number } | null {
    if (color.startsWith('#')) {
      const hex = color.slice(1);
      if (hex.length === 3) {
        const r = hex[0];
        const g = hex[1];
        const b = hex[2];
        if (!r || !g || !b) return null;
        return {
          r: parseInt(r + r, 16),
          g: parseInt(g + g, 16),
          b: parseInt(b + b, 16),
        };
      }
      if (hex.length === 6) {
        return {
          r: parseInt(hex.slice(0, 2), 16),
          g: parseInt(hex.slice(2, 4), 16),
          b: parseInt(hex.slice(4, 6), 16),
        };
      }
    }

    const rgbMatch = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (rgbMatch) {
      const r = rgbMatch[1];
      const g = rgbMatch[2];
      const b = rgbMatch[3];
      if (!r || !g || !b) return null;
      return {
        r: parseInt(r),
        g: parseInt(g),
        b: parseInt(b),
      };
    }

    return null;
  }
}
