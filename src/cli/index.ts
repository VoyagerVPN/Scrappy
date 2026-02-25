/**
 * CLI Entry Point
 *
 * Точка входа для командной строки.
 * Использует CrawlerRunner для унификации с Electron.
 *
 * Команды:
 * - scrape <url> - скраппинг сайта
 * - convert <project> - конвертация заскрапленного проекта в React
 * - list - список заскрапленных проектов
 */

import { Command } from 'commander';
import { resolve, basename } from 'path';
import { CrawlerRunner } from '@core/CrawlerRunner';
import type { LogEvent } from '@core/interfaces/ILogger';
import { ScrapedProjectsManager } from '../main/ScrapedProjectsManager.js';

// Цвета для консоли
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  dim: '\x1b[2m',
};

/**
 * Форматирует размер в читаемый формат
 */
function formatSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }

  return `${size.toFixed(1)} ${units[unitIndex]}`;
}

/**
 * Форматирует дату
 */
function formatDate(date: Date): string {
  return date.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const program = new Command();

program
  .name('srappy')
  .description('CLI утилита для скраппинга фронтенда сайтов')
  .version('0.1.0');

// ============================================================================
// Команда: scrape
// ============================================================================
program
  .command('scrape <url>')
  .description('Скраппинг сайта и сохранение в локальную папку')
  .option('-d, --depth <number>', 'Глубина краулинга (1-5)', '5')
  .option('-o, --output <path>', 'Папка для сохранения', './scraped')
  .option('-r, --react', 'Автоматически конвертировать в React после скраппинга', false)
  .option('--tailwind', 'Использовать Tailwind CSS при конвертации', true)
  .option('--no-tailwind', 'Не использовать Tailwind CSS')
  .action(async (url: string, options: {
    depth: string;
    output: string;
    react: boolean;
    tailwind: boolean;
  }) => {
    try {
      const depth = parseInt(options.depth, 10);
      const outputDir = resolve(options.output);

      console.log(`\n${colors.cyan}🚀 Запуск скраппинга${colors.reset}`);
      console.log(`  URL: ${url}`);
      console.log(`  Глубина: ${depth}`);
      console.log(`  Папка: ${outputDir}\n`);

      // Создаём runner
      const runner = new CrawlerRunner({
        url,
        depth,
        output: outputDir,
      });

      // Подписываемся на события логгера
      const logger = runner.getLogger();

      const logHandler = (event: LogEvent) => {
        if (event.level === 'error') {
          console.error(`${colors.red}✗${colors.reset} ${event.message}`);
        } else if (event.level === 'warn') {
          console.warn(`${colors.yellow}⚠${colors.reset} ${event.message}`);
        }
      };

      logger.on('log', logHandler);

      // Запускаем краулинг
      const result = await runner.run();

      logger.off('log', logHandler);

      console.log(`\n${colors.green}✓ Скраппинг завершён!${colors.reset}`);
      console.log(`  Страниц: ${result.pagesScraped}`);
      console.log(`  Ассетов: ${result.assetsDownloaded}`);
      console.log(`  Время: ${Math.round(result.duration / 1000)}s`);
      console.log(`  Результат: ${result.outputDir}`);

      // Автоматическая конвертация в React если указан флаг
      if (options.react) {
        console.log(`\n${colors.cyan}🔄 Конвертация в React...${colors.reset}`);

        const projectId = basename(result.outputDir);
        const manager = new ScrapedProjectsManager(options.output, logger);

        const conversionResult = await manager.convertToReact(projectId, {
          useTailwind: options.tailwind,
          overwrite: false,
        });

        if (conversionResult.success) {
          console.log(`${colors.green}✓ Конвертация завершена!${colors.reset}`);
          console.log(`  Компонентов: ${conversionResult.componentsCount}`);
          console.log(`  React проект: ${conversionResult.outputPath}`);
        } else {
          console.error(`${colors.red}✗ Ошибка конвертации:${colors.reset} ${conversionResult.error}`);
        }
      }

      process.exit(0);
    } catch (error) {
      console.error(`${colors.red}[ERROR]${colors.reset}`, error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// ============================================================================
// Команда: convert
// ============================================================================
program
  .command('convert <project>')
  .description('Конвертировать заскрапленный проект в React компоненты')
  .option('-o, --output <path>', 'Базовая папка со скрапленными проектами', './scraped')
  .option('--tailwind', 'Использовать Tailwind CSS', true)
  .option('--no-tailwind', 'Не использовать Tailwind CSS')
  .option('--overwrite', 'Перезаписать существующие компоненты', false)
  .option('--name <name>', 'Имя проекта (по умолчанию - имя папки)')
  .action(async (project: string, options: {
    output: string;
    tailwind: boolean;
    overwrite: boolean;
    name?: string;
  }) => {
    try {
      const baseDir = resolve(options.output);

      console.log(`\n${colors.cyan}🔄 Конвертация проекта в React${colors.reset}`);
      console.log(`  Проект: ${project}`);
      console.log(`  Tailwind: ${options.tailwind ? 'да' : 'нет'}`);
      console.log(`  Перезапись: ${options.overwrite ? 'да' : 'нет'}\n`);

      const manager = new ScrapedProjectsManager(baseDir);
      const result = await manager.convertToReact(project, {
        useTailwind: options.tailwind,
        overwrite: options.overwrite,
        projectName: options.name,
      });

      if (result.success) {
        console.log(`${colors.green}✓ Конвертация завершена!${colors.reset}`);
        console.log(`  Компонентов: ${result.componentsCount}`);
        console.log(`  React проект: ${result.outputPath}`);
        console.log(`\n${colors.dim}Для использования:${colors.reset}`);
        console.log(`  cd ${result.outputPath}`);
        console.log(`  npm install`);
        console.log(`  npm run dev`);
        process.exit(0);
      } else {
        console.error(`${colors.red}✗ Ошибка:${colors.reset} ${result.error}`);
        process.exit(1);
      }
    } catch (error) {
      console.error(`${colors.red}[ERROR]${colors.reset}`, error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// ============================================================================
// Команда: list
// ============================================================================
program
  .command('list')
  .description('Показать список заскрапленных проектов')
  .option('-o, --output <path>', 'Базовая папка со скрапленными проектами', './scraped')
  .action(async (options: { output: string }) => {
    try {
      const baseDir = resolve(options.output);
      const manager = new ScrapedProjectsManager(baseDir);
      const projects = await manager.listProjects();

      if (projects.length === 0) {
        console.log(`\n${colors.dim}Заскрапленных проектов не найдено.${colors.reset}`);
        console.log(`Папка: ${baseDir}\n`);
        return;
      }

      console.log(`\n${colors.cyan}📋 Заскрапленные проекты${colors.reset}`);
      console.log(`  Папка: ${baseDir}\n`);

      for (const project of projects) {
        const reactBadge = project.hasReactComponents
          ? `${colors.green}[React: ${project.componentsCount}]${colors.reset} `
          : '';

        console.log(`  ${colors.cyan}${project.id}${colors.reset} ${reactBadge}`);
        console.log(`    ${colors.dim}Создан:${colors.reset} ${formatDate(project.createdAt)}`);
        console.log(`    ${colors.dim}Размер:${colors.reset} ${formatSize(project.size)}`);
        console.log(`    ${colors.dim}Страниц:${colors.reset} ${project.pagesCount}`);
        console.log(`    ${colors.dim}Ассетов:${colors.reset} ${project.assetsCount}`);

        if (project.baseUrl) {
          console.log(`    ${colors.dim}URL:${colors.reset} ${project.baseUrl}`);
        }

        console.log('');
      }

      console.log(`${colors.dim}Использование:${colors.reset}`);
      console.log(`  srappy convert <project>   # Конвертировать в React`);
      console.log(`  srappy convert <project> --overwrite   # Перегенерировать\n`);

      process.exit(0);
    } catch (error) {
      console.error(`${colors.red}[ERROR]${colors.reset}`, error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// ============================================================================
// Backward compatibility: команда по умолчанию (без подкоманды)
// ============================================================================
program
  .argument('[url]', 'URL сайта для скраппинга (backward compatibility)')
  .option('-d, --depth <number>', 'Глубина краулинга (1-5)', '5')
  .option('-o, --output <path>', 'Папка для сохранения', './scraped')
  .option('-r, --react', 'Автоматически конвертировать в React', false)
  .action(async (url: string | undefined, options: {
    depth: string;
    output: string;
    react: boolean;
  }) => {
    // Если URL не передан, показываем help
    if (!url) {
      program.help();
      return;
    }

    try {
      const depth = parseInt(options.depth, 10);
      const outputDir = resolve(options.output);

      console.log(`\n${colors.cyan}🚀 Запуск скраппинга${colors.reset}`);
      console.log(`  URL: ${url}`);
      console.log(`  Глубина: ${depth}`);
      console.log(`  Папка: ${outputDir}\n`);

      const runner = new CrawlerRunner({
        url,
        depth,
        output: outputDir,
      });

      const logger = runner.getLogger();

      const logHandler = (event: LogEvent) => {
        if (event.level === 'error') {
          console.error(`${colors.red}✗${colors.reset} ${event.message}`);
        } else if (event.level === 'warn') {
          console.warn(`${colors.yellow}⚠${colors.reset} ${event.message}`);
        }
      };

      logger.on('log', logHandler);

      const result = await runner.run();

      logger.off('log', logHandler);

      console.log(`\n${colors.green}✓ Скраппинг завершён!${colors.reset}`);
      console.log(`  Страниц: ${result.pagesScraped}`);
      console.log(`  Ассетов: ${result.assetsDownloaded}`);
      console.log(`  Время: ${Math.round(result.duration / 1000)}s`);
      console.log(`  Результат: ${result.outputDir}`);

      // Автоматическая конвертация в React если указан флаг
      if (options.react) {
        console.log(`\n${colors.cyan}🔄 Конвертация в React...${colors.reset}`);

        const projectId = basename(result.outputDir);
        const manager = new ScrapedProjectsManager(options.output, logger);

        const conversionResult = await manager.convertToReact(projectId, {
          useTailwind: true,
          overwrite: false,
        });

        if (conversionResult.success) {
          console.log(`${colors.green}✓ Конвертация завершена!${colors.reset}`);
          console.log(`  Компонентов: ${conversionResult.componentsCount}`);
          console.log(`  React проект: ${conversionResult.outputPath}`);
        } else {
          console.error(`${colors.red}✗ Ошибка конвертации:${colors.reset} ${conversionResult.error}`);
        }
      }

      process.exit(0);
    } catch (error) {
      console.error(`${colors.red}[ERROR]${colors.reset}`, error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program.parse();
