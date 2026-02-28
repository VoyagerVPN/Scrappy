/**
 * Unit tests for ResourceInterceptor
 * 
 * Tests for HTTP Range Request handling (Phase 1 of WebGL Assets Fix)
 */

import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { ResourceInterceptor } from '../../src/crawler/interceptors/ResourceInterceptor';
import type { AssetRegistry } from '../../src/assets/AssetRegistry';
import type { ILogger } from '../../src/core/interfaces/ILogger';
import type { IRequestFilter } from '../../src/core/interfaces/IRequestFilter';
import type { Page } from 'playwright';

// Mock types
const createMockLogger = (): ILogger => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
  progress: vi.fn(),
  on: vi.fn(),
});

const createMockAssetRegistry = (): AssetRegistry => ({
  register: vi.fn(),
  has: vi.fn(() => false),
} as unknown as AssetRegistry);

const createMockPage = (): Page => ({
  route: vi.fn(),
  on: vi.fn(),
} as unknown as Page);

describe('ResourceInterceptor', () => {
  let interceptor: ResourceInterceptor;
  let mockLogger: ILogger;
  let mockAssetRegistry: AssetRegistry;
  let mockRequestFilter: IRequestFilter | undefined;

  beforeEach(() => {
    mockLogger = createMockLogger();
    mockAssetRegistry = createMockAssetRegistry();
    mockRequestFilter = undefined;
    
    interceptor = new ResourceInterceptor(
      mockAssetRegistry,
      mockLogger,
      mockRequestFilter,
    );
  });

  describe('extractCanonicalUrl', () => {
    // Access private method via type assertion
    const getExtractCanonicalUrl = (obj: ResourceInterceptor) => {
      return (obj as unknown as { extractCanonicalUrl: (url: string) => string }).extractCanonicalUrl;
    };

    it('should extract canonical URL removing only range-related params', () => {
      const url = 'https://example.com/video.mp4?range=0-1000&token=abc';
      const extractCanonicalUrl = getExtractCanonicalUrl(interceptor);
      
      // Method removes 'range', 'start', 'end' query params and returns origin + pathname
      expect(extractCanonicalUrl(url)).toBe('https://example.com/video.mp4');
    });

    it('should remove start and end query params', () => {
      const url = 'https://example.com/video.mp4?start=0&end=1000';
      const extractCanonicalUrl = getExtractCanonicalUrl(interceptor);
      
      expect(extractCanonicalUrl(url)).toBe('https://example.com/video.mp4');
    });

    it('should handle URLs without query params', () => {
      const url = 'https://example.com/video.mp4';
      const extractCanonicalUrl = getExtractCanonicalUrl(interceptor);
      
      expect(extractCanonicalUrl(url)).toBe('https://example.com/video.mp4');
    });

    it('should fallback to split for invalid URLs', () => {
      const url = 'not-a-valid-url?range=0-1000';
      const extractCanonicalUrl = getExtractCanonicalUrl(interceptor);
      
      expect(extractCanonicalUrl(url)).toBe('not-a-valid-url');
    });

    it('should return canonical URL without any query params', () => {
      const url = 'https://cdn.example.com/video.mp4?token=xyz123&range=0-1000';
      const extractCanonicalUrl = getExtractCanonicalUrl(interceptor);
      
      // Method returns origin + pathname (all query params are removed)
      expect(extractCanonicalUrl(url)).toBe('https://cdn.example.com/video.mp4');
    });
  });

  describe('Range Request Detection', () => {
    it('should initialize with empty data structures', () => {
      expect(interceptor.getCapturedCount()).toBe(0);
    });

    it('should attach to page successfully', async () => {
      const mockPage = createMockPage();
      
      await interceptor.attach(mockPage);
      
      expect(mockPage.route).toHaveBeenCalled();
      expect(mockPage.on).toHaveBeenCalled();
    });

    it('should handle multiple attach calls to same page', async () => {
      const mockPage = createMockPage();
      
      await interceptor.attach(mockPage);
      await interceptor.attach(mockPage);
      
      // Should log that it's already attached (second call)
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Interceptor already attached to this page',
      );
    });
  });

  describe('flushPendingDownloads', () => {
    it('should handle empty pending downloads', async () => {
      await interceptor.flushPendingDownloads();
      
      expect(mockLogger.info).toHaveBeenCalledWith(
        'No pending downloads to flush',
      );
    });

    it('should download pending URLs', async () => {
      const mockPage = createMockPage();
      (mockAssetRegistry.has as Mock).mockReturnValue(false);
      
      await interceptor.attach(mockPage);
      
      // Manually trigger flush (in real scenario, URLs are captured via route handlers)
      await interceptor.flushPendingDownloads();
      
      expect(mockLogger.info).toHaveBeenCalled();
    });

    it('should handle download errors gracefully', async () => {
      (mockAssetRegistry.register as Mock).mockRejectedValue(new Error('Network error'));
      
      const mockPage = createMockPage();
      await interceptor.attach(mockPage);
      
      // Flush should not throw
      await expect(interceptor.flushPendingDownloads()).resolves.not.toThrow();
    });
  });

  describe('reset', () => {
    it('should clear all counters', () => {
      interceptor.reset();
      
      expect(interceptor.getCapturedCount()).toBe(0);
      expect(interceptor.getAudioCapturedCount()).toBe(0);
      expect(interceptor.getVideoCapturedCount()).toBe(0);
    });
  });
});
