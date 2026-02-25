/**
 * Whitelist CDN доменов
 * 
 * Домены, с которых разрешено скачивать ассеты для автономности.
 */

export const CDN_WHITELIST = [
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdn.jsdelivr.net',
  'unpkg.com',
  'cdnjs.cloudflare.com',
  'stackpath.bootstrapcdn.com',
  'maxcdn.bootstrapcdn.com',
] as const;

/**
 * Проверяет, находится ли домен в whitelist
 */
export function isCdnWhitelisted(hostname: string): boolean {
  return CDN_WHITELIST.some((cdn) => hostname.includes(cdn));
}
