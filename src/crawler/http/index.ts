/**
 * HTTP Client Module
 *
 * Паттерн: Factory Method (GoF)
 * Принцип: Single Responsibility (SOLID)
 *
 * Экспортирует фабрику HTTP клиентов и связанные типы.
 */

export { HttpClientFactory } from './HttpClientFactory';

export type {
  HttpClientConfig,
  IHttpClient,
  BrowserType,
  AvailabilityResult,
} from './HttpClientFactory';
