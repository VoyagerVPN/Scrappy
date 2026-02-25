/**
 * Asset Extractor
 * 
 * Извлекает все типы ассетов со страницы.
 * SOLID: Single Responsibility Principle — только извлечение ассетов.
 * 
 * Поддерживаемые типы:
 * - CSS (link[href])
 * - JS (script[src])
 * - JS Modules (script[type="module"])
 * - Images (img, picture, srcset, background-image)
 * - Favicon
 * - Manifest
 * - Dynamic assets (data-id patterns)
 */

import type { Page } from 'playwright';
import type { ILogger } from '@core/interfaces/ILogger';
import type { IAssetManager } from '@core/interfaces/IAssetManager';
import type { AssetExtractionResult } from '@core/types/handler.types';
import { AssetUrlRegistry } from '@assets/AssetUrlRegistry';
import { ASSET_SELECTORS, PREDICTIVE_URL_PATTERNS } from '@core/constants/selectors';

/**
 * Протоколы, которые не нужно скачивать
 */
const BLOCKED_PROTOCOLS = [
  'javascript:',
  'mailto:',
  'tel:',
  'ftp:',
  'blob:',
  'data:',
  'about:',
  'chrome:',
  'edge:',
  'file:',
];

/**
 * Извлекатель ассетов со страницы
 * 
 * SOLID:
 * - SRP: Только извлечение и регистрация ассетов
 * - DIP: Зависит от IAssetManager и ILogger абстракций
 */
export class AssetExtractor {
  constructor(
    private readonly assetManager: IAssetManager,
    private readonly registry: AssetUrlRegistry,
    private readonly logger: ILogger,
  ) {}

  /**
   * Извлекает все ассеты со страницы
   * 
   * ВАЖНО: Учитывает <base href> если он есть на странице.
   */
  async extractAll(page: Page, baseUrl: string): Promise<AssetExtractionResult> {
    const effectiveBaseUrl = await this.resolveBaseUrl(page, baseUrl);

    const [cssAssets, jsAssets, jsModuleAssets, imageAssets, faviconAssets, manifestAssets, dynamicAssets] = 
      await Promise.all([
        this.extractBySelector(page, ASSET_SELECTORS.css, 'href', effectiveBaseUrl),
        this.extractBySelector(page, ASSET_SELECTORS.js, 'src', effectiveBaseUrl),
        this.extractBySelector(page, ASSET_SELECTORS.jsModule, 'src', effectiveBaseUrl),
        this.extractImages(page, effectiveBaseUrl),
        this.extractBySelector(page, ASSET_SELECTORS.favicon, 'href', effectiveBaseUrl),
        this.extractBySelector(page, ASSET_SELECTORS.manifest, 'href', effectiveBaseUrl),
        this.extractDynamicAssets(page, effectiveBaseUrl),
      ]);

    const stats = {
      css: cssAssets.length,
      js: jsAssets.length,
      jsModule: jsModuleAssets.length,
      images: imageAssets.length,
      favicon: faviconAssets.length,
      manifest: manifestAssets.length,
      dynamic: dynamicAssets.length,
    };

    this.logger.info('Assets extracted by type', stats);

    return {
      urls: [...cssAssets, ...jsAssets, ...jsModuleAssets, ...imageAssets, ...faviconAssets, ...manifestAssets, ...dynamicAssets],
      stats,
    };
  }

  /**
   * Резолвит эффективный baseUrl с учётом <base href>
   */
  private async resolveBaseUrl(page: Page, baseUrl: string): Promise<string> {
    try {
      const baseHref = await page.$eval('base[href]', el => el.getAttribute('href')).catch(() => null);
      if (baseHref) {
        const effectiveBaseUrl = new URL(baseHref, baseUrl).href;
        this.logger.info('Found <base href> for asset extraction', { baseHref, effectiveBaseUrl });
        return effectiveBaseUrl;
      }
    } catch {
      // <base> не найден
    }
    return baseUrl;
  }

  /**
   * Извлекает ассеты по CSS селектору
   */
  private async extractBySelector(
    page: Page,
    selector: string,
    attr: string,
    baseUrl: string,
  ): Promise<string[]> {
    const values = await page.$$eval(
      selector,
      (els, attribute) => els.map(el => el.getAttribute(attribute)).filter(Boolean) as string[],
      attr
    );

    const result: string[] = [];
    for (const value of values) {
      const registered = await this.registerAsset(value, baseUrl);
      if (registered) {
        result.push(registered);
      }
    }
    return result;
  }

  /**
   * Извлекает все изображения (img, picture, srcset, background-image)
   */
  private async extractImages(page: Page, baseUrl: string): Promise<string[]> {
    const result: string[] = [];

    // Извлекаем src из img
    const imgSrcs = await page.$$eval('img', els => 
      els.map(el => el.getAttribute('src')).filter(Boolean) as string[]
    );
    for (const src of imgSrcs) {
      const registered = await this.registerAsset(src, baseUrl);
      if (registered) result.push(registered);
    }

    // Извлекаем srcset
    const imgSrcsets = await page.$$eval('img[srcset]', els =>
      els.flatMap(el => {
        const srcset = el.getAttribute('srcset');
        if (!srcset) return [];
        return srcset.split(',').map(s => s.trim().split(/\s+/)[0]!);
      })
    );
    for (const src of imgSrcsets) {
      const registered = await this.registerAsset(src, baseUrl);
      if (registered) result.push(registered);
    }

    // Извлекаем picture sources
    const sourceSrcs = await page.$$eval('picture source', els =>
      els.flatMap(el => {
        const srcset = el.getAttribute('srcset');
        if (!srcset) return [];
        return srcset.split(',').map(s => s.trim().split(/\s+/)[0]!);
      })
    );
    for (const src of sourceSrcs) {
      const registered = await this.registerAsset(src, baseUrl);
      if (registered) result.push(registered);
    }

    // Извлекаем background-image из inline styles
    const bgImages = await page.$$eval('[style*="background-image"]', els =>
      els.map(el => {
        const style = el.getAttribute('style');
        if (!style) return null;
        const match = style.match(/url\(['"]?([^'")\s]+)['"]?\)/);
        return match ? match[1] : null;
      }).filter(Boolean) as string[]
    );
    for (const bg of bgImages) {
      const registered = await this.registerAsset(bg, baseUrl);
      if (registered) result.push(registered);
    }

    return result;
  }

  /**
   * Извлекает динамические ассеты из DOM (data-id атрибуты)
   * 
   * Многие сайты (lusion.co) используют data-id для идентификации проектов,
   * а затем динамически генерируют URL путей к ассетам.
   */
  private async extractDynamicAssets(page: Page, baseUrl: string): Promise<string[]> {
    const assets: string[] = [];
    
    const projectIds = await page.$$eval('[data-id]', els => 
      els.map(el => el.getAttribute('data-id')).filter(Boolean) as string[]
    );
    
    if (projectIds.length === 0) return assets;
    
    this.logger.info('Discovered project IDs from DOM', { 
      count: projectIds.length, 
      ids: projectIds.slice(0, 5) 
    });
    
    for (const id of projectIds) {
      for (const pattern of PREDICTIVE_URL_PATTERNS.projectThumbnails) {
        const path = pattern.replace('{id}', id);
        const result = await this.registerAsset(path, baseUrl);
        if (result) assets.push(result);
      }
    }
    
    return assets;
  }

  /**
   * Регистрирует ассет и скачивает его
   * 
   * Двухфазный lifecycle (Approach C):
   * 1. Pre-registration: регистрируем в AssetUrlRegistry с downloaded: false
   * 2. Download: скачиваем через AssetManager
   * 3. Post-download: AssetRegistry вызывает markDownloaded с downloaded: true
   * 
   * Это решает проблему перезаписи downloaded: true → undefined
   */
  private async registerAsset(originalValue: string, baseUrl: string): Promise<string | null> {
    if (BLOCKED_PROTOCOLS.some(p => originalValue.toLowerCase().startsWith(p))) {
      return null;
    }

    if (!originalValue || originalValue === '#') {
      return null;
    }

    try {
      let absoluteUrl: string;
      if (originalValue.startsWith('http://') || originalValue.startsWith('https://')) {
        absoluteUrl = originalValue;
      } else if (originalValue.startsWith('//')) {
        absoluteUrl = 'https:' + originalValue;
      } else {
        absoluteUrl = new URL(originalValue, baseUrl).href;
      }

      // === PHASE 1: PRE-REGISTRATION ===
      // Резолвим localPath синхронно БЕЗ скачивания
      const localPath = this.assetManager.resolveLocalPath(absoluteUrl);
      
      // Регистрируем с downloaded: false для immediate rewriting
      // Это позволяет HTML rewriting работать сразу, до завершения скачивания
      this.registry.preRegister({
        absoluteUrl,
        originalValue,
        localPath,
      });

      // === PHASE 2: DOWNLOAD (async) ===
      // Скачиваем — AssetRegistry обновит downloaded: true после успеха через markDownloaded
      const downloadedPath = await this.assetManager.register(absoluteUrl);
      
      // Если путь изменился (Content-Type добавил расширение .js), обновляем
      if (downloadedPath && downloadedPath !== localPath) {
        this.registry.updateLocalPath(absoluteUrl, downloadedPath);
        return downloadedPath;
      }
      
      return downloadedPath;
    } catch (error) {
      this.logger.warn('Failed to register asset', {
        originalValue,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    
    return null;
  }
}
