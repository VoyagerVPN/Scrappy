/**
 * Domain Rate Limiter
 * 
 * Per-domain rate limiting для предотвращения 429 (Too Many Requests) ошибок.
 * Каждый домен получает свой независимый лимитер.
 * 
 * SOLID:
 * - SRP: Только per-domain rate limiting
 * - OCP: Настраиваемый через constructor
 */

import pLimit from 'p-limit';

/**
 * Domain Rate Limiter — per-domain throttling
 */
export class DomainRateLimiter {
  private readonly limiters = new Map<string, ReturnType<typeof pLimit>>();
  private readonly maxPerDomain: number;

  /**
   * @param maxPerDomain Максимальное количество параллельных запросов на домен
   */
  constructor(maxPerDomain: number = 10) {
    this.maxPerDomain = maxPerDomain;
  }

  /**
   * Выполняет функцию с rate limiting для указанного URL
   * 
   * @param url URL запроса (домен извлекается автоматически)
   * @param fn Функция для выполнения
   * @returns Результат функции
   */
  async run<T>(url: string, fn: () => Promise<T>): Promise<T> {
    const domain = this.extractDomain(url);
    const limiter = this.getLimiter(domain);
    return limiter(fn);
  }

  /**
   * Извлекает домен из URL
   */
  private extractDomain(url: string): string {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname;
    } catch {
      // Если URL невалидный, используем весь URL как ключ
      return url;
    }
  }

  /**
   * Получает или создаёт limiter для домена
   */
  private getLimiter(domain: string): ReturnType<typeof pLimit> {
    let limiter = this.limiters.get(domain);
    
    if (!limiter) {
      limiter = pLimit(this.maxPerDomain);
      this.limiters.set(domain, limiter);
    }
    
    return limiter;
  }

  /**
   * Возвращает количество активных доменов
   */
  get activeDomains(): number {
    return this.limiters.size;
  }

  /**
   * Возвращает статус для всех доменов
   */
  getStatus(): Map<string, { active: number; pending: number }> {
    const status = new Map<string, { active: number; pending: number }>();
    
    for (const [domain, limiter] of this.limiters) {
      status.set(domain, {
        active: limiter.activeCount,
        pending: limiter.pendingCount,
      });
    }
    
    return status;
  }

  /**
   * Очищает все очереди (для graceful shutdown)
   */
  clearAll(): void {
    for (const limiter of this.limiters.values()) {
      limiter.clearQueue();
    }
    this.limiters.clear();
  }
}
