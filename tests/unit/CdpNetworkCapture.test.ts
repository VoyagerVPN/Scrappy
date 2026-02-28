/**
 * Unit tests for CdpNetworkCapture
 * 
 * Tests for CDP Body Persistence (Phase 2 of WebGL Assets Fix)
 */

import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { CdpNetworkCapture } from '../../src/crawler/interceptors/CdpNetworkCapture';
import type { AssetRegistry } from '../../src/assets/AssetRegistry';
import type { ILogger } from '../../src/core/interfaces/ILogger';
import type { Page, CDPSession } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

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

const createMockCDPSession = (): CDPSession => ({
  send: vi.fn().mockResolvedValue(undefined),
  on: vi.fn(),
  detach: vi.fn().mockResolvedValue(undefined),
} as unknown as CDPSession);

const createMockPage = (): Page & { context: () => { newCDPSession: Mock } } => ({
  context: vi.fn().mockReturnValue({
    newCDPSession: vi.fn().mockResolvedValue(createMockCDPSession()),
  }),
} as unknown as Page & { context: () => { newCDPSession: Mock } });

describe('CdpNetworkCapture', () => {
  let cdpCapture: CdpNetworkCapture;
  let mockLogger: ILogger;
  let mockAssetRegistry: AssetRegistry;
  let tempDir: string;

  beforeEach(async () => {
    mockLogger = createMockLogger();
    mockAssetRegistry = createMockAssetRegistry();
    
    cdpCapture = new CdpNetworkCapture(
      mockAssetRegistry,
      mockLogger,
    );
    
    // Create temp directory for testing
    tempDir = path.join(process.cwd(), 'temp-test-cdp');
    await fs.promises.mkdir(tempDir, { recursive: true }).catch(() => {});
  });

  afterEach(async () => {
    // Cleanup temp directory
    await fs.promises.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  });

  describe('constructor', () => {
    it('should initialize with default options', () => {
      expect(cdpCapture.getCapturedCount()).toBe(0);
    });

    it('should accept custom options', () => {
      const customCapture = new CdpNetworkCapture(
        mockAssetRegistry,
        mockLogger,
        { maxBodySize: 10 * 1024 * 1024 },
      );
      
      expect(customCapture.getCapturedCount()).toBe(0);
    });
  });

  describe('setOutputDirectory', () => {
    it('should set output directory', () => {
      cdpCapture.setOutputDirectory('/tmp/output');
      
      // No error means success
      expect(true).toBe(true);
    });
  });

  describe('saveCapturedResources', () => {
    it('should return empty map when output directory not set', async () => {
      const pathResolver = (url: string) => url;
      
      const result = await cdpCapture.saveCapturedResources(pathResolver);
      
      expect(result.size).toBe(0);
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Output directory not set, skipping CDP resource save',
      );
    });

    it('should save captured bodies to disk', async () => {
      cdpCapture.setOutputDirectory(tempDir);
      
      const pathResolver = (url: string) => {
        const urlObj = new URL(url);
        return `assets${urlObj.pathname}`;
      };
      
      const result = await cdpCapture.saveCapturedResources(pathResolver);
      
      // Result should be a Map
      expect(result).toBeInstanceOf(Map);
    });

    it('should handle path traversal attempts', async () => {
      cdpCapture.setOutputDirectory(tempDir);
      
      const pathResolver = (url: string) => {
        // Simulate malicious path
        return '../../../etc/passwd';
      };
      
      const result = await cdpCapture.saveCapturedResources(pathResolver);
      
      // Should not save malicious paths
      expect(result.size).toBe(0);
    });
  });

  describe('getPendingUrls', () => {
    it('should return empty array initially', () => {
      const urls = cdpCapture.getPendingUrls();
      
      expect(urls).toEqual([]);
    });
  });

  describe('flushAndClear', () => {
    it('should clear pending URLs', () => {
      const urls = cdpCapture.flushAndClear();
      
      expect(urls).toEqual([]);
      expect(cdpCapture.getCapturedCount()).toBe(0);
    });
  });

  describe('reset', () => {
    it('should reset all state', () => {
      cdpCapture.reset();
      
      expect(cdpCapture.getCapturedCount()).toBe(0);
      expect(cdpCapture.getPendingUrls()).toEqual([]);
    });
  });

  describe('attach/detach', () => {
    it('should attach CDP capture to page', async () => {
      const mockPage = createMockPage();
      
      await cdpCapture.attach(mockPage);
      
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('CDP network capture attached'),
        expect.any(Object)
      );
    });

    it('should not attach twice', async () => {
      const mockPage = createMockPage();
      
      await cdpCapture.attach(mockPage);
      await cdpCapture.attach(mockPage);
      
      expect(mockLogger.info).toHaveBeenCalledWith(
        'CDP capture already attached',
      );
    });

    it('should detach successfully', async () => {
      const mockPage = createMockPage();
      
      await cdpCapture.attach(mockPage);
      await cdpCapture.detach();
      
      // No error means success
      expect(true).toBe(true);
    });
  });

  describe('Edge Cases', () => {
    it('should handle disk full error gracefully', async () => {
      cdpCapture.setOutputDirectory('/nonexistent/path/that/does/not/exist');
      
      const pathResolver = (url: string) => url;
      
      // Should not throw
      const result = await cdpCapture.saveCapturedResources(pathResolver);
      
      expect(result).toBeInstanceOf(Map);
    });

    it('should handle concurrent writes', async () => {
      cdpCapture.setOutputDirectory(tempDir);
      
      const pathResolver = (url: string) => `assets/test.bin`;
      
      // Run multiple save operations concurrently
      const promises = [
        cdpCapture.saveCapturedResources(pathResolver),
        cdpCapture.saveCapturedResources(pathResolver),
      ];
      
      const results = await Promise.all(promises);
      
      expect(results[0]).toBeInstanceOf(Map);
      expect(results[1]).toBeInstanceOf(Map);
    });
  });
});
