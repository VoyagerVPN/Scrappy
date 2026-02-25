/**
 * Маппер CSS → Tailwind
 *
 * SOLID:
 * - Open/Closed Principle: новые стратегии добавляются через ITailwindMappingStrategy
 * - Dependency Inversion: зависит от абстракции ITailwindMappingStrategy
 */

import type { ILogger } from '@core/interfaces/ILogger';
import type { ITailwindMapper, ITailwindMappingStrategy } from './interfaces';
import type { TailwindConfig, TailwindMapping, DesignTokens } from './types';
import { DEFAULT_STRATEGIES } from './strategies';

export class TailwindMapper implements ITailwindMapper {
  private readonly strategies: ITailwindMappingStrategy[];

  constructor(
    private readonly logger: ILogger,
    strategies?: ITailwindMappingStrategy[],
  ) {
    this.strategies = strategies ?? [...DEFAULT_STRATEGIES];
    
    this.logger.info('TailwindMapper initialized', {
      strategies: this.strategies.map(s => s.name),
    });
  }

  generateConfig(tokens: DesignTokens): TailwindConfig {
    this.logger.info('Generating Tailwind config from tokens');

    const fontFamily: Record<string, string> = {};
    if (tokens.fonts.headings) {
      fontFamily.heading = tokens.fonts.headings;
    }
    if (tokens.fonts.body) {
      fontFamily.body = tokens.fonts.body;
    }

    return {
      theme: {
        extend: {
          colors: {
            primary: tokens.colors.primary,
            secondary: tokens.colors.secondary,
            accent: tokens.colors.accent,
            background: tokens.colors.background,
            text: tokens.colors.text,
          },
          fontFamily,
          spacing: {},
          borderRadius: {},
        },
      },
    };
  }

  mapProperties(properties: Record<string, string>): TailwindMapping[] {
    const results: TailwindMapping[] = [];

    for (const [prop, value] of Object.entries(properties)) {
      const tailwind = this.mapProperty(prop, value);
      
      if (tailwind) {
        results.push({
          original: `${prop}: ${value}`,
          tailwind: [tailwind],
          properties: { [prop]: value },
        });
      }
    }

    return results;
  }

  mapProperty(property: string, value: string): string | null {
    const normalizedValue = value.toLowerCase().trim();
    const normalizedProp = property.toLowerCase().trim();

    for (const strategy of this.strategies) {
      const mapped = strategy.map(normalizedProp, normalizedValue);
      if (mapped) {
        if (this.logger.debug) {
          this.logger.debug('Mapped CSS to Tailwind', {
            strategy: strategy.name,
            property: normalizedProp,
            value: normalizedValue,
            result: mapped,
          });
        }
        return mapped;
      }
    }

    return null;
  }

  generateConfigString(tokens: DesignTokens): string {
    const config = this.generateConfig(tokens);
    
    const fontFamilyEntries = Object.entries(config.theme.extend.fontFamily)
      .map(([key, val]) => `${key}: "${val}"`)
      .join(',\n        ');
    
    return `/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: "${config.theme.extend.colors.primary || '#3b82f6'}",
        secondary: "${config.theme.extend.colors.secondary || '#64748b'}",
        accent: "${config.theme.extend.colors.accent || '#f59e0b'}",
        background: "${config.theme.extend.colors.background || '#ffffff'}",
        text: "${config.theme.extend.colors.text || '#1f2937'}",
      },
      fontFamily: {
        ${fontFamilyEntries}
      },
    },
  },
  plugins: [],
};
`;
  }
}
