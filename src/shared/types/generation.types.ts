/**
 * Типы данных для модуля генерации React компонентов
 *
 * SOLID: Interface Segregation Principle (ISP)
 * Каждый интерфейс отвечает за одну задачу
 */

// Переиспользуем существующие типы из analysis (DRY)
import type { DetectedComponent, DesignTokens } from './analysis.types';

// Re-export для удобства
export type { DetectedComponent, DesignTokens };

/**
 * Результат трансформации HTML в JSX
 */
export interface TransformResult {
  /** Сконвертированный JSX */
  jsx: string;
  /** Множество импортов (React, useState, etc.) */
  imports: Set<string>;
  /** Маппинг ID обработчиков → код обработчика */
  eventHandlers: Map<string, string>;
  /** Для sanitized rich content */
  dangerouslySetInnerHTML?: string;
}

/**
 * Определение импорта
 */
export interface ImportStatement {
  /** Источник модуля */
  source: string;
  /** Импортируемые спецификаторы */
  specifiers: string[];
  /** Является ли default импортом */
  isDefault: boolean;
}

/**
 * Определение пропа компонента
 */
export interface PropDefinition {
  /** Имя пропа */
  name: string;
  /** TypeScript тип */
  type: string;
  /** Обязательный проп */
  required: boolean;
  /** Значение по умолчанию */
  defaultValue?: string;
}

/**
 * Определение компонента для генерации
 */
export interface ComponentDefinition {
  /** Имя компонента (PascalCase) */
  name: string;
  /** JSX код компонента */
  jsx: string;
  /** Список импортов */
  imports: ImportStatement[];
  /** Список пропсов */
  props: PropDefinition[];
  /** Список хуков */
  hooks: string[];
  /** Путь к файлу */
  path: string;
}

/**
 * Манифест проекта
 */
export interface ProjectManifest {
  /** Имя проекта */
  name: string;
  /** Версия */
  version: string;
  /** Точка входа */
  entryPoint: string;
  /** Список компонентов */
  components: string[];
  /** Дизайн-токены */
  tokens: DesignTokens;
  /** Дата создания */
  createdAt: number;
}

/**
 * Бандл проекта
 */
export interface ProjectBundle {
  /** Манифест */
  manifest: ProjectManifest;
  /** Файлы (путь → содержимое) */
  files: Map<string, string>;
  /** Ассеты (путь → бинарные данные) */
  assets: Map<string, Buffer>;
}

/**
 * Результат санитизации HTML
 */
export interface SanitizationResult {
  /** Очищенный HTML */
  html: string;
  /** Был ли HTML модифицирован */
  wasSanitized: boolean;
  /** Удалённые атрибуты */
  removedAttributes: string[];
}

/**
 * Извлечённое событие из CSS
 */
export interface ExtractedEvent {
  /** Тип события */
  type: 'hover' | 'focus' | 'active' | 'click';
  /** CSS селектор */
  cssSelector: string;
  /** CSS свойства */
  cssProperties: Record<string, string>;
  /** React обработчик */
  reactHandler: string;
  /** Код хука */
  hookCode: string;
}

/**
 * Опции генерации проекта
 */
export interface GenerationOptions {
  /** Имя проекта */
  projectName: string;
  /** Использовать Tailwind CSS */
  useTailwind: boolean;
  /** Использовать TypeScript */
  useTypeScript: boolean;
  /** Версия React */
  reactVersion: string;
}
