/**
 * Audio Video Extractor
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Извлекает audio и video URL из страницы.
 * 
 * Поддерживает:
 * - audio[src], audio > source[src]
 * - video[src], video > source[src]
 * - video[poster]
 * - blob: URLs detection
 */

import type { Page } from 'playwright';
import type { IMediaExtractor, MediaExtractionResult } from '@core/interfaces/IMediaExtractor';
import type { IAssetManager } from '@core/interfaces/IAssetManager';
import type { AssetUrlRegistry } from '@assets/AssetUrlRegistry';
import type { ILogger } from '@core/interfaces/ILogger';

/**
 * Протоколы, которые не нужно обрабатывать
 */
const SKIP_PROTOCOLS = ['blob:', 'data:', 'javascript:'];

/**
 * Audio Video Extractor - извлекает медиа контент из страницы
 */
export class AudioVideoExtractor implements IMediaExtractor {
  constructor(
    private readonly assetManager: IAssetManager,
    private readonly registry: AssetUrlRegistry,
    private readonly logger: ILogger,
  ) {}

  /**
   * Извлекает все медиа URL из страницы
   */
  async extractFromPage(page: Page, baseUrl: string): Promise<MediaExtractionResult> {
    const result: MediaExtractionResult = {
      audioUrls: [],
      videoUrls: [],
      posterUrls: [],
      audioCount: 0,
      videoCount: 0,
    };

    // Извлекаем audio элементы
    const audioResult = await this.extractAudio(page, baseUrl);
    result.audioUrls = audioResult.urls;
    result.audioCount = audioResult.count;

    // Извлекаем video элементы
    const videoResult = await this.extractVideo(page, baseUrl);
    result.videoUrls = videoResult.urls;
    result.videoCount = videoResult.count;

    // Извлекаем video poster
    const posterUrls = await this.extractVideoPosters(page, baseUrl);
    result.posterUrls = posterUrls;

    this.logger.info('Media extracted', {
      audio: result.audioCount,
      video: result.videoCount,
      posters: result.posterUrls.length,
      total: result.audioUrls.length + result.videoUrls.length + result.posterUrls.length,
    });

    return result;
  }

  /**
   * Триггерит загрузку медиа элементов
   * 
   * Вызывает load() на audio/video элементах для триггера
   * network requests, которые будут захвачены CDP.
   */
  async triggerMediaLoad(page: Page): Promise<void> {
    try {
      await page.evaluate(() => {
        // Триггерим load() на всех audio элементах
        const audioElements = document.querySelectorAll('audio');
        audioElements.forEach(audio => {
          try {
            // load() триггерит network request без воспроизведения
            audio.load();
          } catch {
            // Игнорируем ошибки
          }
        });

        // Триггерим load() на всех video элементах
        const videoElements = document.querySelectorAll('video');
        videoElements.forEach(video => {
          try {
            video.load();
          } catch {
            // Игнорируем ошибки
          }
        });
      });

      this.logger.info('Media load triggered');
    } catch (error) {
      this.logger.warn('Failed to trigger media load', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Извлекает audio URL из страницы
   */
  private async extractAudio(
    page: Page,
    baseUrl: string,
  ): Promise<{ urls: string[]; count: number }> {
    const urls: string[] = [];
    let count = 0;

    // audio[src]
    const audioSrcs = await page.$$eval(
      'audio[src]',
      els => els.map(el => el.getAttribute('src')).filter(Boolean) as string[],
    );

    for (const src of audioSrcs) {
      count++;
      const registered = await this.registerMediaUrl(src, baseUrl);
      if (registered) urls.push(registered);
    }

    // audio > source[src]
    const sourceSrcs = await page.$$eval(
      'audio source[src]',
      els => els.map(el => el.getAttribute('src')).filter(Boolean) as string[],
    );

    for (const src of sourceSrcs) {
      count++;
      const registered = await this.registerMediaUrl(src, baseUrl);
      if (registered) urls.push(registered);
    }

    return { urls, count };
  }

  /**
   * Извлекает video URL из страницы
   */
  private async extractVideo(
    page: Page,
    baseUrl: string,
  ): Promise<{ urls: string[]; count: number }> {
    const urls: string[] = [];
    let count = 0;

    // video[src]
    const videoSrcs = await page.$$eval(
      'video[src]',
      els => els.map(el => el.getAttribute('src')).filter(Boolean) as string[],
    );

    for (const src of videoSrcs) {
      count++;
      const registered = await this.registerMediaUrl(src, baseUrl);
      if (registered) urls.push(registered);
    }

    // video > source[src]
    const sourceSrcs = await page.$$eval(
      'video source[src]',
      els => els.map(el => el.getAttribute('src')).filter(Boolean) as string[],
    );

    for (const src of sourceSrcs) {
      count++;
      const registered = await this.registerMediaUrl(src, baseUrl);
      if (registered) urls.push(registered);
    }

    return { urls, count };
  }

  /**
   * Извлекает video poster URL
   */
  private async extractVideoPosters(page: Page, baseUrl: string): Promise<string[]> {
    const urls: string[] = [];

    const posters = await page.$$eval(
      'video[poster]',
      els => els.map(el => el.getAttribute('poster')).filter(Boolean) as string[],
    );

    for (const poster of posters) {
      const registered = await this.registerMediaUrl(poster, baseUrl);
      if (registered) urls.push(registered);
    }

    return urls;
  }

  /**
   * Регистрирует медиа URL в AssetManager
   */
  private async registerMediaUrl(
    originalValue: string,
    baseUrl: string,
  ): Promise<string | null> {
    // Пропускаем пустые значения
    if (!originalValue || originalValue.trim() === '') {
      return null;
    }

    // Пропускаем специальные протоколы
    const lowerValue = originalValue.toLowerCase();
    if (SKIP_PROTOCOLS.some(p => lowerValue.startsWith(p))) {
      this.logger.info('Skipping media URL with special protocol', { url: originalValue });
      return null;
    }

    try {
      // Резолвим абсолютный URL
      let absoluteUrl: string;
      if (originalValue.startsWith('http://') || originalValue.startsWith('https://')) {
        absoluteUrl = originalValue;
      } else if (originalValue.startsWith('//')) {
        absoluteUrl = 'https:' + originalValue;
      } else {
        absoluteUrl = new URL(originalValue, baseUrl).href;
      }

      // Регистрируем в AssetManager
      const localPath = await this.assetManager.register(absoluteUrl);

      // Регистрируем в AssetUrlRegistry
      this.registry.register({
        absoluteUrl,
        originalValue,
        localPath,
      });

      return absoluteUrl;
    } catch (error) {
      this.logger.warn('Failed to register media URL', {
        url: originalValue,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }
}
