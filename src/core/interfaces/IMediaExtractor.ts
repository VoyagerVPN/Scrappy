/**
 * Media Extractor Interface
 * 
 * SOLID: Interface Segregation Principle (ISP)
 * Минимальный интерфейс для извлечения медиа контента.
 */

import type { Page } from 'playwright';

/**
 * Результат извлечения медиа
 */
export interface MediaExtractionResult {
  /** URL аудио файлов */
  audioUrls: string[];
  /** URL видео файлов */
  videoUrls: string[];
  /** URL poster изображений */
  posterUrls: string[];
  /** Количество аудио элементов */
  audioCount: number;
  /** Количество видео элементов */
  videoCount: number;
}

/**
 * Interface для извлечения медиа контента
 * 
 * Поддерживает:
 * - audio[src], audio > source[src]
 * - video[src], video > source[src]
 * - video[poster]
 * - blob: URLs (которые требуют special handling)
 */
export interface IMediaExtractor {
  /**
   * Извлекает все медиа URL из страницы
   */
  extractFromPage(page: Page, baseUrl: string): Promise<MediaExtractionResult>;

  /**
   * Триггерит загрузку медиа элементов
   * 
   * Вызывает load() на audio/video элементах для триггера
   * network requests, которые будут захвачены CDP.
   */
  triggerMediaLoad(page: Page): Promise<void>;
}
