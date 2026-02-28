/**
 * CSS Path Resolver
 * 
 * Strategy pattern для разрешения URL путей в CSS файлах.
 * Унифицирует три fallback стратегии в CssRewriter.
 * 
 * SOLID:
 * - SRP: Только резолвинг путей в CSS
 * - OCP: Новые стратегии через PathResolutionStrategy interface
 * - DIP: Зависит от абстракций
 */

import type { AssetUrlRegistry, AssetUrlEntry } from './AssetUrlRegistry';
import type { ILogger } from '@core/interfaces/ILogger';

/**
 * Результат резолвинга пути
 */
export interface PathResolutionResult {
  /** Локальный путь */
  localPath: string;
  /** Стратегия, которая разрешила путь */
  strategy: string;
}

/**
 * Интерфейс стратегии резолвинга пути
 */
export interface PathResolutionStrategy {
  /** Имя стратегии */
  readonly name: string;
  /**
   * Пытается разрешить путь
   * @returns localPath или null если стратегия не применима
   */
  resolve(originalUrl: string, baseUrl: string, cssPath: string): string | null;
}

/**
 * Direct Match Strategy — поиск по абсолютному URL
 */
export class DirectMatchStrategy implements PathResolutionStrategy {
  readonly name = 'direct';

  constructor(private readonly registry: AssetUrlRegistry) {}

  resolve(originalUrl: string, _baseUrl: string, _cssPath: string): string | null {
    return this.registry.getLocalPath(originalUrl) ?? null;
  }
}

/**
 * Relative Path Strategy — поиск для ../ путей
 */
export class RelativePathStrategy implements PathResolutionStrategy {
  readonly name = 'relative';

  constructor(
    private readonly registry: AssetUrlRegistry,
    private readonly logger: ILogger,
  ) {}

  resolve(originalUrl: string, baseUrl: string, _cssPath: string): string | null {
    if (!originalUrl.startsWith('../')) {
      return null;
    }

    // Извлекаем путь без ../
    const cleanPath = originalUrl.replace(/^(?:\.\.\/)+/, '');
    
    // Пробуем несколько вариантов
    const possiblePaths = [
      `assets/${cleanPath}`,
      `_external/${cleanPath}`,
      cleanPath,
    ];
    
    for (const possibleLocalPath of possiblePaths) {
      try {
        const possibleAbsoluteUrl = new URL(possibleLocalPath, baseUrl).href;
        const localPath = this.registry.getLocalPath(possibleAbsoluteUrl) ??
                    this.registry.getLocalPath(`/${possibleLocalPath}`) ??
                    this.registry.getLocalPath(possibleLocalPath);
        
        if (localPath) {
          if (this.logger.debug) {
            this.logger.debug('CssPathResolver: relative path resolved', {
              originalUrl,
              cleanPath,
              localPath,
              strategy: this.name,
            });
          }
          return localPath;
        }
      } catch {
        // Если baseUrl невалидный, пробуем относительные пути
        const localPath = this.registry.getLocalPath(`/${possibleLocalPath}`) ??
                    this.registry.getLocalPath(possibleLocalPath);
        if (localPath) {
          return localPath;
        }
      }
    }
    
    return null;
  }
}

/**
 * Filename Match Strategy — поиск по имени файла
 */
export class FilenameMatchStrategy implements PathResolutionStrategy {
  readonly name = 'filename';

  constructor(
    private readonly registry: AssetUrlRegistry,
    private readonly logger: ILogger,
  ) {}

  resolve(originalUrl: string, _baseUrl: string, _cssPath: string): string | null {
    if (!originalUrl.startsWith('/')) {
      return null;
    }

    // Извлекаем имя файла
    const filename = originalUrl.split('/').pop() ?? '';
    if (!filename) return null;
    
    // Ищем в registry по части пути
    const allEntries = this.registry.getAll();
    const matchingEntry = allEntries.find((e: AssetUrlEntry) => 
      e.localPath.includes(filename) || 
      e.absoluteUrl.includes(filename),
    );
    
    if (matchingEntry) {
      const localPath = this.registry.getLocalPath(matchingEntry.absoluteUrl);
      if (localPath) {
        if (this.logger.debug) {
          this.logger.debug('CssPathResolver: filename match resolved', {
            originalUrl,
            filename,
            localPath,
            strategy: this.name,
          });
        }
        return localPath;
      }
    }
    
    return null;
  }
}

/**
 * External Path Strategy — для assets/ путей
 */
export class ExternalPathStrategy implements PathResolutionStrategy {
  readonly name = 'external';

  constructor(
    private readonly registry: AssetUrlRegistry,
    private readonly logger: ILogger,
  ) {}

  resolve(originalUrl: string, _baseUrl: string, _cssPath: string): string | null {
    if (!originalUrl.startsWith('assets/')) {
      return null;
    }

    const possibleLocalPath = `_external/${originalUrl}`;
    const localPath = this.registry.getLocalPath(`/${possibleLocalPath}`) ??
                this.registry.getLocalPath(possibleLocalPath);
    
    if (localPath && this.logger.debug) {
      this.logger.debug('CssPathResolver: external path resolved', {
        originalUrl,
        localPath,
        strategy: this.name,
      });
    }
    
    return localPath ?? null;
  }
}

/**
 * CSS Path Resolver — фасад для стратегий резолвинга
 * 
 * Пытается стратегии по очереди до первого успешного результата.
 */
export class CssPathResolver {
  private readonly strategies: PathResolutionStrategy[];

  constructor(
    registry: AssetUrlRegistry,
    logger: ILogger,
  ) {
    this.strategies = [
      new DirectMatchStrategy(registry),
      new RelativePathStrategy(registry, logger),
      new FilenameMatchStrategy(registry, logger),
      new ExternalPathStrategy(registry, logger),
    ];
  }

  /**
   * Резолвит путь используя стратегии по очереди
   * 
   * @param originalUrl Оригинальный URL из CSS
   * @param baseUrl Базовый URL CSS файла
   * @param cssPath Путь к CSS файлу (для контекста)
   * @returns Локальный путь или null если не найден
   */
  resolve(originalUrl: string, baseUrl: string, cssPath: string): string | null {
    for (const strategy of this.strategies) {
      const result = strategy.resolve(originalUrl, baseUrl, cssPath);
      if (result) {
        return result;
      }
    }
    
    return null;
  }
}
