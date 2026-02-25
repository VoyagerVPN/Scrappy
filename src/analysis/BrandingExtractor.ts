/**
 * Извлекатель брендинга - Facade
 *
 * SOLID:
 * - Single Responsibility: Координирует экстракторы, не делает извлечение сам
 * - Dependency Inversion: Зависит от абстракций IColorExtractor, IFontExtractor, ILogoExtractor
 */

import type { ILogger } from '@core/interfaces/ILogger';
import type { 
  IBrandingExtractor, 
  IColorExtractor, 
  IFontExtractor, 
  ILogoExtractor 
} from './interfaces';
import type { DesignTokens } from './types';
import { ColorExtractor } from './extractors/ColorExtractor';
import { FontExtractor } from './extractors/FontExtractor';
import { LogoExtractor } from './extractors/LogoExtractor';

export class BrandingExtractor implements IBrandingExtractor {
  constructor(
    private readonly logger: ILogger,
    private readonly colorExtractor: IColorExtractor = new ColorExtractor(),
    private readonly fontExtractor: IFontExtractor = new FontExtractor(),
    private readonly logoExtractor: ILogoExtractor = new LogoExtractor(),
  ) {}

  extract(html: string, css: string, baseUrl: string): DesignTokens {
    this.logger.info('Extracting branding', { 
      htmlLength: html.length, 
      cssLength: css.length 
    });

    try {
      const logo = this.logoExtractor.extract(html, baseUrl);
      const brandName = this.extractBrandName(html);
      
      const tokens: DesignTokens = {
        colors: this.colorExtractor.extract(html, css),
        fonts: this.fontExtractor.extract(html, css),
        colorScheme: this.detectColorScheme(html),
      };

      if (logo) {
        tokens.logo = logo;
      }
      if (brandName) {
        tokens.brandName = brandName;
      }

      this.logger.info('Branding extracted', {
        hasPrimary: !!tokens.colors.primary,
        hasLogo: !!tokens.logo,
        brandName: tokens.brandName,
      });

      return tokens;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.logger.error('Branding extraction failed', new Error(errorMessage));
      
      return {
        colors: {
          primary: '',
          secondary: '',
          accent: '',
          background: '',
          text: '',
        },
        fonts: {},
        colorScheme: 'light',
      };
    }
  }

  private extractBrandName(html: string): string | undefined {
    const ogMatch = html.match(
      /<meta[^>]*property=["']og:site_name["'][^>]*content=["']([^"']+)["']/i
    );
    if (ogMatch && ogMatch[1]) return ogMatch[1].trim();

    const twitterMatch = html.match(
      /<meta[^>]*name=["']twitter:site["'][^>]*content=["']@?([^"']+)["']/i
    );
    if (twitterMatch && twitterMatch[1]) return twitterMatch[1].trim();

    const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
    if (titleMatch && titleMatch[1]) {
      const cleaned = titleMatch[1]
        .replace(/\s*[-|–—]\s*.*$/, '')
        .replace(/\s*:\s*.*$/, '')
        .replace(/\s*\|\s*.*$/, '')
        .trim();
      
      if (cleaned && cleaned.length > 0 && cleaned.length < 50) {
        return cleaned;
      }
    }

    const h1Match = html.match(/<h1[^>]*>([^<]+)</i);
    if (h1Match && h1Match[1]) {
      const text = h1Match[1].trim();
      if (text && text.length < 50) {
        return text;
      }
    }

    const urlMatch = html.match(
      /(?:<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']|<meta[^>]*property=["']og:url["'][^>]*content=["']([^"']+)["'])/i
    );
    if (urlMatch) {
      const url = urlMatch[1] || urlMatch[2];
      if (url) {
        try {
          const hostname = new URL(url).hostname;
          const brand = hostname.replace(/^www\./, '').split('.')[0];
          if (brand) {
            return brand.charAt(0).toUpperCase() + brand.slice(1);
          }
        } catch {
          // Invalid URL
        }
      }
    }

    return undefined;
  }

  private detectColorScheme(html: string): 'light' | 'dark' {
    const lower = html.toLowerCase();

    if (
      lower.includes('class="dark"') ||
      lower.includes("class='dark'") ||
      lower.includes('class="dark-mode"') ||
      lower.includes('data-theme="dark"') ||
      lower.includes('data-bs-theme="dark"') ||
      lower.includes('color-scheme: dark') ||
      lower.includes('prefers-color-scheme: dark')
    ) {
      return 'dark';
    }

    if (
      lower.includes('class="light"') ||
      lower.includes("class='light'") ||
      lower.includes('data-theme="light"') ||
      lower.includes('data-bs-theme="light"')
    ) {
      return 'light';
    }

    return 'light';
  }
}
