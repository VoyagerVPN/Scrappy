/**
 * HttpClientFactory — фабрика для создания HTTP клиентов
 *
 * Паттерн: Factory Method (GoF)
 * Принцип: Single Responsibility (SOLID)
 *
 * Создаёт HTTP клиенты с нужной конфигурацией:
 * - ImpitHttpClient: TLS fingerprinting, anti-bot evasion
 * - Native fetch: простой fallback
 */

import type { ILogger } from '@core/interfaces/ILogger';

/**
 * Тип браузера для impersonation
 */
export type BrowserType = 'chrome' | 'firefox' | 'chrome131' | 'chrome130' | 'firefox144';

/**
 * Конфигурация HTTP клиента
 */
export interface HttpClientConfig {
  /** Браузер для impersonation */
  browser?: BrowserType;

  /** Включить HTTP/3 (QUIC) */
  http3?: boolean;

  /** Игнорировать TLS ошибки */
  ignoreTlsErrors?: boolean;

  /** Таймаут запроса (ms) */
  timeout?: number;

  /** Максимальное количество редиректов */
  maxRedirects?: number;

  /** Прокси URL */
  proxyUrl?: string;
}

/**
 * Интерфейс HTTP клиента
 *
 * SOLID: Interface Segregation — минимальный набор методов
 */
export interface IHttpClient {
  /**
   * Выполняет GET запрос
   *
   * @param url - URL для запроса
   * @param options - опциональные опции
   * @returns Response объект
   */
  get(url: string, options?: RequestInit): Promise<Response>;

  /**
   * Проверяет доступность клиента
   */
  isAvailable(): Promise<boolean>;

  /**
   * Возвращает имя клиента
   */
  readonly name: string;
}

/**
 * Результат проверки доступности
 */
export interface AvailabilityResult {
  available: boolean;
  clientName: string;
  error?: string;
}

/**
 * HttpClientFactory — создаёт HTTP клиенты
 *
 * SOLID: Open/Closed — можно добавлять новые типы клиентов без изменения
 */
export class HttpClientFactory {
  private impitAvailable: boolean | null = null;

  constructor(private readonly logger: ILogger) {}

  /**
   * Создаёт HTTP клиент по типу
   *
   * @param type - тип клиента ('impit' | 'native' | 'auto')
   * @param config - конфигурация клиента
   * @returns HTTP клиент
   */
  async create(
    type: 'impit' | 'native' | 'auto' = 'auto',
    config: HttpClientConfig = {},
  ): Promise<IHttpClient> {
    if (type === 'native') {
      return this.createNativeClient(config);
    }

    if (type === 'impit') {
      return this.createImpitClient(config);
    }

    // Auto: проверяем доступность impit
    if (this.impitAvailable === null) {
      await this.checkImpitAvailability();
    }

    if (this.impitAvailable) {
      this.logger.info('Using ImpitHttpClient with TLS fingerprinting');
      return this.createImpitClient(config);
    }

    this.logger.info('Using native fetch (Impit not available)');
    return this.createNativeClient(config);
  }

  /**
   * Проверяет доступность Impit
   */
  async checkImpitAvailability(): Promise<AvailabilityResult> {
    try {
      // Проверяем импорт @crawlee/impit-client
      await import('@crawlee/impit-client');
      this.impitAvailable = true;

      this.logger.info('ImpitHttpClient is available');

      return { available: true, clientName: 'impit' };
    } catch (error) {
      this.impitAvailable = false;

      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.warn('ImpitHttpClient not available, using native fetch', {
        error: errorMessage,
      });

      return {
        available: false,
        clientName: 'native',
        error: errorMessage,
      };
    }
  }

  /**
   * Создаёт ImpitHttpClient
   */
  private async createImpitClient(config: HttpClientConfig): Promise<IHttpClient> {
    const { ImpitHttpClient, Browser } = await import('@crawlee/impit-client');

    const browser = this.mapBrowserType(config.browser, Browser);

    // SAFETY: browser типизируется как Browser enum из @crawlee/impit-client
    const client: unknown = new ImpitHttpClient({
      browser: browser as typeof Browser[keyof typeof Browser],
      http3: config.http3 ?? true,
      ignoreTlsErrors: config.ignoreTlsErrors ?? false,
    });

    return new ImpitHttpClientWrapper(client);
  }

  /**
   * Создаёт native fetch клиент
   */
  private createNativeClient(config: HttpClientConfig): IHttpClient {
    return new NativeFetchClient(config);
  }

  /**
   * Маппит тип браузера в Browser enum
   */
  // SAFETY: Browser импортируется динамически из @crawlee/impit-client
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private mapBrowserType(browser?: BrowserType, BrowserEnum?: any): string {
    if (!browser || !BrowserEnum) {
      return BrowserEnum?.Chrome ?? 'Chrome';
    }

    const mapping: Record<BrowserType, string> = {
      'chrome': BrowserEnum.Chrome ?? 'Chrome',
      'firefox': BrowserEnum.Firefox ?? 'Firefox',
      'chrome131': BrowserEnum.Chrome131 ?? 'Chrome131',
      'chrome130': BrowserEnum.Chrome130 ?? 'Chrome130',
      'firefox144': BrowserEnum.Firefox144 ?? 'Firefox144',
    };

    return mapping[browser] ?? BrowserEnum.Chrome ?? 'Chrome';
  }
}

/**
 * Wrapper для ImpitHttpClient
 *
 * Приводит ImpitHttpClient к общему интерфейсу IHttpClient
 */
class ImpitHttpClientWrapper implements IHttpClient {
  readonly name = 'impit';

  constructor(
    private readonly client: unknown,
  ) {}

  async get(url: string, options?: RequestInit): Promise<Response> {
    const client = this.client as { fetch: (url: string, options?: RequestInit) => Promise<Response> };
    return client.fetch(url, options);
  }

  async isAvailable(): Promise<boolean> {
    return true;
  }
}

/**
 * Native fetch клиент
 *
 * Fallback для случаев когда Impit недоступен
 */
class NativeFetchClient implements IHttpClient {
  readonly name = 'native';
  private readonly timeout: number;

  constructor(config: HttpClientConfig) {
    this.timeout = config.timeout ?? 30000;
  }

  async get(url: string, options?: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });

      return response;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async isAvailable(): Promise<boolean> {
    return true;
  }
}
