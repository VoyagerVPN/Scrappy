/**
 * Content Type Detector
 * 
 * SOLID: Single Responsibility Principle (SRP)
 * Определяет тип контента по content-type header.
 * 
 * Вынесено из ResourceInterceptor.ts для уменьшения God Score.
 */

import {
  WEBGL_CONTENT_TYPES,
  AUDIO_CONTENT_TYPES,
  VIDEO_CONTENT_TYPES,
  JSON_CONTENT_TYPES,
} from '@core/constants';

/**
 * Проверяет, является ли content-type WebGL-связанным
 * 
 * WebGL типы:
 * - model/gltf-binary (.glb)
 * - model/gltf+json (.gltf)
 * - application/octet-stream (.bin)
 * - image/ktx2 (текстуры)
 * - image/vnd-ms.dds (DirectX текстуры)
 */
export function isWebGlContentType(contentType: string): boolean {
  const lower = contentType.toLowerCase();
  return WEBGL_CONTENT_TYPES.some(type => lower.includes(type));
}

/**
 * Проверяет, является ли content-type audio
 * 
 * Audio типы:
 * - audio/mpeg, audio/mp3
 * - audio/wav, audio/wave
 * - audio/ogg, audio/webm
 * - audio/aac, audio/flac
 */
export function isAudioContentType(contentType: string): boolean {
  const lower = contentType.toLowerCase();
  return AUDIO_CONTENT_TYPES.some(type => lower.includes(type)) ||
         lower.startsWith('audio/');
}

/**
 * Проверяет, является ли content-type video
 * 
 * Video типы:
 * - video/mp4, video/webm
 * - video/ogg, video/quicktime
 */
export function isVideoContentType(contentType: string): boolean {
  const lower = contentType.toLowerCase();
  return VIDEO_CONTENT_TYPES.some(type => lower.includes(type)) ||
         lower.startsWith('video/');
}

/**
 * Проверяет, является ли content-type JSON
 * 
 * JSON типы:
 * - application/json
 * - application/ld+json
 * - application/vnd.api+json
 * - text/json
 */
export function isJsonContentType(contentType: string): boolean {
  const lower = contentType.toLowerCase();
  return JSON_CONTENT_TYPES.some(type => lower.includes(type));
}

/**
 * Определяет категорию контента по content-type
 */
export type ContentCategory = 'webgl' | 'audio' | 'video' | 'json' | 'other';

/**
 * Определяет категорию контента
 * 
 * @returns категория контента для обработки
 */
export function detectContentCategory(contentType: string): ContentCategory {
  if (isWebGlContentType(contentType)) return 'webgl';
  if (isAudioContentType(contentType)) return 'audio';
  if (isVideoContentType(contentType)) return 'video';
  if (isJsonContentType(contentType)) return 'json';
  return 'other';
}
