/**
 * CssRewriterFactory — фабрика CSS реврайтеров
 *
 * Паттерн: Factory Method (GoF)
 * Принцип: Open/Closed (SOLID)
 *
 * Создаёт CSS реврайтер с автоматическим fallback:
 * 1. Пробует Lightning CSS (100x быстрее)
 * 2. Fallback на PostCSS при ошибках native addon
 */

import type {
  ICssRewriter,
  ICssRewriterFactory,
  CssRewriterType,
  CssRewriteResult,
  CssRewriteOptions,
  CssRewriterDependencies,
} from './ICssRewriter';
import { LightningCssRewriter } from './LightningCssRewriter';
import { PostCssRewriter } from './PostCssRewriter';
// ILogger import removed - not used directly

/**
 * CssRewriterFactory — создаёт CSS реврайтеры с auto-fallback
 *
 * SOLID: Open/Closed — можно добавлять новые типы без изменения
 */
export class CssRewriterFactory implements ICssRewriterFactory {
  private lightningRewriter: LightningCssRewriter | null = null;
  private postcssRewriter: PostCssRewriter | null = null;
  private lightningAvailable: boolean | null = null;

  constructor(
    private readonly dependencies: CssRewriterDependencies,
  ) {}

  /**
   * Создаёт реврайтер по типу
   *
   * @param type - тип реврайтера ('lightning' | 'postcss' | 'auto')
   * @returns экземпляр реврайтера
   */
  async create(type: CssRewriterType = 'auto'): Promise<ICssRewriter> {
    if (type === 'postcss') {
      return this.getPostcssRewriter();
    }

    if (type === 'lightning') {
      return this.getLightningRewriter();
    }

    // Auto: проверяем доступность Lightning CSS
    if (this.lightningAvailable === null) {
      await this.checkLightningAvailability();
    }

    if (this.lightningAvailable) {
      this.dependencies.logger.info('Using Lightning CSS rewriter (100x faster)');
      return this.getLightningRewriter();
    }

    this.dependencies.logger.info('Using PostCSS rewriter (Lightning CSS not available)');
    return this.getPostcssRewriter();
  }

  /**
   * Проверяет доступность Lightning CSS
   */
  async checkLightningAvailability(): Promise<boolean> {
    try {
      const rewriter = this.getLightningRewriter();
      this.lightningAvailable = await rewriter.isAvailable();

      if (this.lightningAvailable) {
        this.dependencies.logger.info('Lightning CSS is available');
      } else {
        this.dependencies.logger.warn('Lightning CSS is not available');
      }

      return this.lightningAvailable;
    } catch (error) {
      this.lightningAvailable = false;

      const errorMessage = error instanceof Error ? error.message : String(error);
      this.dependencies.logger.warn('Lightning CSS check failed', { error: errorMessage });

      return false;
    }
  }

  /**
   * Переписывает CSS с автоматическим fallback
   *
   * Удобный метод для использования без явного создания реврайтера
   */
  async rewriteWithFallback(
    cssContent: string,
    options: CssRewriteOptions,
  ): Promise<CssRewriteResult> {
    // Пробуем Lightning CSS
    if (this.lightningAvailable !== false) {
      try {
        const rewriter = await this.create('lightning');
        return await rewriter.rewrite(cssContent, options);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);

        this.dependencies.logger.warn('Lightning CSS failed, falling back to PostCSS', {
          error: errorMessage,
          cssPath: options.cssPath,
        });

        // Fallback на PostCSS
        this.lightningAvailable = false;
      }
    }

    // Используем PostCSS
    const rewriter = await this.create('postcss');
    return rewriter.rewrite(cssContent, options);
  }

  /**
   * Возвращает Lightning CSS реврайтер (singleton)
   */
  private getLightningRewriter(): LightningCssRewriter {
    if (!this.lightningRewriter) {
      this.lightningRewriter = new LightningCssRewriter(
        this.dependencies.registry,
        this.dependencies.logger,
      );
    }
    return this.lightningRewriter;
  }

  /**
   * Возвращает PostCSS реврайтер (singleton)
   */
  private getPostcssRewriter(): PostCssRewriter {
    if (!this.postcssRewriter) {
      this.postcssRewriter = new PostCssRewriter(
        this.dependencies.registry,
        this.dependencies.logger,
      );
    }
    return this.postcssRewriter;
  }
}

/**
 * Создаёт CssRewriterFactory с зависимостями
 *
 * Удобная функция для DI
 */
export function createCssRewriterFactory(
  dependencies: CssRewriterDependencies,
): CssRewriterFactory {
  return new CssRewriterFactory(dependencies);
}
