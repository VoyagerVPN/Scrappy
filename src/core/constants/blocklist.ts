/**
 * Паттерны для блокировки трекеров и рекламы
 */

/**
 * Паттерны трекеров для блокировки
 */
export const TRACKER_PATTERNS = [
  // Аналитика
  '**/google-analytics.com/**',
  '**/googletagmanager.com/**',
  '**/analytics.js',
  '**/gtag.js',
  '**/hotjar.com/**',
  '**/mixpanel.com/**',
  '**/amplitude.com/**',
  
  // Реклама
  '**/doubleclick.net/**',
  '**/googleadservices.com/**',
  '**/googleads.g.doubleclick.net/**',
  '**/ads.js',
  '**/adsystem/**',
  
  // Трекеры
  '**/facebook.com/tr/**',
  '**/connect.facebook.net/**',
  '**/pixel.facebook.com/**',
  '**/ads.twitter.com/**',
  '**/static.ads-twitter.com/**',
  '**/bat.bing.com/**',
  '**/linkedin.com/li/**',
  
  // Social Media APIs (не нужны для офлайн)
  '**/graph.facebook.com/**',
  '**/platform.twitter.com/**',
  '**/syndication.twitter.com/**',
  
  // Отслеживание
  '**/newrelic.com/**',
  '**/nr-data.net/**',
  '**/sentry.io/**',
  '**/datadog.com/**',
  
  // Cookie consent (опционально)
  '**/cookielaw.org/**',
  '**/onetrust.com/**',
  '**/cookiebot.com/**',
] as const;
