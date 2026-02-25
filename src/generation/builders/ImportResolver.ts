/**
 * Резолвер импортов между компонентами
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Отвечает только за резолвинг зависимостей между компонентами
 *
 * Функции:
 * - Построение dependency graph
 * - Топологическая сортировка для правильного порядка импортов
 * - Генерация относительных путей импортов
 */

import type { ComponentDefinition } from '../types';
import type { ILogger } from '@core/interfaces';

/**
 * Резолвер импортов
 */
export class ImportResolver {
  private readonly logger: ILogger;

  constructor(logger: ILogger) {
    this.logger = logger;
  }

  /**
   * Резолвит порядок компонентов для корректного импорта
   * Возвращает компоненты в топологическом порядке (зависимости сначала)
   *
   * @param components - Список компонентов
   * @returns Отсортированный список
   */
  resolveOrder(components: ComponentDefinition[]): ComponentDefinition[] {
    // Строим граф зависимостей
    const graph = this.buildDependencyGraph(components);

    // Топологическая сортировка
    return this.topologicalSort(components, graph);
  }

  /**
   * Генерирует import statements для компонента
   *
   * @param component - Компонент
   * @param allComponents - Все компоненты проекта
   * @returns Массив import строк
   */
  generateImports(
    component: ComponentDefinition,
    allComponents: ComponentDefinition[],
  ): string[] {
    const imports: string[] = [];

    // React import
    imports.push("import React from 'react';");

    // Импорты из других компонентов (children)
    for (const importStmt of component.imports) {
      const childComponent = allComponents.find(c => c.name === importStmt.source);
      if (childComponent) {
        const relativePath = this.getRelativePath(component.path, childComponent.path);
        imports.push(`import { ${importStmt.source} } from '${relativePath}';`);
      }
    }

    // Хуки импорты
    if (component.hooks.length > 0) {
      const hooksSet = new Set(component.hooks);
      imports.unshift(`import { ${Array.from(hooksSet).join(', ')} } from 'react';`);
    }

    return imports;
  }

  /**
   * Обнаруживает зависимости между компонентами
   *
   * @param components - Все компоненты
   * @returns Массив пар [зависимый, зависимость]
   */
  detectDependencies(components: ComponentDefinition[]): Array<[string, string]> {
    const dependencies: Array<[string, string]> = [];

    for (const comp of components) {
      for (const other of components) {
        if (comp.name !== other.name) {
          // Проверяем, используется ли other в JSX comp
          if (this.isComponentUsed(comp.jsx, other.name)) {
            dependencies.push([comp.name, other.name]);
          }
        }
      }
    }

    return dependencies;
  }

  /**
   * Проверяет циклические зависимости
   *
   * @param components - Все компоненты
   * @returns Массив циклов или null если циклов нет
   */
  detectCycles(components: ComponentDefinition[]): string[][] | null {
    const graph = this.buildDependencyGraph(components);
    const visited = new Set<string>();
    const recursionStack = new Set<string>();
    const cycles: string[][] = [];

    const dfs = (name: string, path: string[]): boolean => {
      visited.add(name);
      recursionStack.add(name);
      path.push(name);

      const deps = graph.get(name);
      if (deps) {
        for (const dep of deps) {
          if (!visited.has(dep)) {
            if (dfs(dep, [...path])) {
              return true;
            }
          } else if (recursionStack.has(dep)) {
            // Найден цикл
            const cycleStart = path.indexOf(dep);
            cycles.push([...path.slice(cycleStart), dep]);
          }
        }
      }

      recursionStack.delete(name);
      return false;
    };

    for (const comp of components) {
      if (!visited.has(comp.name)) {
        dfs(comp.name, []);
      }
    }

    return cycles.length > 0 ? cycles : null;
  }

  /**
   * Строит граф зависимостей
   */
  private buildDependencyGraph(components: ComponentDefinition[]): Map<string, Set<string>> {
    const graph = new Map<string, Set<string>>();

    for (const comp of components) {
      const deps = new Set<string>();

      // Проверяем JSX на использование других компонентов
      for (const other of components) {
        if (comp.name !== other.name && this.isComponentUsed(comp.jsx, other.name)) {
          deps.add(other.name);
        }
      }

      graph.set(comp.name, deps);
    }

    return graph;
  }

  /**
   * Проверяет, используется ли компонент в JSX
   */
  private isComponentUsed(jsx: string, componentName: string): boolean {
    // Ищем <ComponentName или <ComponentName>
    const openTagRegex = new RegExp(`<${componentName}[\\s/>]`, 'g');
    return openTagRegex.test(jsx);
  }

  /**
   * Топологическая сортировка
   */
  private topologicalSort(
    components: ComponentDefinition[],
    graph: Map<string, Set<string>>,
  ): ComponentDefinition[] {
    const visited = new Set<string>();
    const result: ComponentDefinition[] = [];
    const tempMark = new Set<string>();

    const visit = (name: string): void => {
      if (visited.has(name)) return;
      if (tempMark.has(name)) {
        // Циклическая зависимость - пропускаем (обработано в detectCycles)
        this.logger.warn(`Circular dependency detected for component: ${name}`);
        return;
      }

      tempMark.add(name);

      const deps = graph.get(name);
      if (deps) {
        for (const dep of deps) {
          visit(dep);
        }
      }

      tempMark.delete(name);
      visited.add(name);

      const component = components.find(c => c.name === name);
      if (component) {
        result.push(component);
      }
    };

    // Посещаем все компоненты
    for (const comp of components) {
      if (!visited.has(comp.name)) {
        visit(comp.name);
      }
    }

    return result;
  }

  /**
   * Вычисляет относительный путь между файлами
   */
  private getRelativePath(from: string, to: string): string {
    // Нормализуем пути
    const normalizePath = (p: string): string[] => {
      return p.replace(/\\/g, '/').split('/').filter(Boolean);
    };

    const fromParts = normalizePath(from);
    const toParts = normalizePath(to);

    // Удаляем имя файла из from
    fromParts.pop();

    // Находим общий префикс
    let commonLength = 0;
    while (
      commonLength < fromParts.length &&
      commonLength < toParts.length &&
      fromParts[commonLength] === toParts[commonLength]
    ) {
      commonLength++;
    }

    // Строим относительный путь
    const result: string[] = [];

    // Добавляем .. для каждого уровня вверх
    for (let i = commonLength; i < fromParts.length; i++) {
      result.push('..');
    }

    // Добавляем путь вниз
    for (let i = commonLength; i < toParts.length; i++) {
      const part = toParts[i];
      if (part !== undefined) {
        result.push(part);
      }
    }

    const relativePath = result.join('/');

    // Удаляем расширение .tsx
    return relativePath.replace(/\.tsx$/, '');
  }
}
