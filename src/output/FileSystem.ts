/**
 * Файловая система
 * 
 * Абстракция над fs/promises.
 */

import { promises as fs } from 'fs';
import { dirname } from 'path';

/**
 * Создаёт директорию (рекурсивно)
 * 
 * @param pathOrDir - путь к файлу или директории
 * @param isFile - если true, pathOrDir считается путём к файлу (извлечём dirname)
 */
export async function ensureDir(pathOrDir: string, isFile: boolean = true): Promise<void> {
  const dir = isFile ? dirname(pathOrDir) : pathOrDir;
  await fs.mkdir(dir, { recursive: true });
}

/**
 * Записывает файл
 */
export async function writeFile(path: string, content: string | Buffer): Promise<void> {
  await fs.writeFile(path, content);
}

/**
 * Читает файл
 */
export async function readFile(path: string): Promise<Buffer> {
  return fs.readFile(path);
}

/**
 * Проверяет существование файла
 */
export async function exists(path: string): Promise<boolean> {
  try {
    await fs.access(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Удаляет файл
 */
export async function deleteFile(path: string): Promise<void> {
  await fs.unlink(path);
}
