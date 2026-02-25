/**
 * Расширения файлов ассетов
 * 
 * Единый источник истины для всех расширений.
 * DRY: Используется во всех interceptors и analyzers.
 * 
 * Категории:
 * - CSS, JS - стили и скрипты
 * - Images - изображения
 * - Fonts - шрифты
 * - Media - аудио/видео
 * - WebGL - 3D модели, текстуры, шейдеры
 * - Binary - бинарные данные
 */

import type { AssetCategory } from '../types/asset.types';

/**
 * Базовые категории ассетов
 */
export const ASSET_CATEGORIES: Record<AssetCategory, readonly string[]> = {
  css: ['.css'],
  js: ['.js', '.mjs', '.cjs'],
  images: ['.png', '.jpg', '.jpeg', '.svg', '.webp', '.gif', '.ico', '.avif'],
  fonts: ['.woff2', '.woff', '.ttf', '.eot', '.otf'],
  media: ['.mp4', '.webm', '.mp3', '.wav', '.ogg', '.m4a'],
  other: [],
} as const;

/**
 * WebGL/3D расширения - модели
 */
export const WEBGL_MODEL_EXTENSIONS = [
  '.glb',
  '.gltf',
  '.obj',
  '.fbx',
  '.dae',
] as const;

/**
 * WebGL/3D расширения - текстуры
 */
export const WEBGL_TEXTURE_EXTENSIONS = [
  '.ktx2',
  '.dds',
  '.hdr',
  '.basis',
  '.exr',
] as const;

/**
 * WebGL/3D расширения - шейдеры
 */
export const WEBGL_SHADER_EXTENSIONS = [
  '.glsl',
  '.vert',
  '.frag',
  '.vs',
  '.fs',
] as const;

/**
 * WebGL/3D расширения - бинарные данные
 */
export const WEBGL_BINARY_EXTENSIONS = [
  '.buf',
  '.bin',
  '.wasm',
] as const;

/**
 * Все WebGL расширения (для Three.js, Babylon.js)
 */
export const WEBGL_EXTENSIONS = [
  ...WEBGL_MODEL_EXTENSIONS,
  ...WEBGL_TEXTURE_EXTENSIONS,
  ...WEBGL_SHADER_EXTENSIONS,
  ...WEBGL_BINARY_EXTENSIONS,
] as const;

/**
 * Аудио расширения (полный список)
 */
export const AUDIO_EXTENSIONS = [
  '.mp3',
  '.wav',
  '.ogg',
  '.m4a',
  '.aac',
  '.flac',
] as const;

/**
 * Видео расширения (полный список)
 */
export const VIDEO_EXTENSIONS = [
  '.mp4',
  '.webm',
  '.ogv',
] as const;

/**
 * Расширения данных
 */
export const DATA_EXTENSIONS = [
  '.json',
  '.webmanifest',
] as const;

/**
 * Все расширения для перехвата сетевых запросов
 * Используется в ResourceInterceptor, CdpNetworkCapture
 */
export const ALL_ASSET_EXTENSIONS = [
  // Базовые категории
  ...ASSET_CATEGORIES.css,
  ...ASSET_CATEGORIES.js,
  ...ASSET_CATEGORIES.images,
  ...ASSET_CATEGORIES.fonts,
  // WebGL
  ...WEBGL_EXTENSIONS,
  // Audio/Video
  ...AUDIO_EXTENSIONS,
  ...VIDEO_EXTENSIONS,
  // Data
  ...DATA_EXTENSIONS,
] as const;

/**
 * Расширения без точки (для pattern matching в route handlers)
 */
export const ASSET_EXTENSIONS_WITHOUT_DOT = [
  // CSS/JS
  'css', 'js', 'mjs', 'cjs',
  // Images
  'png', 'jpg', 'jpeg', 'svg', 'webp', 'gif', 'ico', 'avif',
  // Fonts
  'woff2', 'woff', 'ttf', 'eot', 'otf',
  // 3D Models
  'glb', 'gltf', 'obj', 'fbx', 'dae',
  // Textures
  'ktx2', 'dds', 'hdr', 'basis', 'exr',
  // Shaders
  'glsl', 'vert', 'frag', 'vs', 'fs',
  // Binary
  'buf', 'bin', 'wasm',
  // Audio
  'mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac',
  // Video
  'mp4', 'webm', 'ogv',
  // Data
  'json',
  'webmanifest',
  // Documents
  'pdf',
] as const;

/**
 * Бинарные расширения (не текстовые)
 */
export const BINARY_EXTENSIONS = [
  ...ASSET_CATEGORIES.images,
  ...ASSET_CATEGORIES.fonts,
  ...ASSET_CATEGORIES.media,
  ...WEBGL_MODEL_EXTENSIONS,
  ...WEBGL_TEXTURE_EXTENSIONS,
  ...WEBGL_BINARY_EXTENSIONS,
] as const;

/**
 * Content-types для WebGL ресурсов
 */
export const WEBGL_CONTENT_TYPES = [
  'model/gltf-binary',
  'model/gltf+json',
  'application/octet-stream',
  'image/ktx2',
  'application/wasm',
] as const;

/**
 * Content-types для аудио
 */
export const AUDIO_CONTENT_TYPES = [
  'audio/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/webm',
  'audio/aac',
  'audio/flac',
  'audio/x-wav',
  'audio/wave',
  'audio/m4a',
  'audio/mp4',
] as const;

/**
 * Content-types для видео
 */
export const VIDEO_CONTENT_TYPES = [
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
] as const;

/**
 * Content-types для JSON
 */
export const JSON_CONTENT_TYPES = [
  'application/json',
  'application/ld+json',
  'application/vnd.api+json',
  'text/json',
] as const;

/**
 * Определяет категорию по расширению
 */
export function getAssetCategory(extension: string): AssetCategory {
  const ext = extension.toLowerCase();
  
  for (const [category, extensions] of Object.entries(ASSET_CATEGORIES)) {
    if (extensions.includes(ext)) {
      return category as AssetCategory;
    }
  }
  
  return 'other';
}

/**
 * Проверяет, является ли расширение бинарным
 */
export function isBinaryExtension(extension: string): boolean {
  return BINARY_EXTENSIONS.includes(extension.toLowerCase() as typeof BINARY_EXTENSIONS[number]);
}

/**
 * Проверяет, является ли расширение WebGL-связанным
 */
export function isWebGlExtension(extension: string): boolean {
  const ext = extension.toLowerCase();
  return WEBGL_EXTENSIONS.includes(ext as typeof WEBGL_EXTENSIONS[number]);
}

/**
 * Проверяет, является ли расширение аудио
 */
export function isAudioExtension(extension: string): boolean {
  const ext = extension.toLowerCase();
  return AUDIO_EXTENSIONS.includes(ext as typeof AUDIO_EXTENSIONS[number]);
}

/**
 * Проверяет, является ли расширение видео
 */
export function isVideoExtension(extension: string): boolean {
  const ext = extension.toLowerCase();
  return VIDEO_EXTENSIONS.includes(ext as typeof VIDEO_EXTENSIONS[number]);
}

/**
 * Создаёт glob pattern для route handlers
 */
export function createRoutePattern(): string {
  return `**/*.{${ASSET_EXTENSIONS_WITHOUT_DOT.join(',')}}`;
}
