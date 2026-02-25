/**
 * Lazy Resource Trigger
 * 
 * Universal scroll strategy for triggering lazy-loaded resources.
 * Works for: IntersectionObserver, infinite scroll, WebGL textures.
 * 
 * SOLID:
 * - SRP: Only triggers lazy resources via scroll
 * - OCP: Configurable via LazyResourceConfig
 * 
 * DRY: Uses shared SCROLL_STRATEGY constants
 * 
 * Pattern: Follows SmartWait.ts patterns for graceful degradation and logging
 */

import type { Page } from 'playwright';
import type { ILogger } from '@core/interfaces/ILogger';
import { SCROLL_STRATEGY } from '@core/constants';

/**
 * Configuration for lazy resource triggering
 */
export interface LazyResourceConfig {
  /** Minimum scroll steps (default: from SCROLL_STRATEGY) */
  minSteps?: number;
  
  /** Maximum scroll steps (default: from SCROLL_STRATEGY) */
  maxSteps?: number;
  
  /** Network timeout between steps in ms */
  networkTimeoutMs?: number;
  
  /** Final network timeout after all scrolling */
  finalNetworkTimeoutMs?: number;
  
  /** Delay before re-scan in ms */
  rescanDelayMs?: number;
}

const DEFAULT_CONFIG: Required<LazyResourceConfig> = {
  minSteps: SCROLL_STRATEGY.MIN_STEPS,
  maxSteps: SCROLL_STRATEGY.MAX_STEPS,
  networkTimeoutMs: SCROLL_STRATEGY.NETWORK_TIMEOUT_MS,
  finalNetworkTimeoutMs: SCROLL_STRATEGY.FINAL_NETWORK_TIMEOUT_MS,
  rescanDelayMs: SCROLL_STRATEGY.RESCAN_DELAY_MS,
};

/**
 * Page dimensions returned by getPageDimensions
 */
interface PageDimensions {
  scrollHeight: number;
  viewportHeight: number;
}

/**
 * Triggers lazy-loaded resources via aggressive scrolling
 * 
 * Algorithm:
 * 1. Calculate adaptive steps based on page height
 * 2. Scroll with networkidle waits between steps
 * 3. Final scroll to bottom + networkidle
 * 4. Re-scan: scroll top -> bottom + networkidle
 * 5. Final networkidle wait
 * 
 * This ensures all lazy-loaded resources are triggered:
 * - IntersectionObserver-based lazy loading
 * - Infinite scroll content
 * - WebGL textures loaded on scroll
 * - Dynamic content from scroll-triggered animations
 */
export async function triggerLazyResources(
  page: Page,
  config?: LazyResourceConfig,
  logger?: ILogger,
): Promise<void> {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  
  logger?.info('Starting aggressive scroll strategy');
  
  try {
    // 1. Get page dimensions
    const { scrollHeight, viewportHeight } = await getPageDimensions(page);
    
    logger?.info('Page dimensions', { scrollHeight, viewportHeight });
    
    // 2. Calculate adaptive steps
    const steps = calculateAdaptiveSteps(
      scrollHeight,
      viewportHeight,
      cfg.minSteps,
      cfg.maxSteps,
    );
    
    logger?.info('Adaptive scroll steps calculated', { steps });
    
    // 3. Scroll with networkidle waits
    await scrollWithNetworkWaits(page, steps, scrollHeight, cfg.networkTimeoutMs, logger);
    
    // 4. Final scroll to absolute bottom
    await scrollToBottom(page, cfg.networkTimeoutMs, logger);
    
    // 5. Re-scan: top -> bottom (triggers dynamic content loaded during first pass)
    await rescanTopToBottom(page, cfg.rescanDelayMs, cfg.networkTimeoutMs, logger);
    
    // 6. Final networkidle wait
    await waitForNetworkOrTimeout(page, cfg.finalNetworkTimeoutMs, logger);
    
    logger?.info('Aggressive scroll strategy complete');
    
  } catch (error) {
    // Graceful degradation - log but don't throw
    // This matches SmartWait.ts error handling pattern
    logger?.warn('Scroll strategy error', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

// --- Helper Functions ---

/**
 * Gets accurate page dimensions
 * 
 * Uses multiple properties to handle different page layouts:
 * - body.scrollHeight: Standard document height
 * - documentElement.scrollHeight: Full document including margins
 * - offsetHeight: Actual rendered height
 */
async function getPageDimensions(page: Page): Promise<PageDimensions> {
  return page.evaluate(() => ({
    scrollHeight: Math.max(
      document.body.scrollHeight,
      document.documentElement.scrollHeight,
      document.body.offsetHeight,
      document.documentElement.offsetHeight,
    ),
    viewportHeight: window.innerHeight,
  }));
}

/**
 * Calculates optimal number of scroll steps based on page height
 * 
 * More steps for longer pages ensures all lazy resources are triggered.
 * Fewer steps for shorter pages avoids unnecessary waiting.
 */
function calculateAdaptiveSteps(
  scrollHeight: number,
  viewportHeight: number,
  minSteps: number,
  maxSteps: number,
): number {
  // Height ratio determines how many viewport-heights fit in the page
  const heightRatio = scrollHeight / viewportHeight;
  
  // Clamp between min and max
  return Math.min(maxSteps, Math.max(minSteps, Math.ceil(heightRatio)));
}

/**
 * Scrolls through page with networkidle waits between steps
 * 
 * Each step:
 * 1. Scrolls to next position
 * 2. Waits for networkidle (or timeout)
 * 3. Logs progress every 5 steps
 */
async function scrollWithNetworkWaits(
  page: Page,
  steps: number,
  scrollHeight: number,
  networkTimeout: number,
  logger?: ILogger,
): Promise<void> {
  for (let i = 1; i <= steps; i++) {
    const progress = i / steps;
    const scrollY = Math.floor(scrollHeight * progress);
    
    // Scroll to position (instant, no smooth scrolling)
    await page.evaluate((y) => {
      window.scrollTo({ top: y, behavior: 'instant' });
    }, scrollY);
    
    // Wait for network to settle
    await waitForNetworkOrTimeout(page, networkTimeout, logger);
    
    // Log progress every 5 steps or at the end
    if (i % 5 === 0 || i === steps) {
      logger?.info('Scroll progress', {
        step: i,
        total: steps,
        progress: `${Math.round(progress * 100)}%`,
      });
    }
  }
}

/**
 * Scrolls to the absolute bottom of the page
 * 
 * This is critical for triggering:
 * - Footer lazy-loaded content
 * - "Load more" buttons
 * - Bottom-anchored infinite scroll
 */
async function scrollToBottom(
  page: Page,
  networkTimeout: number,
  logger?: ILogger,
): Promise<void> {
  await page.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight);
  });
  
  await waitForNetworkOrTimeout(page, networkTimeout, logger);
  logger?.info('Scrolled to bottom');
}

/**
 * Re-scans page from top to bottom
 * 
 * After the first scroll pass, some resources may have been loaded
 * that trigger additional lazy loading. This second pass catches them.
 * 
 * Example: A project thumbnail loads, which triggers loading of
 * project details that were hidden.
 */
async function rescanTopToBottom(
  page: Page,
  rescanDelay: number,
  networkTimeout: number,
  logger?: ILogger,
): Promise<void> {
  // Scroll to top
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(rescanDelay);
  
  // Scroll back to bottom
  await page.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight);
  });
  
  await waitForNetworkOrTimeout(page, networkTimeout, logger);
  logger?.info('Re-scan complete');
}

/**
 * Waits for networkidle or timeout
 * 
 * Graceful degradation pattern from SmartWait.ts:
 * - If networkidle is reached: great, resources are loaded
 * - If timeout: continue anyway, some sites never reach idle
 * 
 * This is expected for:
 * - SPA sites with constant background activity
 * - Sites with WebSocket connections
 * - Animated WebGL sites
 */
async function waitForNetworkOrTimeout(
  page: Page,
  timeout: number,
  logger?: ILogger,
): Promise<void> {
  try {
    await page.waitForLoadState('networkidle', { timeout });
  } catch {
    // Graceful degradation - expected for animated/SPA sites
    logger?.info('Network still active, continuing');
  }
}
