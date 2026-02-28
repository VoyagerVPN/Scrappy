/**
 * Captured Asset Saver
 *
 * Сохраняет захваченные SPA ресурсы.
 *
 * SOLID: Single Responsibility Principle
 * Отвечает только за сохранение захваченных ресурсов.
 */

import type { ILogger } from '@core/interfaces/ILogger';
import type { IOutputWriter } from '@core/interfaces/IOutputWriter';
import type { AssetUrlRegistry } from './AssetUrlRegistry';
import crypto from 'crypto';

/**
 * Тип захваченного SPA ресурса
 */
export type CapturedAssetType = 'tilda-css' | 'tilda-js' | 'tilda-asset' | 'wix-json';

/**
 * Опции для сохранения захваченного актива
 */
export interface ISaveCapturedAssetOptions {
  /** Оригинальный URL */
  url: string;
  /** Тело ответа */
  body: Buffer;
  /** Тип ресурса */
  type: CapturedAssetType;
  /** Content-Type ответа */
  contentType?: string;
}

/**
 * Captured Asset Saver
 *
 * Сохраняет захваченные SPA ресурсы без повторной загрузки.
 * Используется для сохранения ресурсов, перехваченных через CDP или ResourceInterceptor.
 */
export class CapturedAssetSaver {
  constructor(
    private readonly outputWriter: IOutputWriter,
    private readonly assetUrlRegistry: AssetUrlRegistry,
    private readonly logger: ILogger,
  ) {}

  /**
   * Сохраняет захваченный SPA ресурс
   *
   * @returns локальный путь сохранённого файла или null при ошибке
   */
  async save(options: ISaveCapturedAssetOptions): Promise<string | null> {
    const { url, body, type } = options;

    try {
      // Нормализация URL (удаляем cache-busters для Tilda)
      const canonicalUrl = type === 'tilda-css' ? url.replace(/\?.*$/, '') : url;

      // Content hash для дедупликации
      const contentHash = crypto
        .createHash('md5')
        .update(body)
        .digest('hex')
        .substring(0, 8);

      // Извлекаем имя файла
      const urlPath = new URL(canonicalUrl).pathname;
      const baseName = this.extractBaseName(urlPath);
      const fileName = `${contentHash}_${baseName}`;

      // Локальный путь
      const localPath = `_external/${type}/${fileName}`;

      // Проверяем размер
      if (body.length === 0) {
        this.logger.warn('Captured asset is empty', { url });
        return null;
      }

      // Сохраняем через OutputWriter
      await this.outputWriter.writeAsset(localPath, body);

      // Регистрируем в AssetUrlRegistry для CssRewriter
      this.assetUrlRegistry.register({
        absoluteUrl: url,
        originalValue: url,
        localPath,
        size: body.length,
        downloaded: true,
      });

      this.logger.info('Captured SPA asset saved', {
        type,
        url: url.substring(0, 100),
        localPath,
        size: body.length,
      });

      return localPath;
    } catch (error) {
      this.logger.warn('Failed to save captured asset', {
        url,
        type,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  /**
   * Извлекает базовое имя файла из пути
   */
  private extractBaseName(urlPath: string): string {
    const segments = urlPath.split('/');
    const lastSegment = segments[segments.length - 1];

    // Если имя файла пустое или слишком длинное, используем index
    if (!lastSegment || lastSegment.length > 50) {
      return 'index.css';
    }

    return lastSegment;
  }
}

/**
 * Функция для обратной совместимости
 *
 * @deprecated Используйте CapturedAssetSaver.save()
 */
export async function saveCapturedAsset(
  options: ISaveCapturedAssetOptions,
  outputWriter: IOutputWriter,
  assetUrlRegistry: AssetUrlRegistry,
  logger: ILogger,
): Promise<string | null> {
  const saver = new CapturedAssetSaver(outputWriter, assetUrlRegistry, logger);
  return saver.save(options);
}
