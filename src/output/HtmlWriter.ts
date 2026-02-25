/**
 * Writer HTML файлов
 */

import path from 'path';
import type { OutputConfig } from '@core/types/config.types';
import { urlToFilePath } from '@services/UrlNormalizer';
import { ensureDir, writeFile } from './FileSystem';

/**
 * Записывает HTML файл
 */
export async function writeHtmlFile(
  url: string,
  html: string,
  config: OutputConfig,
  originDomain?: string,
): Promise<string> {
  const filePath = urlToFilePath(url, undefined, { includeQueryString: true }, originDomain);
  const fullPath = path.join(config.directory, filePath);
  
  // Создаём директорию (ensureDir сам извлечёт dirname из fullPath)
  await ensureDir(fullPath);
  
  // Записываем файл
  await writeFile(fullPath, html);
  
  return filePath;
}
