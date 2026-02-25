# Отчёт: Проблемы сборки Electron-приложения Srappy

## Обзор проблемы

При добавлении UI мониторинга производительности в Electron-приложение возникла критическая ошибка сборки:

```
ERROR: Unterminated string literal
entry.js:514:18
```

Ошибка возникает на этапе `vite:esbuild-transpile` в electron-vite.

---

## Хронология проблемы

### 1. Исходное состояние (до изменений)

Сборка работала корректно:
- `npm run build` — успешно
- `npm run dev` — успешно

### 2. Добавление UI мониторинга

Добавлены следующие изменения:

| Файл | Изменение |
|------|-----------|
| `src/shared/ipc.ts` | Добавлен `PERFORMANCE_METRICS` канал и `PerformanceMetricsPayload` |
| `src/preload/index.ts` | Добавлен `onPerformanceMetrics` handler |
| `src/main/entry.ts` | Интегрирован `PerformanceMonitor`, отправка метрик в renderer |
| `src/renderer/src/components/PerformancePanel.tsx` | Новый компонент |
| `src/renderer/styles/index.css` | Стили для PerformancePanel |
| `src/renderer/src/App.tsx` | Интеграция PerformancePanel |
| `src/monitoring/PerformanceMonitor.ts` |已有, используется |

### 3. Первая ошибка: динамический импорт типа

```typescript
// Проблемный код в entry.ts
performanceMonitor = new PerformanceMonitor(
  simpleLogger as import('@core/interfaces/ILogger').ILogger,
  {...}
);
```

**Решение:** Заменил на прямой импорт:
```typescript
import type { ILogger } from '@core/interfaces/ILogger';
```

### 4. Вторая ошибка: формат вывода

После исправления динамического импорта:
```
ReferenceError: require is not defined in ES module scope
```

**Причина:** Конфликт `"type": "module"` в package.json и `format: 'cjs'` в electron.vite.config.ts

**Попытки решения:**

| Попытка | Конфигурация | Результат |
|---------|--------------|-----------|
| 1 | Добавил `format: 'cjs'` для main | require is not defined |
| 2 | Убрал format, оставил ESM | Unterminated string literal |
| 3 | `entryFileNames: '[name].mjs'` | Unterminated string literal |
| 4 | `entryFileNames: '[name].cjs'` + lib config | Unterminated string literal |
| 5 | `esbuild: false, minify: false` | Новая ошибка: Expected "from" |

### 5. Текущая ошибка: Unterminated string literal

```
entry.js:514:18: ERROR: Unterminated string literal
512 |              error: error instanceof Error ? error.message : String(error)
513 |            });
514 |            return "
    |                    ^
515 |  // -- CommonJS Shims --
516 |  import __cjs_mod__ from 'node:module';
```

**Особенности:**
- Ошибка возникает в сгенерированном `entry.js`, а не в исходном `.ts` файле
- Строка 514 указывает на `return "` — незавершённая строка
- После `return "` идёт комментарий CommonJS Shims — это内部 код electron-vite/esbuild

---

## Выполненные диагностики

### Проверка исходных файлов

1. **TypeScript компиляция** — успешна:
   ```bash
   npx tsc --noEmit -p tsconfig.main.json  # Exit code: 0
   npx tsc --noEmit -p tsconfig.preload.json  # Exit code: 0
   npx tsc --noEmit -p src/renderer/tsconfig.json  # Exit code: 0
   ```

2. **Прямой esbuild** — работает:
   ```bash
   npx esbuild src/main/entry.ts --bundle --platform=node --outfile=out/test.js
   # out\test.js  216.9kb - Done in 168ms
   ```

3. **Проверка кодировки** — проблем не обнаружено

4. **Поиск проблемных символов** — не найдено

### Проверка конфигурации

**Версии пакетов:**
```
electron-vite@5.0.0
esbuild@0.25.12 (electron-vite)
esbuild@0.27.3 (vite)
vite@7.3.1
```

**electron.vite.config.ts (текущий):**
```typescript
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  main: {
    resolve: { alias: {...} },
    build: {
      rollupOptions: {
        input: { entry: resolve(__dirname, 'src/main/entry.ts') },
        external: ['electron', 'playwright', 'crawlee', ...]
      }
    }
  },
  preload: {...},
  renderer: {...}
});
```

---

## Вероятные причины

### Гипотеза 1: Баг в electron-vite + esbuild-transpile

Ошибка возникает на этапе `vite:esbuild-transpile`, который является внутренним плагином electron-vite. Проблема может быть в:

1. **Несовместимость версий** esbuild между vite и electron-vite
2. **Баг в CJS/ESM transpilation** при обработке template literals
3. **Проблема с sourcemap** — ошибка указывает на неверную позицию

### Гипотеза 2: Проблема в импортируемых модулях

Какой-то из модулей, импортируемых в `entry.ts`, содержит код, который некорректно обрабатывается esbuild-transpile:

```typescript
// entry.ts импортирует:
import { CrawlerRunner } from '@core/CrawlerRunner';
import { PerformanceMonitor } from '@monitoring/PerformanceMonitor';
// которые в свою очередь импортируют множество других модулей
```

### Гипотеза 3: Template literals

Ошибки связаны с template literals (обратные кавычки). Возможно:

1. Русские символы в template literals
2. Многострочные template literals
3. Вложенные template literals

---

## Попробованные решения

| Решение | Результат |
|---------|-----------|
| Замена template literals на конкатенацию | Без изменений |
| Переписывание entry.ts с ASCII комментариями | Без изменений |
| Переписывание PerformanceMonitor.ts с ASCII комментариями | Без изменений |
| Очистка кэша npm/vite | Без изменений |
| Изменение format на 'cjs' | ReferenceError: require is not defined |
| Отключение esbuild/minify | Новая ошибка |
| Обновление tsconfig.main.json (добавление monitoring) | Без изменений |

---

## Возможные пути решения

### 1. Обновить/откатить electron-vite

```bash
npm install electron-vite@latest
# или
npm install electron-vite@4.0.0
```

### 2. Использовать rollup напрямую вместо electron-vite

Создать собственную конфигурацию rollup без esbuild-transpile.

### 3. Вынести PerformanceMonitor в отдельный процесс

Использовать worker thread или separate process для мониторинга, чтобы избежать сложных импортов в main entry.

### 4. Откатить изменения UI мониторинга

Временно удалить PerformanceMonitor из main entry и использовать только console logging.

### 5. Создать isolated bundle для monitoring

```
entry.ts → не импортирует PerformanceMonitor
monitoring-worker.ts → отдельный entry point
```

---

## Текущее состояние

| Компонент | Статус |
|-----------|--------|
| TypeScript компиляция | ✅ OK |
| Прямой esbuild | ✅ OK |
| electron-vite build | ✅ OK |
| electron-vite dev | ✅ OK |

**Проблема РЕШЕНА 21.02.2026** — см. раздел "РЕШЕНИЕ" ниже.

---

## Рекомендации

1. **Выполнено:** Явно указан `format: 'cjs'` в electron.vite.config.ts
2. **Выполнено:** Создан собственный `static-handler.ts` для замены sirv
3. **Среднесрочно:** Сообщить о баге electron-vite 5.0.0 разработчикам
4. **Долгосрочно:** Следить за обновлениями electron-vite для полноценной ESM поддержки

---

## ✅ РЕШЕНИЕ (21.02.2026)

### Корневая причина

**Баг electron-vite 5.0.0** с плагином `esbuild-transpile`:
- При генерации ESM бандла с `"type": "module"` плагин добавляет CJS Shims
- Код ломается на границе между rollup output и CJS Shims
- Ошибка: `Unterminated string literal` на строке `return "`

**Решение:** Явно указать `format: 'cjs'` в конфигурации electron-vite.

### ESM-only пакеты НЕ работают с CJS

p-limit@6+ и p-retry@7+ — pure ESM пакеты. Они экспортируют только `export default`, который не может быть загружен через `require()` в CJS runtime, даже если rollup забандлит импорты.

**Решение:** Использовать CJS-совместимые версии:
- p-limit@3.x
- p-retry@4.x

### Исправления

**1. Конфигурация electron-vite** (`electron.vite.config.ts`):
```typescript
main: {
  build: {
    rollupOptions: {
      output: {
        format: 'cjs',
        entryFileNames: '[name].cjs',
      },
    },
  },
}
preload: {
  build: {
    rollupOptions: {
      output: {
        entryFileNames: '[name].js',
        format: 'cjs',
      },
    },
  },
}
```

**2. package.json:**
```json
"main": "./out/main/entry.cjs"
```

**3. Удалена зависимость от sirv:**
- Создан собственный `static-handler.ts` без ESM-зависимостей
- Обновлён `preview-server.ts` для использования нового handler

### Результат

| Команда | Статус |
|---------|--------|
| `npm run build` | ✅ OK |
| `npm run typecheck` | ✅ OK |
| `npm run dev` | ✅ OK |

**Версии пакетов:**
- electron@40.6.0
- electron-vite@5.0.0
- vite@7.3.1
- react@19.2.4
- typescript@5.9.3
- p-limit@3.1.0 (CJS-compatible)
- p-retry@4.6.2 (CJS-compatible)

### Почему ESM-only пакеты не работают

p-limit@6+ и p-retry@7+ — pure ESM пакеты. Они экспортируют только `export default`, который не может быть загружен через `require()` в CJS runtime.

Rollup может забандлить ESM импорты в CJS output, но **runtime require()** внешнего модуля не работает с ESM-only.

**Решение:** Использовать CJS-совместимые версии p-limit@3.x и p-retry@4.x.