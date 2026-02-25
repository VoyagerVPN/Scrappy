/**
 * Билдер React компонентов из HTML
 *
 * SOLID:
 * - Single Responsibility Principle (SRP): Только сборка компонента
 * - Dependency Inversion Principle (DIP): Зависит от IHtmlTransformer
 *
 * DRY: Переиспользует SvgToJsxTransformer
 */

import type { ILogger } from '@core/interfaces';
import type {
  DetectedComponent,
  DesignTokens,
  ComponentDefinition,
  TransformResult,
  ImportStatement,
  PropDefinition,
} from '../types';
import type { IComponentBuilder, IHtmlTransformer } from '../interfaces';
import { SvgToJsxTransformer } from '../transformers/SvgToJsxTransformer';

/**
 * Билдер React компонентов
 */
export class ComponentCodeBuilder implements IComponentBuilder {
  private svgTransformer: SvgToJsxTransformer;

  constructor(
    _htmlTransformer: IHtmlTransformer,
    logger: ILogger,
  ) {
    // _htmlTransformer reserved for future use (complex transformations)
    void _htmlTransformer; // Explicitly mark as intentionally unused
    this.svgTransformer = new SvgToJsxTransformer(logger);
  }

  /**
   * Собирает определение компонента
   */
  build(
    detected: DetectedComponent,
    tokens: DesignTokens,
    transformResult: TransformResult,
  ): ComponentDefinition {
    const name = this.toPascalCase(detected.name);

    // 1. Трансформируем SVG атрибуты если есть
    let jsx = this.svgTransformer.transform(transformResult.jsx);

    // 2. Применяем дизайн-токены как CSS custom properties
    jsx = this.applyTokens(jsx, tokens);

    // 3. Генерируем props interface
    const props = this.inferProps(detected);

    // 4. Собираем компонент
    const component = this.assembleComponent(name, jsx, props, transformResult);

    return {
      name,
      jsx: component,
      imports: this.generateImports(transformResult),
      props,
      hooks: this.extractHooks(transformResult),
      path: `src/components/${name}.tsx`,
    };
  }

  /**
   * Собирает полный код компонента
   */
  private assembleComponent(
    name: string,
    jsx: string,
    props: PropDefinition[],
    transformResult: TransformResult,
  ): string {
    // Props interface
    const propsInterface = props.length > 0
      ? `interface ${name}Props {\n${props.map(p =>
          `  ${p.name}${p.required ? '' : '?'}: ${p.type};`
        ).join('\n')}\n}`
      : '';

    // Props parameter
    const propsParam = props.length > 0
      ? `{ ${props.map(p => p.name).join(', ')} }: ${name}Props`
      : '';

    // Event handlers section
    const handlersSection = transformResult.eventHandlers.size > 0
      ? `\n  // Event handlers would be generated here`
      : '';

    // Assemble
    const parts: string[] = [];

    if (propsInterface) {
      parts.push(propsInterface);
      parts.push('');
    }

    parts.push(`export const ${name}: React.FC${props.length > 0 ? `<${name}Props>` : ''} = (${propsParam}) => {${handlersSection}`);
    parts.push('  return (');
    parts.push(this.indent(jsx, 4));
    parts.push('  );');
    parts.push('};');

    return parts.join('\n');
  }

  /**
   * Применяет дизайн-токены к JSX
   */
  private applyTokens(jsx: string, tokens: DesignTokens): string {
    // Заменяем hardcoded цвета на token references
    // Упрощённая реализация - полная потребовала бы AST парсинга
    let result = jsx;

    // Маппинг цветов на CSS custom properties
    const colorMap: Record<string, string> = {
      [tokens.colors.primary]: 'var(--color-primary)',
      [tokens.colors.secondary]: 'var(--color-secondary)',
      [tokens.colors.accent]: 'var(--color-accent)',
      [tokens.colors.background]: 'var(--color-background)',
      [tokens.colors.text]: 'var(--color-text)',
    };

    for (const [color, token] of Object.entries(colorMap)) {
      if (color && color !== '#000' && color !== '#fff') {
        // Заменяем в style атрибутах
        result = result.replace(
          new RegExp(`style=\\{([^}]*color:\\s*['"\`]${this.escapeRegex(color)}['"\`][^}]*)\\}`, 'gi'),
          `style={$1.replace('${color}', '${token}')}`
        );
      }
    }

    return result;
  }

  /**
   * Инферит props из типа компонента
   */
  private inferProps(detected: DetectedComponent): PropDefinition[] {
    const props: PropDefinition[] = [];

    // Общие props для всех компонентов
    props.push({ name: 'className', type: 'string', required: false });
    props.push({ name: 'style', type: 'React.CSSProperties', required: false });

    // Специфичные props по типу
    switch (detected.type) {
      case 'section':
        props.push({ name: 'title', type: 'string', required: false });
        props.push({ name: 'children', type: 'React.ReactNode', required: false });
        break;

      case 'widget':
        props.push({ name: 'variant', type: "'primary' | 'secondary'", required: false });
        break;

      case 'layout':
        props.push({ name: 'children', type: 'React.ReactNode', required: false });
        break;

      case 'element':
        // Базовые props уже добавлены
        break;
    }

    return props;
  }

  /**
   * Генерирует import statements
   */
  private generateImports(transformResult: TransformResult): ImportStatement[] {
    const imports: ImportStatement[] = [];

    // React import если есть JSX
    if (transformResult.imports.size > 0 || transformResult.eventHandlers.size > 0) {
      const specifiers = ['React'];

      if (transformResult.eventHandlers.size > 0) {
        specifiers.push('useState');
      }

      imports.push({
        source: 'react',
        specifiers,
        isDefault: false,
      });
    }

    return imports;
  }

  /**
   * Извлекает hooks из transform result
   */
  private extractHooks(transformResult: TransformResult): string[] {
    const hooks: string[] = [];

    if (transformResult.eventHandlers.size > 0) {
      hooks.push('useState');
    }

    return hooks;
  }

  /**
   * Конвертирует строку в PascalCase
   */
  private toPascalCase(str: string): string {
    return str
      .replace(/[-_\s]+(.)?/g, (_, c: string | undefined) => c ? c.toUpperCase() : '')
      .replace(/^(.)/, c => c.toUpperCase());
  }

  /**
   * Добавляет отступ к каждой строке
   */
  private indent(str: string, spaces: number): string {
    const indentStr = ' '.repeat(spaces);
    return str.split('\n').map(line => indentStr + line).join('\n');
  }

  /**
   * Экранирует спецсимволы для regex
   */
  private escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
