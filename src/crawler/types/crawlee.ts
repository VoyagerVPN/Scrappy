/**
 * Crawlee Request Adapter
 * 
 * Типы и адаптеры для безопасной работы с Crawlee Request объектами.
 * Устраняет type assertions в стратегиях краулера.
 * 
 * Проблема: Crawlee Request имеет динамическую структуру userData,
 * что приводит к type assertions: (request.userData as { depth?: number }).depth
 * 
 * Решение: Типизированные адаптеры и helper functions.
 */

import type { Request as CrawleeRequest, Dictionary } from 'crawlee';

/**
 * Типизированные userData для Crawlee Request
 */
export interface CrawleeUserData {
  /** Глубина текущей страницы (0 =首页) */
  depth?: number;
  /** Флаг внешней страницы (другой домен) */
  isExternal?: boolean;
  /** Флаг первой страницы сайта */
  isRoot?: boolean;
  /** Произвольные данные */
  [key: string]: unknown;
}

/**
 * Адаптированный Request с типизированными userData
 */
export interface CrawleeRequestAdapter {
  /** URL запроса */
  url: string;
  /** Типизированные userData */
  userData: CrawleeUserData;
  /** Уникальный ID запроса */
  id?: string | undefined;
  /** Метод HTTP */
  method?: string | undefined;
  /** Заголовки */
  headers?: Record<string, string> | undefined;
}

/**
 * Адаптирует Crawlee Request к типизированному интерфейсу
 * 
 * @param request Crawlee Request объект
 * @returns Типизированный adapter
 */
export function adaptCrawleeRequest(request: CrawleeRequest<Dictionary>): CrawleeRequestAdapter {
  // Crawlee Request может иметь url как string или method
  const url = typeof (request as unknown as { url: string | (() => string) }).url === 'function'
    ? (request as unknown as { url: () => string }).url()
    : (request as unknown as { url: string }).url;

  const userData = (request as unknown as { userData?: CrawleeUserData }).userData ?? {};

  return {
    url,
    userData: {
      depth: userData.depth ?? 0,
      isExternal: userData.isExternal ?? false,
      isRoot: userData.isRoot ?? false,
      ...userData,
    },
    id: (request as unknown as { id?: string | undefined }).id,
    method: (request as unknown as { method?: string | undefined }).method,
    headers: (request as unknown as { headers?: Record<string, string> | undefined }).headers,
  };
}

/**
 * Получает глубину запроса
 * 
 * @param request Crawlee Request объект
 * @returns Глубина страницы (0 по умолчанию)
 */
export function getRequestDepth(request: CrawleeRequest<Dictionary> | unknown): number {
  const userData = (request as unknown as { userData?: CrawleeUserData }).userData;
  return userData?.depth ?? 0;
}

/**
 * Проверяет, является ли запрос внешним
 * 
 * @param request Crawlee Request объект
 * @returns true если страница на внешнем домене
 */
export function isRequestExternal(request: CrawleeRequest<Dictionary> | unknown): boolean {
  const userData = (request as unknown as { userData?: CrawleeUserData }).userData;
  return userData?.isExternal ?? false;
}

/**
 * Проверяет, является ли запрос корневой страницей
 * 
 * @param request Crawlee Request объект
 * @returns true если это первая страница сайта
 */
export function isRequestRoot(request: CrawleeRequest<Dictionary> | unknown): boolean {
  const userData = (request as unknown as { userData?: CrawleeUserData }).userData;
  return userData?.isRoot ?? userData?.depth === 0;
}

/**
 * Создаёт userData для следующего уровня глубины
 * 
 * @param currentDepth Текущая глубина
 * @returns userData для enqueueLinks
 */
export function createNextDepthUserData(currentDepth: number): CrawleeUserData {
  return {
    depth: currentDepth + 1,
    isExternal: false,
  };
}

/**
 * Создаёт userData для внешней ссылки
 * 
 * @param depth Глубина внешней страницы
 * @returns userData для внешней ссылки
 */
export function createExternalUserData(depth: number): CrawleeUserData {
  return {
    depth,
    isExternal: true,
  };
}
