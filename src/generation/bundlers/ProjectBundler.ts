/**
 * Бандлер React проекта
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Отвечает только за создание бандла проекта
 *
 * Создаёт:
 * - Компоненты (src/components/*.tsx)
 * - App.tsx (главный компонент)
 * - main.tsx (entry point)
 * - index.css (с дизайн-токенами)
 * - package.json (зависимости)
 * - tailwind.config.js (если useTailwind)
 */

import type { ILogger } from '@core/interfaces';
import type {
  ComponentDefinition,
  DesignTokens,
  ProjectBundle,
  ProjectManifest,
  GenerationOptions,
  ImportStatement,
} from '../types';
import type { IProjectBundler } from '../interfaces';

/**
 * Бандлер React проекта
 */
export class ProjectBundler implements IProjectBundler {
  constructor(_logger: ILogger) {
    // Logger reserved for future use (debugging, metrics)
  }

  /**
   * Создаёт бандл проекта
   */
  bundle(
    components: ComponentDefinition[],
    tokens: DesignTokens,
    options: GenerationOptions,
  ): ProjectBundle {
    const files = new Map<string, string>();
    const assets = new Map<string, Buffer>();

    // 1. Генерируем файлы компонентов
    for (const comp of components) {
      files.set(comp.path, this.generateComponentFile(comp, components));
    }

    // 2. Генерируем App.tsx
    files.set('src/App.tsx', this.generateAppFile(components));

    // 3. Генерируем index.css с токенами
    files.set('src/index.css', this.generateCssFile(tokens, options));

    // 4. Генерируем main.tsx entry point
    files.set('src/main.tsx', this.generateEntryFile());

    // 5. Генерируем vite.config.ts
    files.set('vite.config.ts', this.generateViteConfig());

    // 6. Генерируем tsconfig.json
    files.set('tsconfig.json', this.generateTsConfig());

    // 6a. Генерируем tsconfig.node.json (для Vite)
    files.set('tsconfig.node.json', this.generateTsConfigNode());

    // 7. Генерируем package.json
    files.set('package.json', this.generatePackageJson(options));

    // 8. Генерируем tailwind.config.js если нужно
    if (options.useTailwind) {
      files.set('tailwind.config.js', this.generateTailwindConfig(tokens));
    }

    // 9. Генерируем index.html
    files.set('index.html', this.generateIndexHtml(options));

    // 10. Создаём манифест
    const manifest: ProjectManifest = {
      name: options.projectName,
      version: '1.0.0',
      entryPoint: 'src/main.tsx',
      components: components.map(c => c.path),
      tokens,
      createdAt: Date.now(),
    };

    return { manifest, files, assets };
  }

  /**
   * Генерирует файл компонента
   */
  private generateComponentFile(
    comp: ComponentDefinition,
    _allComponents: ComponentDefinition[],
  ): string {
    const parts: string[] = [];

    // Imports
    for (const imp of comp.imports) {
      parts.push(this.formatImport(imp));
    }

    // Добавляем пустую строку если есть импорты
    if (comp.imports.length > 0) {
      parts.push('');
    }

    // Component code
    parts.push(comp.jsx);

    return parts.join('\n');
  }

  /**
   * Форматирует import statement
   */
  private formatImport(imp: ImportStatement): string {
    if (imp.isDefault) {
      return `import ${imp.specifiers[0]} from '${imp.source}';`;
    }
    return `import { ${imp.specifiers.join(', ')} } from '${imp.source}';`;
  }

  /**
   * Генерирует App.tsx
   */
  private generateAppFile(components: ComponentDefinition[]): string {
    // Фильтруем дубликаты по имени
    const uniqueComponents = [...new Map(components.map(c => [c.name, c])).values()];
    
    const imports = uniqueComponents.map(c =>
      `import { ${c.name} } from './components/${c.name}';`
    ).join('\n');

    const usage = uniqueComponents.map(c => `        <${c.name} />`).join('\n');

    return `${imports}

export function App() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <main>
${usage}
      </main>
    </div>
  );
}
`;
  }

  /**
   * Генерирует index.css с дизайн-токенами
   */
  private generateCssFile(tokens: DesignTokens, options: GenerationOptions): string {
    const tailwindDirectives = options.useTailwind
      ? `@tailwind base;
@tailwind components;
@tailwind utilities;

`
      : '';

    return `${tailwindDirectives}:root {
  --color-primary: ${tokens.colors.primary};
  --color-secondary: ${tokens.colors.secondary};
  --color-accent: ${tokens.colors.accent};
  --color-background: ${tokens.colors.background};
  --color-text: ${tokens.colors.text};
  --color-foreground: ${tokens.colors.text};

  /* Font tokens */
  --font-heading: ${tokens.fonts.headings ?? 'system-ui, sans-serif'};
  --font-body: ${tokens.fonts.body ?? 'system-ui, sans-serif'};
}

* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  font-family: var(--font-body);
  background-color: var(--color-background);
  color: var(--color-text);
  line-height: 1.6;
}

h1, h2, h3, h4, h5, h6 {
  font-family: var(--font-heading);
  font-weight: 600;
}
`;
  }

  /**
   * Генерирует main.tsx entry point
   */
  private generateEntryFile(): string {
    return `import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element not found');
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
`;
  }

  /**
   * Генерирует vite.config.ts
   */
  private generateViteConfig(): string {
    return `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react({
      // Явно указываем использование automatic JSX runtime
      jsxRuntime: 'automatic',
    }),
  ],
  server: {
    port: 3000,
    // Отключаем overlay для HMR ошибок (опционально)
    hmr: {
      overlay: true,
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
  // Очищаем кэш при запуске
  optimizeDeps: {
    force: true,
  },
});
`;
  }

  /**
   * Генерирует tsconfig.json
   */
  private generateTsConfig(): string {
    return JSON.stringify({
      compilerOptions: {
        target: 'ES2020',
        useDefineForClassFields: true,
        lib: ['ES2020', 'DOM', 'DOM.Iterable'],
        module: 'ESNext',
        skipLibCheck: true,
        moduleResolution: 'bundler',
        allowImportingTsExtensions: true,
        resolveJsonModule: true,
        isolatedModules: true,
        noEmit: true,
        jsx: 'react-jsx',
        strict: true,
        noUnusedLocals: true,
        noUnusedParameters: true,
        noFallthroughCasesInSwitch: true,
      },
      include: ['src'],
      references: [{ path: './tsconfig.node.json' }],
    }, null, 2);
  }

  /**
   * Генерирует tsconfig.node.json (для Vite конфигурации)
   */
  private generateTsConfigNode(): string {
    return JSON.stringify({
      compilerOptions: {
        composite: true,
        skipLibCheck: true,
        module: 'ESNext',
        moduleResolution: 'bundler',
        allowSyntheticDefaultImports: true,
        strict: true,
      },
      include: ['vite.config.ts'],
    }, null, 2);
  }

  /**
   * Генерирует package.json
   */
  private generatePackageJson(options: GenerationOptions): string {
    const deps: Record<string, string> = {
      'react': options.reactVersion,
      'react-dom': options.reactVersion,
    };

    const devDeps: Record<string, string> = {
      '@types/react': '^19.0.0',
      '@types/react-dom': '^19.0.0',
      '@vitejs/plugin-react': '^5.0.0',
      'typescript': '^5.0.0',
      'vite': '^7.0.0',
    };

    if (options.useTailwind) {
      deps['tailwindcss'] = '^4.0.0';
    }

    return JSON.stringify({
      name: this.toKebabCase(options.projectName),
      version: '1.0.0',
      private: true,
      type: 'module',
      scripts: {
        dev: 'vite',
        build: 'tsc && vite build',
        preview: 'vite preview',
      },
      dependencies: deps,
      devDependencies: devDeps,
    }, null, 2);
  }

  /**
   * Генерирует tailwind.config.js
   */
  private generateTailwindConfig(_tokens: DesignTokens): string {
    return `/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: 'var(--color-primary)',
        secondary: 'var(--color-secondary)',
        accent: 'var(--color-accent)',
        background: 'var(--color-background)',
        foreground: 'var(--color-foreground)',
        text: 'var(--color-text)',
      },
      fontFamily: {
        heading: 'var(--font-heading)',
        body: 'var(--font-body)',
      },
    },
  },
  plugins: [],
};
`;
  }

  /**
   * Генерирует index.html
   */
  private generateIndexHtml(options: GenerationOptions): string {
    return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/vite.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${options.projectName}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;
  }

  /**
   * Конвертирует строку в kebab-case
   */
  private toKebabCase(str: string): string {
    return str
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }
}
