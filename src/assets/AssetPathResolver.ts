/**
 * Резолвер путей ассетов
 * 
 * Конвертация URL → localPath с hybrid directory structure.
 * Универсальный подход для всех типов сайтов (Next.js, Vite, React, SPA).
 * 
 * Hybrid Directory Structure:
 * - Same-origin: сохраняет оригинальную структуру путей
 * - Canonical CDN: сохраняет как same-origin (без _external/)
 * - External CDN: _external/{hostname}/{original_path}
 * 
 * Canonical CDN (SOLID approach):
 * - lusion.dev для lusion.co → сохраняется в assets/ (не _external/)
 * - Это позволяет JS находить ресурсы по относительным путям
 * 
 * Пример:
 * scraped/site.com/
 * ├── index.html
 * ├── products/item/index.html
 * ├── assets/css/main.css         ← /assets/css/main.css
 * ├── assets/images/logo.png      ← /assets/images/logo.png
 * ├── assets/models/home/cross.buf ← CDN lusion.dev (canonical)
 * └── _system/manifest.json       ← URL mappings
 */

import type { AssetPathOptions } from '@core/types/output.types';
import type { RelativePath } from '@core/utils/PathNormalizationService';
import { isCanonicalCdn } from './CanonicalCdnStrategy';
import { PathNormalizationService } from '@core/utils/PathNormalizationService';
import { 
  getExtensionByContentType, 
  hasExtensionForContentType 
} from './ContentTypeResolver';

// Re-export PathUtils для обратной совместимости
export { 
  resolvePagePath, 
  resolveManifestPath, 
  getExtension, 
  isSameOriginUrl, 
  isSameDomainUrl, 
  normalizePathForFs, 
  getAssetType 
} from './PathUtils';

/**
 * Параметры для гибридной структуры
 */
export interface HybridPathOptions extends AssetPathOptions {
  /** Использовать гибридную структуру (default: true) */
  useHybridStructure?: boolean;
  /** Папка для external ресурсов (default: '_external') */
  externalFolder?: string;
  /** Папка для системных файлов (default: '_system') */
  systemFolder?: string;
}

/**
 * Дефолтные опции (contentType не включён - он опциональный)
 */
const DEFAULT_OPTIONS: Required<Omit<HybridPathOptions, 'baseUrl' | 'contentType'>> = {
  useHybridStructure: true,
  externalFolder: '_external',
  systemFolder: '_system',
};

/**
 * Резолвит локальный путь для URL ассета
 *
 * Hybrid Structure:
 * - Same-origin: {original_path} (без добавления префикса!)
 * - Canonical CDN: {original_path} (без _external/)
 * - External CDN: _external/{hostname}/{original_path}
 *
 * ВАЖНО: Не дублирует assets/ если путь уже начинается с assets/
 *
 * Content-Type Extension:
 * - Если pathname не имеет расширения И известен contentType → добавляет расширение
 * - Пример: /npm/globe.gl + application/javascript → globe.gl.js
 *
 * @param url - URL ассета
 * @param options - опции с baseUrl для определения same-origin и contentType для расширения
 * @returns локальный путь для сохранения
 */
export function resolveAssetPath(url: string, options?: HybridPathOptions): RelativePath {
  const opts = { ...DEFAULT_OPTIONS, ...options };

  try {
    const urlObj = new URL(url);
    let pathname = urlObj.pathname;

    // Убираем ведущий слеш
    if (pathname.startsWith('/')) {
      pathname = pathname.slice(1);
    }

    // Если путь пустой - используем index
    if (!pathname || pathname.trim() === '') {
      pathname = 'index';
    }

    // Нормализуем путь для FS через сервис
    pathname = PathNormalizationService.normalizeForFileSystem(pathname);

    // Добавляем расширение если pathname не имеет РЕЛЕВАНТНОГО расширения для данного content-type
    // Согласно подходу website-scraper: https://github.com/website-scraper/node-website-scraper
    // 
    // ВАЖНО: "globe.gl" + javascript → ".gl" НЕ является JS расширением → добавляем ".js"
    // ВАЖНО: "gsap.min.js" + javascript → ".js" ЯВЛЯЕТСЯ JS расширением → не добавляем
    if (opts.contentType && !hasExtensionForContentType(pathname, opts.contentType)) {
      const extension = getExtensionByContentType(opts.contentType);
      if (extension) {
        pathname += extension;
      }
    }

    // Проверяем same-origin
    if (opts.baseUrl) {
      try {
        const baseUrlObj = new URL(opts.baseUrl);
        const isSameOrigin = urlObj.origin === baseUrlObj.origin;

        if (isSameOrigin) {
          // Same-origin: сохраняем оригинальную структуру БЕЗ добавления assets/
          return pathname as RelativePath;
        }

        // Check for canonical CDN
        if (isCanonicalCdn(url, opts.baseUrl)) {
          // Canonical CDN: сохраняем как same-origin
          return pathname as RelativePath;
        }
      } catch {
        // Некорректный baseUrl - продолжаем как external
      }
    }

    // External CDN
    const hostname = urlObj.hostname;

    if (opts.useHybridStructure) {
      // Hybrid: _external/{hostname}/{path}
      return `${opts.externalFolder}/${hostname}/${pathname}` as RelativePath;
    } else {
      // Legacy: assets/external/{hostname}/{path}
      return `assets/external/${hostname}/${pathname}` as RelativePath;
    }

  } catch {
    // Некорректный URL - возвращаем безопасный путь
    return 'assets/other/unknown' as RelativePath;
  }
}
