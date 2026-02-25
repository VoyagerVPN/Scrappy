/**
 * CDP Resource Handler
 * 
 * Обрабатывает ресурсы захваченные через Chrome DevTools Protocol.
 * SOLID: Single Responsibility Principle — только CDP ресурсы.
 * 
 * Включает:
 * - Trigger lazy-loaded resources через scrolling
 * - Flush CDP captured URLs
 * - Регистрация в AssetManager и AssetUrlRegistry
 */

import type { Page } from 'playwright';
import type { ILogger } from '@core/interfaces/ILogger';
import type { IAssetManager } from '@core/interfaces/IAssetManager';
import type { CdpCaptureConfig, LazyLoadingConfig } from '@core/types/handler.types';
import type { AssetUrlRegistry } from '@assets/AssetUrlRegistry';
import { CdpNetworkCapture } from '../interceptors/CdpNetworkCapture';
import { triggerLazyResources, type LazyResourceConfig } from './LazyResourceTrigger';

/**
 * Результат обработки CDP ресурсов
 */
export interface CdpProcessResult {
  /** Количество захваченных URL */
  capturedUrls: number;
  /** Количество успешно зарегистрированных */
  registeredCount: number;
}

/**
 * Обработчик CDP ресурсов
 * 
 * SOLID:
 * - SRP: Только обработка CDP захваченных ресурсов
 * - DIP: Зависит от IAssetManager, ILogger абстракций
 */
export class CdpResourceHandler {
  constructor(
    private readonly assetManager: IAssetManager,
    private readonly registry: AssetUrlRegistry,
    private readonly logger: ILogger,
    private readonly cdpCaptureConfig: CdpCaptureConfig,
    private readonly lazyLoadingConfig: LazyLoadingConfig,
  ) {}

  /**
   * Триггерит lazy-loaded ресурсы через aggressive scrolling
   */
  async triggerLazyResources(page: Page): Promise<void> {
    const config: LazyResourceConfig = {
      minSteps: this.lazyLoadingConfig.minSteps,
      maxSteps: this.lazyLoadingConfig.maxSteps,
      networkTimeoutMs: this.lazyLoadingConfig.networkTimeoutMs,
      finalNetworkTimeoutMs: this.lazyLoadingConfig.finalNetworkTimeoutMs,
    };
    
    await triggerLazyResources(page, config, this.logger);
    
    // Wait for network to settle after scroll
    try {
      await page.waitForLoadState('networkidle', { 
        timeout: this.cdpCaptureConfig.networkIdleTimeout 
      });
    } catch {
      this.logger.info('Network still active after scroll - continuing anyway');
    }
    
    // Small delay for any pending fetch/XHR
    await page.waitForTimeout(this.cdpCaptureConfig.pendingRequestDelay);
  }

  /**
   * Обрабатывает CDP захваченные ресурсы
   */
  async processCapturedResources(cdpCapture: CdpNetworkCapture): Promise<CdpProcessResult> {
    const cdpUrls = cdpCapture.flushAndClear();
    
    this.logger.info('CDP captured URLs after scroll', { count: cdpUrls.length });
    
    let registeredCount = 0;
    
    for (const url of cdpUrls) {
      try {
        const localPath = await this.assetManager.register(url);
        if (localPath) {
          this.registry.register({
            absoluteUrl: url,
            originalValue: url,
            localPath,
          });
          registeredCount++;
        }
      } catch (error) {
        this.logger.warn('Failed to register CDP captured URL', {
          url,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return {
      capturedUrls: cdpUrls.length,
      registeredCount,
    };
  }
}
