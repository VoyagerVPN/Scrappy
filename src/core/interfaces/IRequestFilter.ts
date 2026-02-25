/**
 * Request Filter Interface
 * 
 * SOLID: Interface Segregation Principle (ISP)
 * Интерфейс для фильтрации сетевых запросов.
 */

/**
 * Interface для фильтрации запросов
 * 
 * Используется в CdpNetworkCapture для пропуска
 * нежелательных запросов (streaming, tracking, etc.)
 */
export interface IRequestFilter {
  /**
   * Проверяет, нужно ли пропустить запрос
   * 
   * @param url - URL запроса
   * @param resourceType - тип ресурса (Media, XHR, Fetch, etc.)
   * @returns true если запрос нужно пропустить
   */
  shouldSkip(url: string, resourceType: string): boolean;

  /**
   * Возвращает причину пропуска запроса
   * 
   * @param url - URL запроса
   * @returns причина пропуска или null если не нужно пропускать
   */
  getSkipReason(url: string): string | null;
}

/**
 * Типы ресурсов для фильтрации
 */
export type FilterableResourceType = 
  | 'Media'
  | 'XHR'
  | 'Fetch'
  | 'WebSocket'
  | 'EventSource'
  | 'Other';
