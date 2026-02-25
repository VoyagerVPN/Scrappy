import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

/**
 * Функция для определения external модулей
 * Более надёжный способ чем regex для Crawlee и его зависимостей
 */
function isExternal(id: string): boolean {
  // Bare module imports
  const externalModules = [
    'electron',
    'playwright',
    'playwright-core',
    'crawlee',
    'apify',
    'systeminformation',
    'dompurify',
    'p-limit',
    'p-retry',
    'postcss',
    'postcss-value-parser',
  ];
  
  // Прямые совпадения
  if (externalModules.includes(id)) return true;
  
  // Scoped packages
  const scopedPrefixes = [
    '@crawlee/',
    '@apify/',
    '@babel/',
    '@playwright/',
  ];
  
  if (scopedPrefixes.some(prefix => id.startsWith(prefix))) return true;
  
  // Node.js built-ins
  if (id.startsWith('node:') || id === 'fs' || id === 'path' || id === 'http' || id === 'https') return true;
  
  return false;
}

export default defineConfig({
  main: {
    resolve: {
      alias: {
        '@core': resolve(__dirname, 'src/core'),
        '@services': resolve(__dirname, 'src/services'),
        '@crawler': resolve(__dirname, 'src/crawler'),
        '@assets': resolve(__dirname, 'src/assets'),
        '@output': resolve(__dirname, 'src/output'),
        '@di': resolve(__dirname, 'src/di'),
        '@monitoring': resolve(__dirname, 'src/monitoring'),
        '@analysis': resolve(__dirname, 'src/analysis'),
        '@generation': resolve(__dirname, 'src/generation'),
        '@shared': resolve(__dirname, 'src/shared'),
      },
    },
    build: {
      rollupOptions: {
        input: {
          entry: resolve(__dirname, 'src/main/entry.ts'),
        },
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs',
        },
        external: isExternal,
      },
    },
  },
  preload: {
    resolve: {
      alias: {
        '@core': resolve(__dirname, 'src/core'),
        '@services': resolve(__dirname, 'src/services'),
        '@crawler': resolve(__dirname, 'src/crawler'),
        '@assets': resolve(__dirname, 'src/assets'),
        '@output': resolve(__dirname, 'src/output'),
        '@di': resolve(__dirname, 'src/di'),
        '@monitoring': resolve(__dirname, 'src/monitoring'),
        '@analysis': resolve(__dirname, 'src/analysis'),
        '@generation': resolve(__dirname, 'src/generation'),
        '@shared': resolve(__dirname, 'src/shared'),
      },
    },
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
        },
        output: {
          entryFileNames: '[name].js',
          format: 'cjs',
        },
      },
    },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    plugins: [react()],
    resolve: {
      alias: {
        '@core': resolve(__dirname, 'src/core'),
        '@services': resolve(__dirname, 'src/services'),
        '@crawler': resolve(__dirname, 'src/crawler'),
        '@assets': resolve(__dirname, 'src/assets'),
        '@output': resolve(__dirname, 'src/output'),
        '@di': resolve(__dirname, 'src/di'),
        '@monitoring': resolve(__dirname, 'src/monitoring'),
        '@analysis': resolve(__dirname, 'src/analysis'),
        '@generation': resolve(__dirname, 'src/generation'),
        '@shared': resolve(__dirname, 'src/shared'),
      },
    },
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
        },
      },
    },
  },
});
