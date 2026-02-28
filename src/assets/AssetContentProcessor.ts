/**
 * Asset Content Processor
 *
 * Обработка контента ассетов (CSS, JS) для извлечения вложенных ресурсов.
 *
 * SOLID: Single Responsibility Principle
 * Отвечает только за анализ и извлечение ресурсов из контента.
 */

import type { ILogger } from '@core/interfaces/ILogger';
import type { AssetDownloadResult } from '@core/types/asset.types';
import { ASSET_DOWNLOAD_LIMITER } from '@core/concurrency';
import type { CssAnalyzer } from './CssAnalyzer';

/**
 * Функция регистрации URL для скачивания
 */
export type RegisterAssetFunction = (url: string) => Promise<string>;

/**
 * Обработчик контента ассетов
 *
 * Извлекает вложенные ресурсы из CSS/JS файлов:
 * - CSS: url() из @font-face, declarations, @import
 * - JS: отключён (используется CDP Network Capture)
 */
export class AssetContentProcessor {
  constructor(
    private readonly cssAnalyzer: CssAnalyzer,
    private readonly logger: ILogger,
    private readonly baseUrl: string,
    private readonly registerAsset: RegisterAssetFunction,
  ) {}

  /**
   * Обрабатывает контент ассета если это CSS/JS
   *
   * @returns true если контент был обработан
   */
  async processContent(
    result: AssetDownloadResult,
    url: string
  ): Promise<boolean> {
    if (!result.buffer) return false;

    const contentType = result.entry.contentType;

    // Анализ CSS контента для извлечения вложенных ресурсов
    if (this.isCssContent(contentType, url)) {
      await this.processCssContent(result.buffer, url);
      return true;
    }

    // Анализ JS контента (только same-origin!)
    if (this.isJsContent(contentType, url) && this.isSameOrigin(url)) {
      await this.processJsContent(url);
      return true;
    }

    return false;
  }

  /**
   * Определяет, является ли контент CSS по content-type или URL
   */
  isCssContent(contentType: string, url: string): boolean {
    const normalizedContentType = contentType.toLowerCase();

    // Проверяем content-type
    if (normalizedContentType.includes('text/css')) {
      return true;
    }

    // Некоторые серверы отдают CSS с неправильным content-type
    // Проверяем расширение файла
    if (url.toLowerCase().endsWith('.css')) {
      return true;
    }

    return false;
  }

  /**
   * Определяет, является ли контент JavaScript по content-type или URL
   */
  isJsContent(contentType: string, url: string): boolean {
    const normalizedContentType = contentType.toLowerCase();

    // Проверяем content-type
    if (
      normalizedContentType.includes('javascript') ||
      normalizedContentType.includes('application/x-javascript')
    ) {
      return true;
    }

    // Проверяем расширение файла
    const lowerUrl = url.toLowerCase();
    if (lowerUrl.endsWith('.js') || lowerUrl.endsWith('.mjs')) {
      return true;
    }

    return false;
  }

  /**
   * Проверяет, является ли URL same-origin относительно baseUrl
   *
   * Same-origin определяется по hostname:
   * - lusion.co → lusion.co (same)
   * - cdn.lusion.co → lusion.co (subdomain, depends on config)
   * - github.com → lusion.co (different, external)
   */
  isSameOrigin(url: string): boolean {
    try {
      const urlObj = new URL(url);
      const baseUrlObj = new URL(this.baseUrl);

      // Точное совпадение hostname
      if (urlObj.hostname === baseUrlObj.hostname) {
        return true;
      }

      // Сабдомен базового домена (cdn.lusion.co → lusion.co)
      if (urlObj.hostname.endsWith(`.${baseUrlObj.hostname}`)) {
        return true;
      }

      return false;
    } catch {
      return false;
    }
  }

  /**
   * Обрабатывает CSS контент - извлекает и регистрирует вложенные ресурсы
   *
   * Это решает главную проблему Wget/HTTrack:
   * - Шрифты из @font-face теперь скачиваются
   * - @import обрабатываются рекурсивно
   * - url() из declarations извлекаются
   */
  private async processCssContent(buffer: Buffer, cssUrl: string): Promise<void> {
    const cssContent = buffer.toString('utf8');
    const analysis = this.cssAnalyzer.analyze(cssContent, cssUrl);

    this.logger.info('CSS analysis complete', {
      url: cssUrl,
      assetUrls: analysis.assetUrls.length,
      importUrls: analysis.importUrls.length,
    });

    // Регистрируем найденные ресурсы (шрифты, изображения)
    // Используем throttling для предотвращения rate limiting
    const assetPromises: Promise<string>[] = [];

    for (const assetUrl of analysis.assetUrls) {
      // Не блокируем скачивание основного CSS
      assetPromises.push(
        ASSET_DOWNLOAD_LIMITER(() =>
          this.registerAsset(assetUrl).catch((error) => {
            this.logger.warn('Failed to register nested asset', {
              assetUrl,
              parentUrl: cssUrl,
              error: error instanceof Error ? error.message : String(error),
            });
            return ''; // Возвращаем пустую строку вместо ошибки
          })
        )
      );
    }

    // Регистрируем @import (рекурсивно!)
    for (const importUrl of analysis.importUrls) {
      assetPromises.push(
        ASSET_DOWNLOAD_LIMITER(() =>
          this.registerAsset(importUrl).catch((error) => {
            this.logger.warn('Failed to register CSS import', {
              importUrl,
              parentUrl: cssUrl,
              error: error instanceof Error ? error.message : String(error),
            });
            return '';
          })
        )
      );
    }

    // Ждём завершения всех регистраций (но не падаем при ошибках)
    await Promise.all(assetPromises);
  }

  /**
   * Обрабатывает JS контент - извлекает ресурсы
   *
   * ВАЖНО: JsAnalyzer отключён для same-origin JS!
   * Причина: генерирует "phantom URLs" на основе эвристик.
   *
   * CDP Network Capture уже захватывает все РЕАЛЬНЫЕ сетевые запросы браузера.
   * JsAnalyzer добавляет URLs на основе паттернов в коде, которые часто неверны.
   *
   * Решение: полагаемся только на CDP Network Capture для WebGL/Three.js ресурсов.
   */
  private async processJsContent(jsUrl: string): Promise<void> {
    // JsAnalyzer ОТКЛЮЧЕН - использум CDP Network Capture вместо эвристик
    // CDP захватывает реальные запросы браузера, включая WebGL модели и текстуры

    this.logger.info('JS content analysis skipped - using CDP Network Capture instead', {
      url: jsUrl.substring(0, 100),
    });
  }
}
