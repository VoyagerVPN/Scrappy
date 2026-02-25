/**
 * Crawler Configuration Constants
 * 
 * DRY: Centralized configuration for crawling behavior.
 * These constants control scroll strategy, timing, and network waiting behavior.
 * 
 * SOLID:
 * - OCP: Values can be overridden via config interfaces
 */

/**
 * Scroll strategy for lazy resource triggering
 * 
 * Controls how aggressively the crawler scrolls pages to trigger
 * lazy-loaded resources (IntersectionObserver, infinite scroll, WebGL textures).
 */
export const SCROLL_STRATEGY = {
  /** Minimum scroll steps - ensures even short pages get adequate coverage */
  MIN_STEPS: 10,
  
  /** Maximum scroll steps - prevents excessive scrolling on very long pages */
  MAX_STEPS: 30,
  
  /** Timeout for networkidle between scroll steps (ms) */
  NETWORK_TIMEOUT_MS: 2000,
  
  /** Final networkidle timeout after all scrolling (ms) */
  FINAL_NETWORK_TIMEOUT_MS: 5000,
  
  /** Delay before re-scan (top-to-bottom pass) (ms) */
  RESCAN_DELAY_MS: 500,
  
  /** Enable adaptive steps based on page height */
  ADAPTIVE_STEPS: true,
} as const;

/**
 * Network waiting strategy
 * 
 * Controls how the crawler waits for network activity to settle.
 */
export const NETWORK_STRATEGY = {
  /** Default timeout for networkidle (ms) */
  DEFAULT_IDLE_TIMEOUT_MS: 5000,
  
  /** Maximum timeout for networkidle (ms) */
  MAX_IDLE_TIMEOUT_MS: 30000,
  
  /** Small delay for pending fetch/XHR after networkidle (ms) */
  PENDING_DELAY_MS: 1000,
} as const;
