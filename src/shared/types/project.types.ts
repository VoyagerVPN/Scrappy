/**
 * Типы для менеджера заскрапленных проектов
 *
 * Вынесены из ScrapedProjectsManager.ts для переиспользования
 */

/**
 * Информация о заскрапленном проекте
 */
export interface ScrapedProject {
  /** Имя проекта (имя папки) */
  id: string;
  /** Полный путь к папке */
  path: string;
  /** Дата создания */
  createdAt: Date;
  /** Размер в байтах */
  size: number;
  /** Количество HTML страниц */
  pagesCount: number;
  /** Количество assets */
  assetsCount: number;
  /** Есть ли сгенерированные React компоненты */
  hasReactComponents: boolean;
  /** Количество React компонентов */
  componentsCount: number;
  /** Базовый URL оригинального сайта */
  baseUrl: string | null;
  /** Путь к React версии (если есть) */
  reactPath: string | null;
}

/**
 * Результат конвертации в React
 */
export interface ConversionResult {
  success: boolean;
  componentsCount: number;
  outputPath: string;
  error?: string;
}

/**
 * Опции конвертации
 */
export interface ConversionOptions {
  /** Использовать Tailwind CSS */
  useTailwind?: boolean;
  /** Имя проекта (по умолчанию - имя папки) */
  projectName?: string;
  /** Перезаписать существующие компоненты */
  overwrite?: boolean;
  /** Максимальное количество строк в одном компоненте */
  maxComponentLines?: number;
}
