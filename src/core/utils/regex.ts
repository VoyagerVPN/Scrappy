/**
 * Regex Utilities
 * 
 * Общие утилиты для работы с регулярными выражениями.
 * DRY: Единый источник для escapeRegex и других regex-утилит.
 */

/**
 * Экранирует спецсимволы для использования в regex
 * 
 * Экранирует: . * + ? ^ $ { } ( ) | [ ] \
 * 
 * @param str - исходная строка
 * @returns строка с экранированными спецсимволами
 * 
 * @example
 * escapeRegex('file.txt') // 'file\\.txt'
 * escapeRegex('path/*.js') // 'path/\\*\\.js'
 */
export function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Создаёт regex pattern для точного совпадения строки
 * 
 * @param str - исходная строка
 * @param flags - флаги regex (default: 'g')
 * @returns RegExp объект
 */
export function createExactPattern(str: string, flags = 'g'): RegExp {
  return new RegExp(escapeRegex(str), flags);
}

/**
 * Создаёт regex pattern для совпадения в кавычках
 * 
 * @param str - исходная строка
 * @param flags - флаги regex (default: 'g')
 * @returns RegExp для поиска строки в одинарных или двойных кавычках
 * 
 * @example
 * createQuotedPattern('/assets/image.png')
 * // Matches: "/assets/image.png" или '/assets/image.png'
 */
export function createQuotedPattern(str: string, flags = 'g'): RegExp {
  const escaped = escapeRegex(str);
  return new RegExp(`["']${escaped}["']`, flags);
}
