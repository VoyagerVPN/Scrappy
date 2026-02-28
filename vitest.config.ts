import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    exclude: ['node_modules', 'dist'],
    testTimeout: 30000,
    hookTimeout: 30000,
  },
  resolve: {
    alias: {
      '@core': resolve(__dirname, './src/core'),
      '@services': resolve(__dirname, './src/services'),
      '@crawler': resolve(__dirname, './src/crawler'),
      '@assets': resolve(__dirname, './src/assets'),
      '@output': resolve(__dirname, './src/output'),
      '@di': resolve(__dirname, './src/di'),
      '@analysis': resolve(__dirname, './src/analysis'),
      '@generation': resolve(__dirname, './src/generation'),
      '@shared': resolve(__dirname, './src/shared'),
      '@domain': resolve(__dirname, './src/domain'),
      '@infrastructure': resolve(__dirname, './src/infrastructure'),
    },
  },
});
