/**
 * Page Preparation Helper
 * 
 * SOLID: Single Responsibility Principle — только подготовка страницы.
 * Централизует логику подготовки страницы для краулера.
 * 
 * Используется SpaCrawlerStrategy для:
 * - Cookie consent handling
 * - Tracker blocking
 * - Pagination detection and infinite scroll
 */

import type { Page } from 'playwright';
import type { ILogger } from '@core/interfaces/ILogger';
import { PaginationType } from '@core/types/crawler.types';
import { handleCookieConsent } from '../handlers/CookieHandler';
import { applyTrackerBlocker } from '../interceptors/TrackerBlocker';
import { detectPaginationType, handleInfiniteScroll } from '../handlers/PaginationHandler';

/**
 * Конфигурация подготовки страницы
 */
export interface PagePreparationConfig {
  /** Обрабатывать cookie consent диалоги */
  handleCookies?: boolean;
  /** Блокировать трекеры */
  blockTrackers?: boolean;
  /** Обрабатывать пагинацию (только для первой страницы) */
  handlePagination?: boolean;
  /** Максимальное количество шагов scroll для infinite scroll */
  maxScrollSteps?: number;
}

/**
 * Результат подготовки страницы
 */
export interface PagePreparationResult {
  /** Cookie consent был обработан */
  cookiesHandled: boolean;
  /** Трекеры были заблокированы */
  trackersBlocked: boolean;
  /** Тип обнаруженной пагинации */
  paginationType: PaginationType;
  /** Количество выполненных scroll шагов */
  scrollSteps: number;
}

/**
 * Default configuration
 */
const DEFAULT_CONFIG: Required<PagePreparationConfig> = {
  handleCookies: true,
  blockTrackers: true,
  handlePagination: false,
  maxScrollSteps: 10,
};

/**
 * Page Preparation Helper — централизованная подготовка страницы
 * 
 * SOLID:
 * - SRP: Только подготовка страницы
 * - OCP: Расширение через config
 * - DIP: Зависит от ILogger абстракции
 */
export class PagePreparationHelper {
  constructor(private readonly logger: ILogger) {}

  /**
   * Подготавливает страницу к скраппингу
   * 
   * Порядок действий:
   * 1. Cookie consent (если включено)
   * 2. Tracker blocking (если включено)
   * 3. Pagination detection и infinite scroll (если включено)
   * 
   * @param page Playwright Page объект
   * @param config Конфигурация подготовки
   * @returns Результат подготовки
   */
  async prepare(page: Page, config?: PagePreparationConfig): Promise<PagePreparationResult> {
    const cfg = { ...DEFAULT_CONFIG, ...config };
    const result: PagePreparationResult = {
      cookiesHandled: false,
      trackersBlocked: false,
      paginationType: PaginationType.NONE,
      scrollSteps: 0,
    };

    // 1. Cookie consent handling
    if (cfg.handleCookies) {
      try {
        await handleCookieConsent(page);
        result.cookiesHandled = true;
      } catch (error) {
        this.logger.warn('Cookie consent handling failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // 2. Tracker blocking
    if (cfg.blockTrackers) {
      try {
        await applyTrackerBlocker(page);
        result.trackersBlocked = true;
      } catch (error) {
        this.logger.warn('Tracker blocking failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // 3. Pagination detection и handling
    if (cfg.handlePagination) {
      try {
        const paginationType = await detectPaginationType(page);
        result.paginationType = paginationType;
        
        if (paginationType === PaginationType.INFINITE_SCROLL) {
          await handleInfiniteScroll(page, cfg.maxScrollSteps);
          result.scrollSteps = cfg.maxScrollSteps;
          
          this.logger.info('Infinite scroll completed', {
            steps: cfg.maxScrollSteps,
          });
        }
      } catch (error) {
        this.logger.warn('Pagination detection failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return result;
  }
}
