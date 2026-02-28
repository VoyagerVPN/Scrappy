/**
 * Интерфейсы для маппинга CSS → Tailwind
 *
 * SOLID: Open/Closed Principle (OCP)
 * Новые стратегии маппинга добавляются через ITailwindMappingStrategy
 */

import type { TailwindConfig, TailwindMapping, DesignTokens } from '../types/analysis.types';

/**
 * Интерфейс главного маппера CSS → Tailwind
 */
export interface ITailwindMapper {
  /**
   * Генерирует Tailwind config из дизайн-токенов
   *
   * @param tokens - Дизайн-токены сайта
   * @returns TailwindConfig для использования в проекте
   */
  generateConfig(tokens: DesignTokens): TailwindConfig;

  /**
   * Маппит CSS свойства в Tailwind классы
   *
   * @param properties - CSS свойства { property: value }
   * @returns Массив TailwindMapping результатов
   */
  mapProperties(properties: Record<string, string>): TailwindMapping[];

  /**
   * Маппит одно CSS свойство в Tailwind класс
   *
   * @param property - CSS свойство (e.g., 'display')
   * @param value - Значение (e.g., 'flex')
   * @returns Tailwind класс или null если нет маппинга
   */
  mapProperty(property: string, value: string): string | null;
}

/**
 * Стратегия маппинга для группы CSS свойств
 *
 * OCP: Новые стратегии добавляются без изменения TailwindMapper
 */
export interface ITailwindMappingStrategy {
  /**
   * Имя стратегии для логирования
   */
  readonly name: string;

  /**
   * Маппит CSS свойство в Tailwind класс
   *
   * @param property - CSS свойство
   * @param value - Значение свойства
   * @returns Tailwind класс или null если стратегия не подходит
   */
  map(property: string, value: string): string | null;
}
