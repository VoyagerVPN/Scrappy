/**
 * Сервис безопасности
 * 
 * Защита от SSRF и других угроз.
 */

import type { SecurityConfig } from '@core/types/config.types';

/**
 * Приватные IP диапазоны
 */
const PRIVATE_IP_RANGES = [
  /^10\./,
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
  /^192\.168\./,
  /^127\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
] as const;

/**
 * Сервис безопасности
 */
export class SecurityService {
  private readonly config: SecurityConfig;

  constructor(config: SecurityConfig) {
    this.config = config;
  }

  /**
   * Проверяет, разрешён ли URL
   */
  isUrlAllowed(url: string): boolean {
    try {
      const urlObj = new URL(url);
      
      // Проверка протокола
      if (!this.config.allowedProtocols.includes(urlObj.protocol)) {
        return false;
      }
      
      // Проверка приватных IP
      if (this.config.blockPrivateIPs && this.isPrivateIP(urlObj.hostname)) {
        return false;
      }
      
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Проверяет, является ли hostname приватным IP
   */
  isPrivateIP(hostname: string): boolean {
    // Проверяем IPv6 loopback
    if (hostname === '::1' || hostname === 'localhost') {
      return true;
    }
    
    // Проверяем IPv4 диапазоны
    return PRIVATE_IP_RANGES.some((range) => range.test(hostname));
  }
}
