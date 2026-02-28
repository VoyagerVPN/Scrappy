/**
 * CSS Rewriters Module
 *
 * Pattern: Strategy (GoF)
 *
 * Экспортирует интерфейсы и реализации для CSS реврайтеров.
 */

// Интерфейсы
export type {
  ICssRewriter,
  ICssRewriterFactory,
  CssRewriteResult,
  CssRewriteOptions,
  CssRewriterType,
  CssRewriterDependencies,
} from './ICssRewriter';

// Реализации
export { LightningCssRewriter } from './LightningCssRewriter';
export { PostCssRewriter } from './PostCssRewriter';
export { CssRewriterFactory, createCssRewriterFactory } from './CssRewriterFactory';
