/**
 * DesignTokenExtractor — экстрактор дизайн-токенов
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Отвечает ТОЛЬКО за извлечение дизайн-токенов из проекта.
 *
 * Функции:
 * - Извлечение цветов (primary, secondary, accent, background, text)
 * - Извлечение шрифтов (headings, body)
 * - Определение color scheme
 *
 * Использует BrandingExtractor + CssTokenExtractor вместо regex-based extraction.
 */

import { readdir, readFile } from 'fs/promises';
import { join } from 'path';
import { existsSync } from 'fs';
import type { ILogger } from '@core/interfaces/ILogger';
import type { IDesignTokenExtractor } from '@shared/interfaces/IDesignTokenExtractor';
import type { DesignTokens } from '@generation/types';
import { BrandingExtractor, CssTokenExtractor } from '@analysis/index';

/**
 * Экстрактор дизайн-токенов из проекта
 */
export class DesignTokenExtractor implements IDesignTokenExtractor {
  private readonly brandingExtractor: BrandingExtractor;
  private readonly cssTokenExtractor: CssTokenExtractor;

  constructor(logger: ILogger) {
    this.brandingExtractor = new BrandingExtractor(logger);
    this.cssTokenExtractor = new CssTokenExtractor(logger);
  }

  /**
   * Извлекает дизайн-токены из проекта
   */
  async extract(projectPath: string): Promise<DesignTokens> {
    // Читаем HTML и CSS для анализа
    let htmlContent = '';
    let cssContent = '';
    let baseUrl = '';

    try {
      // Находим главный index.html
      const indexPath = join(projectPath, 'index.html');
      if (existsSync(indexPath)) {
        htmlContent = await readFile(indexPath, 'utf-8');
      }

      // Собираем весь CSS из найденных файлов
      const cssFiles = await this.findCssFiles(projectPath);
      const cssParts: string[] = [];
      for (const cssFile of cssFiles.slice(0, 10)) { // Ограничиваем 10 файлами
        try {
          const content = await readFile(cssFile, 'utf-8');
          cssParts.push(content);
        } catch {
          // Игнорируем ошибки чтения
        }
      }
      cssContent = cssParts.join('\n');

      // Извлекаем baseUrl из manifest
      const manifestPath = join(projectPath, '_system', 'manifest.json');
      if (existsSync(manifestPath)) {
        try {
          const manifestContent = await readFile(manifestPath, 'utf-8');
          const manifest = JSON.parse(manifestContent);
          baseUrl = manifest.baseUrl ?? '';
        } catch {
          // Игнорируем ошибки
        }
      }
    } catch (error) {
      // Продолжаем с пустыми строками
    }

    // Используем BrandingExtractor для извлечения брендинга
    const brandingTokens = this.brandingExtractor.extract(htmlContent, cssContent, baseUrl);

    // Используем CssTokenExtractor для извлечения CSS переменных
    const cssTokens = this.cssTokenExtractor.extract(cssContent);

    // Объединяем результаты с приоритетом CssTokenExtractor для цветов
    const tokens: DesignTokens = {
      colors: {
        // Приоритет: CSS переменные > BrandingExtractor > defaults
        primary: cssTokens.colors['--color-primary']
          || cssTokens.colors['--primary']
          || brandingTokens.colors.primary
          || '#3b82f6',
        secondary: cssTokens.colors['--color-secondary']
          || cssTokens.colors['--secondary']
          || brandingTokens.colors.secondary
          || '#64748b',
        accent: cssTokens.colors['--color-accent']
          || cssTokens.colors['--accent']
          || brandingTokens.colors.accent
          || '#8b5cf6',
        background: cssTokens.colors['--color-background']
          || cssTokens.colors['--background']
          || cssTokens.colors['--bg']
          || brandingTokens.colors.background
          || '#ffffff',
        text: cssTokens.colors['--color-text']
          || cssTokens.colors['--text']
          || cssTokens.colors['--foreground']
          || brandingTokens.colors.text
          || '#1e293b',
      },
      fonts: {
        headings: brandingTokens.fonts.headings
          || cssTokens.fonts['--font-heading']
          || cssTokens.fonts['--font-headings']
          || 'system-ui, sans-serif',
        body: brandingTokens.fonts.body
          || cssTokens.fonts['--font-body']
          || 'system-ui, sans-serif',
      },
      colorScheme: brandingTokens.colorScheme,
    };

    return tokens;
  }

  /**
   * Находит CSS файлы в проекте
   */
  private async findCssFiles(projectPath: string): Promise<string[]> {
    const files: string[] = [];

    const scan = async (currentDir: string): Promise<void> => {
      try {
        const entries = await readdir(currentDir, { withFileTypes: true });

        for (const entry of entries) {
          const fullPath = join(currentDir, entry.name);

          if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules') {
            await scan(fullPath);
          } else if (entry.isFile() && entry.name.endsWith('.css')) {
            files.push(fullPath);
          }
        }
      } catch {
        // Игнорируем ошибки
      }
    };

    await scan(projectPath);
    return files;
  }
}
