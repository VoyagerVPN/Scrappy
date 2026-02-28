/**
 * IProjectRepository
 *
 * Port (интерфейс) для репозитория проектов.
 * Определяет контракт для хранения и поиска проектов.
 *
 * SOLID:
 * - ISP: Минимальный набор методов
 * - DIP: Абстракция для инфраструктурного слоя
 */

import type { Project } from '../entities/Project';
import type { Page } from '../entities/Page';
import type { Asset } from '../entities/Asset';

/**
 * Опции для поиска проектов
 */
export interface ProjectQueryOptions {
  /** Фильтр по имени */
  readonly name?: string;
  /** Фильтр по baseUrl */
  readonly baseUrl?: string;
  /** Сортировка по полю */
  readonly sortBy?: 'createdAt' | 'updatedAt' | 'name';
  /** Порядок сортировки */
  readonly sortOrder?: 'asc' | 'desc';
  /** Лимит результатов */
  readonly limit?: number;
  /** Смещение для пагинации */
  readonly offset?: number;
}

/**
 * IProjectRepository
 *
 * Интерфейс репозитория для работы с проектами.
 * Реализации: FileProjectRepository, InMemoryProjectRepository (tests).
 */
export interface IProjectRepository {
  /**
   * Сохраняет проект
   *
   * @param project - Проект для сохранения
   */
  save(project: Project): Promise<void>;

  /**
   * Находит проект по ID
   *
   * @param id - ID проекта
   * @returns Проект или undefined
   */
  findById(id: string): Promise<Project | undefined>;

  /**
   * Находит проект по имени
   *
   * @param name - Имя проекта
   * @returns Проект или undefined
   */
  findByName(name: string): Promise<Project | undefined>;

  /**
   * Возвращает все проекты
   *
   * @param options - Опции запроса
   * @returns Массив проектов
   */
  findAll(options?: ProjectQueryOptions): Promise<readonly Project[]>;

  /**
   * Возвращает количество проектов
   */
  count(): Promise<number>;

  /**
   * Удаляет проект по ID
   *
   * @param id - ID проекта
   * @returns true если удалён, false если не найден
   */
  delete(id: string): Promise<boolean>;

  /**
   * Добавляет страницу в проект
   *
   * @param projectId - ID проекта
   * @param page - Страница для добавления
   */
  addPage(projectId: string, page: Page): Promise<void>;

  /**
   * Добавляет ассет в проект
   *
   * @param projectId - ID проекта
   * @param asset - Ассет для добавления
   */
  addAsset(projectId: string, asset: Asset): Promise<void>;

  /**
   * Проверяет наличие проекта по ID
   *
   * @param id - ID проекта
   */
  exists(id: string): Promise<boolean>;

  /**
   * Проверяет наличие проекта по имени
   *
   * @param name - Имя проекта
   */
  existsByName(name: string): Promise<boolean>;
}
