/**
 * Обработка пагинации
 * 
 * Определение и обработка трёх типов пагинации.
 * Согласно RAILS.MD раздел 5.8.
 */

import type { Page } from 'playwright';
import { PaginationType } from '@core/types/crawler.types';
import { PAGINATION_SELECTORS } from '@core/constants/selectors';

/**
 * Таймаут для ожидания загрузки контента
 */
const CONTENT_LOAD_TIMEOUT = 1500;

/**
 * Определяет тип пагинации на странице
 */
export async function detectPaginationType(page: Page): Promise<PaginationType> {
  // 1. Проверка Load More кнопки
  for (const selector of PAGINATION_SELECTORS.loadMore) {
    const count = await page.locator(selector).count();
    if (count > 0) {
      return PaginationType.LOAD_MORE;
    }
  }
  
  // 2. Проверка Infinite Scroll
  const beforeHeight = await page.evaluate(() => document.body.scrollHeight);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(CONTENT_LOAD_TIMEOUT);
  const afterHeight = await page.evaluate(() => document.body.scrollHeight);
  
  if (afterHeight > beforeHeight) {
    return PaginationType.INFINITE_SCROLL;
  }
  
  // 3. Проверка классической пагинации
  for (const selector of PAGINATION_SELECTORS.classic) {
    const count = await page.locator(selector).count();
    if (count > 0) {
      return PaginationType.CLASSIC;
    }
  }
  
  return PaginationType.NONE;
}

/**
 * Обрабатывает infinite scroll
 */
export async function handleInfiniteScroll(page: Page, maxScrolls = 10): Promise<number> {
  let previousHeight = 0;
  let scrollCount = 0;
  
  while (scrollCount < maxScrolls) {
    // Скроллим вниз
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(CONTENT_LOAD_TIMEOUT);
    
    // Проверяем, изменилась ли высота
    const newHeight = await page.evaluate(() => document.body.scrollHeight);
    
    // Контент перестал загружаться
    if (newHeight === previousHeight) {
      break;
    }
    
    previousHeight = newHeight;
    scrollCount++;
  }
  
  return scrollCount;
}

/**
 * Обрабатывает кнопку Load More
 */
export async function handleLoadMore(page: Page, maxClicks = 10): Promise<number> {
  let clickCount = 0;
  
  while (clickCount < maxClicks) {
    let buttonClicked = false;
    
    // Пробуем каждый селектор
    for (const selector of PAGINATION_SELECTORS.loadMore) {
      try {
        const button = page.locator(selector).first();
        const isVisible = await button.isVisible({ timeout: 1000 });
        
        if (isVisible) {
          await button.scrollIntoViewIfNeeded();
          await button.click();
          await page.waitForTimeout(CONTENT_LOAD_TIMEOUT);
          clickCount++;
          buttonClicked = true;
          break;
        }
      } catch {
        // Селектор не найден — продолжаем
      }
    }
    
    // Если ни одна кнопка не была нажата — выходим
    if (!buttonClicked) {
      break;
    }
  }
  
  return clickCount;
}

/**
 * Обрабатывает классическую пагинацию
 * Возвращает список URL страниц
 */
export async function handleClassicPagination(page: Page): Promise<string[]> {
  const urls: string[] = [];
  
  for (const selector of PAGINATION_SELECTORS.classic) {
    try {
      const links = await page.locator(`${selector} a`).all();
      
      for (const link of links) {
        const href = await link.getAttribute('href');
        if (href) {
          urls.push(href);
        }
      }
    } catch {
      // Селектор не найден — продолжаем
    }
  }
  
  return urls;
}

/**
 * Автоматически определяет и обрабатывает пагинацию
 */
export async function handlePagination(page: Page, maxActions = 10): Promise<{
  type: PaginationType;
  actionsPerformed: number;
}> {
  const paginationType = await detectPaginationType(page);
  
  let actionsPerformed = 0;
  
  switch (paginationType) {
    case PaginationType.INFINITE_SCROLL:
      actionsPerformed = await handleInfiniteScroll(page, maxActions);
      break;
    case PaginationType.LOAD_MORE:
      actionsPerformed = await handleLoadMore(page, maxActions);
      break;
    case PaginationType.CLASSIC:
      // Для классической пагинации не выполняем действий
      // URL будут извлечены через handleClassicPagination
      actionsPerformed = 0;
      break;
  }
  
  return {
    type: paginationType,
    actionsPerformed,
  };
}
