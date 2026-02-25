# Web Scraping/Archiving Solutions Research

## Executive Summary

This research covers existing web archiving tools and their approaches to handling dynamic content, resource capture, offline playback, and SPA challenges. Key findings focus on practical TypeScript/JavaScript implementations following SOLID principles.

---

## 1. Dynamic Asset Loading

### 1.1 SingleFile (Browser Extension)

**Architecture**: Multi-layered content script system
- **Frame scripts**: Run at `document_start` across all frames
- **Core scripts**: Handle page capture logic in main window
- **Background page**: Manages background operations
- **Web-accessible resources**: Cross-origin frame communication

**Dynamic Asset Handling**:
```typescript
// Custom fetch implementation for bypassing CORS
await singlefile.init({
  fetch: async (url: string, headers?: Headers) => {
    return {
      status: number,
      headers: Map<string, string>,
      arrayBuffer: () => Promise<ArrayBuffer>
    }
  }
});

// Core capture API
const { content, title, filename } = await singlefile.getPageData({
  removeHiddenElements: true,
  removeUnusedStyles: true,
  blockScripts: true,
  blockVideos: true,
  compressCSS: true,
  loadDeferredImages: true
});
```

**Key Approaches**:
- Custom fetch implementations for CORS bypass
- Configurable resource blocking (scripts, videos, etc.)
- Deferred image loading support
- Script execution order management

**Limitations**:
- Cannot capture content from XHR/fetch calls that haven't completed
- WebSocket data not captured
- Service Workers not supported

### 1.2 Monolith (CLI Tool - Rust)

**Architecture**: Command-line utility bundling complete web pages

**Asset Handling**:
- Embeds CSS, images, and JavaScript as data URLs
- Handles fonts and binary resources
- Dynamic content support through configuration options

**Key Features**:
- Single HTML5 document output
- Complete offline rendering
- Cross-platform (Cargo, Docker, package managers)

**Approach**:
```
monolith https://example.com > archived.html
```

### 1.3 pywb (Python Web Archiving Toolkit)

**Architecture**: Three independent components
- **Warcserver**: Serves WARC records from files/remote/live web
- **Recorder**: Captures web content into WARC files
- **Rewriter**: Handles content rewriting with pluggable system

**Dynamic Content Handling**:
```python
# Improved Client-Side Rewriting (wombat.js)
# Handles modern JavaScript-heavy content
# Flexible pluggable rewriters for different content types
```

**Features**:
- HTTP/S Proxy Mode with customizable certificates
- Client-Side Rewriting System (wombat.js)
- Extensible for different content types

### 1.4 HTTrack (Classic Crawler)

**Limitations**:
- Lacks full JavaScript engine
- Cannot execute dynamic JavaScript code
- Struggles with onClick handlers and API requests

**Workarounds**:
```
# URL Pattern Filters
+*.css +*.js -*.gif +*[<100]

# Enable "Parse JS Files" option
# Manual URL identification for dynamic content
```

### 1.5 Web Audio API & Media Capture

**AudioContext Capture Approach**:
```typescript
// Standard MediaStream Recording approach
const audioContext = new AudioContext();
const destination = audioContext.createMediaStreamDestination();

// Connect audio sources to destination
audioSource.connect(destination);

// Record using MediaRecorder
const mediaRecorder = new MediaRecorder(destination.stream, {
  mimeType: 'audio/webm;codecs=opus'
});

const chunks: Blob[] = [];
mediaRecorder.ondataavailable = (event) => {
  if (event.data.size > 0) {
    chunks.push(event.data);
  }
};

// Start recording with timeslice for incremental capture
mediaRecorder.start(1000); // 1-second intervals

// On stop, create Blob URL or Data URL
mediaRecorder.onstop = () => {
  const blob = new Blob(chunks, { type: 'audio/webm' });
  const blobUrl = URL.createObjectURL(blob);
  
  // Convert to data URL for archiving
  const reader = new FileReader();
  reader.onloadend = () => {
    const dataUrl = reader.result; // data:audio/webm;base64,...
  };
  reader.readAsDataURL(blob);
};
```

**Blob/Data URL Handling**:
```typescript
// Blob URL to Data URL conversion
async function blobToDataUrl(blobUrl: string): Promise<string> {
  const response = await fetch(blobUrl);
  const blob = await response.blob();
  
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
```

### 1.6 WebSocket Handling

**Current Limitations**:
- WebSocket traffic is dynamic and client-side
- Sessions may not replay identically
- Most tools do not capture WebSocket data

**Approaches**:
- Hook-based tracking for session recording
- Message capture and sanitization
- Limited replay capabilities

---

## 2. Resource Capture Strategies

### 2.1 Playwright Network Interception

**High-Level Route API** (Recommended):
```typescript
// Monitor all requests
page.on('request', request => {
  console.log(request.method(), request.url());
});

page.on('response', response => {
  console.log(response.status(), response.url());
});

// Intercept and modify
await page.route('**/api/**', async route => {
  const request = route.request();
  
  // Log request details
  console.log('Intercepted:', request.method(), request.url());
  console.log('Post data:', request.postData());
  
  // Continue with modifications
  await route.continue({
    headers: {
      ...request.headers(),
      'Custom-Header': 'value'
    }
  });
});

// Mock responses
await page.route('**/api/data', async route => {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ data: 'mocked' })
  });
});

// Block resources
await page.route('**/*.{png,jpg,gif}', route => route.abort());
```

**Best Practices**:
1. Intercept specific routes, not broad wildcards
2. Register routes before triggering requests
3. Use `route.fulfill()` for mocks, `route.continue()` for modifications
4. Keep mocked responses aligned with real API structure
5. Store mock payloads in external JSON fixtures
6. Assert request headers and payloads, not just responses
7. Scope routes per-test to avoid leakage

### 2.2 CDP (Chrome DevTools Protocol)

**Network Domain**:
```typescript
const client = await page.context().newCDPSession(page);

// Enable network tracking
await client.send('Network.enable');

// Listen to all network events
client.on('Network.requestWillBeSent', (params) => {
  console.log('Request:', params.request.url);
  console.log('Method:', params.request.method);
  console.log('Headers:', params.request.headers);
});

client.on('Network.responseReceived', (params) => {
  console.log('Response:', params.response.url);
  console.log('Status:', params.response.status);
});

client.on('Network.loadingFinished', async (params) => {
  // Get response body
  const body = await client.send('Network.getResponseBody', {
    requestId: params.requestId
  });
  console.log('Body:', body.body);
});

// Set extra headers
await client.send('Network.setExtraHTTPHeaders', {
  headers: { 'X-Custom': 'value' }
});
```

**Fetch Domain** (Request Interception):
```typescript
// Enable Fetch domain for interception
await client.send('Fetch.enable', {
  patterns: [
    {
      urlPattern: '*',
      requestStage: 'Request'
    },
    {
      urlPattern: '*',
      requestStage: 'Response'
    }
  ]
});

// Handle intercepted requests
client.on('Fetch.requestPaused', async (event) => {
  const { requestId, request, resourceType } = event;
  
  console.log('Paused:', request.url, resourceType);
  
  // Modify request
  await client.send('Fetch.continueRequest', {
    requestId,
    headers: [
      ...Object.entries(request.headers).map(([name, value]) => ({
        name, value
      })),
      { name: 'X-Intercepted', value: 'true' }
    ]
  });
  
  // Or fulfill with custom response
  // await client.send('Fetch.fulfillRequest', {
  //   requestId,
  //   responseCode: 200,
  //   body: btoa('Custom response')
  // });
});
```

### 2.3 Request vs Response Interception

**Request Interception**:
- Use when you need to modify headers, URLs, or POST data
- More efficient for blocking resources early
- Good for authentication injection

**Response Interception**:
- Use when you need to capture or modify response bodies
- Requires `requestStage: 'Response'` in Fetch.enable
- More overhead as response is buffered

**Practical Pattern**:
```typescript
class NetworkCapture {
  private client: CDPSession;
  private resources: Map<string, Resource> = new Map();
  
  async initialize(page: Page) {
    this.client = await page.context().newCDPSession(page);
    
    await this.client.send('Network.enable');
    await this.client.send('Fetch.enable', {
      patterns: [
        { urlPattern: '*', requestStage: 'Response' }
      ]
    });
    
    this.client.on('Fetch.requestPaused', this.handleRequest.bind(this));
    this.client.on('Network.responseReceived', this.handleResponse.bind(this));
  }
  
  private async handleRequest(event: any) {
    const { requestId, request } = event;
    
    // Get response body before continuing
    const response = await this.client.send('Fetch.getResponseBody', {
      requestId
    });
    
    // Store resource
    this.resources.set(request.url, {
      url: request.url,
      body: response.body,
      base64Encoded: response.base64Encoded,
      headers: event.responseHeaders
    });
    
    // Continue request
    await this.client.send('Fetch.continueRequest', { requestId });
  }
  
  private handleResponse(event: any) {
    const { requestId, response } = event;
    console.log(`Captured: ${response.url} (${response.status})`);
  }
  
  getResources(): Resource[] {
    return Array.from(this.resources.values());
  }
}
```

### 2.4 Manifest V3 WebRequest API

**Non-Blocking Observation**:
```typescript
// manifest.json
{
  "permissions": ["webRequest", "activeTab"],
  "host_permissions": ["<all_urls>"],
  "background": {
    "service_worker": "background.js"
  }
}

// background.js
chrome.webRequest.onBeforeSendHeaders.addListener(
  (details) => {
    console.log('Request:', details.url);
    console.log('Headers:', details.requestHeaders);
  },
  { urls: ['<all_urls>'] },
  ['requestHeaders']
);

chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    console.log('Response:', details.url);
    console.log('Status:', details.statusCode);
  },
  { urls: ['<all_urls>'] },
  ['responseHeaders']
);
```

**Blocking Requests** (Declarative Net Request):
```typescript
// manifest.json
{
  "permissions": ["declarativeNetRequest"],
  "declarative_net_request": {
    "rule_resources": [{
      "id": "ruleset_1",
      "enabled": true,
      "path": "rules.json"
    }]
  }
}

// rules.json
[{
  "id": 1,
  "priority": 1,
  "action": { "type": "block" },
  "condition": {
    "urlFilter": "*.ads.*",
    "resourceTypes": ["image", "script"]
  }
}]
```

---

## 3. Offline Playback Solutions

### 3.1 SingleFile Approach

**Complete Offline Playback**:
```typescript
// How SingleFile achieves offline playback
async function createOfflinePage(document: Document): Promise<string> {
  // 1. Serialize current DOM state
  const html = document.documentElement.outerHTML;
  
  // 2. Inline all resources as data URLs
  const images = document.querySelectorAll('img[src]');
  for (const img of images) {
    const response = await fetch(img.src);
    const blob = await response.blob();
    const dataUrl = await blobToDataUrl(blob);
    img.src = dataUrl;
  }
  
  // 3. Inline CSS
  const styles = document.querySelectorAll('link[rel="stylesheet"]');
  for (const link of styles) {
    const response = await fetch(link.href);
    const css = await response.text();
    const style = document.createElement('style');
    style.textContent = css;
    link.replaceWith(style);
  }
  
  // 4. Remove scripts to prevent changes
  document.querySelectorAll('script').forEach(s => s.remove());
  
  // 5. Add metadata
  const meta = document.createElement('meta');
  meta.setAttribute('data-singlefile', new Date().toISOString());
  document.head.appendChild(meta);
  
  return document.documentElement.outerHTML;
}
```

**Key Strategies**:
- Inlines all subresources (images, CSS, fonts) as data URLs
- Removes all scripts to prevent changes
- Preserves current DOM state after JavaScript execution
- Self-contained single HTML file

### 3.2 Freeze-dry (WebMemex)

**Modular Approach**:
```typescript
import freezeDry from 'freeze-dry';

// Basic usage
const html = await freezeDry(document, {
  // Custom subresource handling
  fetchResource: async (url: string) => {
    const response = await fetch(url);
    return {
      blob: await response.blob(),
      url: response.url
    };
  },
  
  // Custom URL creation
  createObjectUrl: (blob: Blob) => {
    // Default: data URLs
    return URL.createObjectURL(blob);
  },
  
  // Timeout for resource fetching
  timeout: 30000,
  
  // Keep or remove elements
  keepElementAttributes: (element) => {
    return !element.hasAttribute('data-remove');
  }
});

// Result is self-contained HTML
console.log(html); // Single HTML string
```

**Architecture**:
```typescript
// Core freeze-dry process
class FreezeDryer {
  async freezeDry(document: Document, config: FreezeDryConfig): Promise<string> {
    // 1. Clone DOM
    const doc = document.cloneNode(true) as Document;
    
    // 2. Collect resources
    const resources = await this.collectResources(doc, config);
    
    // 3. Inline resources
    await this.inlineResources(doc, resources, config);
    
    // 4. Remove scripts
    this.removeScripts(doc);
    
    // 5. Add metadata
    this.addMetadata(doc);
    
    // 6. Serialize
    return doc.documentElement.outerHTML;
  }
  
  private async collectResources(doc: Document, config: FreezeDryConfig) {
    const resources = new ResourceCollection();
    
    // Images
    for (const img of doc.querySelectorAll('img[src]')) {
      resources.add(await this.fetchResource(img.src, config));
    }
    
    // CSS
    for (const link of doc.querySelectorAll('link[rel="stylesheet"]')) {
      resources.add(await this.fetchResource(link.href, config));
    }
    
    return resources;
  }
}
```

### 3.3 Service Worker Generation

**wabac.js + Reconstructive**:
```typescript
// Service Worker for offline replay
// sw.js
importScripts('https://unpkg.com/@webrecorder/wabac@2.25.3/sw.js');

const SW_VERSION = '1.0.0';
const ARCHIVE_PREFIX = '/archive/';

// Initialize replay system
self.addEventListener('install', (event) => {
  console.log('Service Worker installed:', SW_VERSION);
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  console.log('Service Worker activated');
  event.waitUntil(self.clients.claim());
});

// Intercept requests and redirect to archived versions
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  
  // Check if request should be served from archive
  if (shouldArchive(url)) {
    event.respondWith(
      replayFromArchive(event.request)
    );
  }
});

async function replayFromArchive(request: Request): Promise<Response> {
  const url = new URL(request.url);
  
  // Transform URL to archived version
  const archiveUrl = `${ARCHIVE_PREFIX}${url.hostname}/${url.pathname}`;
  
  // Fetch from IndexedDB archive storage
  const archive = await getArchive();
  const record = await archive.lookup(archiveUrl);
  
  if (record) {
    return new Response(record.body, {
      headers: record.headers
    });
  }
  
  // Fallback to network
  return fetch(request);
}
```

**Client-Side Rewriting (wombat.js)**:
```typescript
// wombat.js injects into page to rewrite URLs dynamically
class Wombat {
  private archivePrefix: string;
  
  constructor(archivePrefix: string) {
    this.archivePrefix = archivePrefix;
    this.init();
  }
  
  private init() {
    // Override fetch
    this.overrideFetch();
    
    // Override XMLHttpRequest
    this.overrideXHR();
    
    // Override dynamic script loading
    this.overrideScriptLoading();
  }
  
  private overrideFetch() {
    const originalFetch = window.fetch;
    const self = this;
    
    window.fetch = function(input: RequestInfo, init?: RequestInit) {
      const url = self.rewriteUrl(input.toString());
      return originalFetch(url, init);
    };
  }
  
  private rewriteUrl(url: string): string {
    // Rewrite URL to point to archived version
    if (this.isExternalUrl(url)) {
      return `${this.archivePrefix}${url}`;
    }
    return url;
  }
  
  private isExternalUrl(url: string): boolean {
    try {
      const parsed = new URL(url, window.location.href);
      return parsed.origin !== window.location.origin;
    } catch {
      return false;
    }
  }
}
```

### 3.4 URL Rewriting vs Service Worker Rerouting

| Approach | Pros | Cons | Use Case |
|----------|------|------|----------|
| **URL Rewriting** | Simple, works without JS | Breaks relative URLs, limited for dynamic content | Static archives |
| **Service Worker** | Handles dynamic content, preserves original URLs | Requires HTTPS, browser support | Modern web archives |
| **Hybrid** | Best of both | Complex implementation | Production systems |

---

## 4. SPA Handling

### 4.1 Browsertrix (Webrecorder)

**Architecture**:
- Uses real browser crawling
- Captures pages after JavaScript execution
- Handles SPA and login-protected content
- Outputs WACZ format

**Approach**:
```python
# Browser-based capture
async def capture_spa(url: str):
    browser = await launch(headless=True)
    page = await browser.new_page()
    
    # Navigate and wait for hydration
    await page.goto(url, wait_until='networkidle')
    
    # Capture network requests
    requests = []
    page.on('request', lambda req: requests.append(req))
    page.on('response', lambda res: capture_response(res))
    
    # Interact with page to trigger lazy loading
    await scroll_page(page)
    await click_buttons(page)
    
    # Capture final state
    html = await page.content()
    
    # Save as WACZ
    await save_wacz(html, requests)
```

### 4.2 Freeze-dry SPA Capture

**DOM State Snapshot**:
```typescript
// Capture SPA after hydration
async function captureSPA(page: Page): Promise<string> {
  // Wait for network idle
  await page.waitForLoadState('networkidle');
  
  // Wait for specific SPA indicators
  await page.waitForSelector('[data-reactroot], [data-v-], [ng-version]');
  
  // Execute freeze-dry in browser context
  const html = await page.evaluate(() => {
    return freezeDry(document, {
      // Preserve dynamic content
      keepElements: (element) => {
        // Keep elements with dynamic data
        return element.hasAttribute('data-preserve');
      }
    });
  });
  
  return html;
}
```

### 4.3 Temporal Synchronization

**Memento Framework**:
```typescript
// Temporal coherence for SPAs
class TemporalArchiver {
  private timestamp: Date;
  private resources: Map<string, TimestampedResource>;
  
  async capture(url: string, timestamp: Date): Promise<Archive> {
    this.timestamp = timestamp;
    
    // 1. Capture initial HTML
    const html = await this.fetchAtTime(url, timestamp);
    
    // 2. Parse and extract resource URLs
    const resourceUrls = this.extractResources(html);
    
    // 3. Fetch each resource at the same timestamp
    for (const resourceUrl of resourceUrls) {
      const resource = await this.fetchAtTime(resourceUrl, timestamp);
      this.resources.set(resourceUrl, {
        timestamp,
        resource
      });
    }
    
    // 4. Ensure temporal coherence
    return this.buildArchive(html, this.resources);
  }
  
  private async fetchAtTime(url: string, timestamp: Date): Promise<Resource> {
    // Use Memento protocol
    const response = await fetch(url, {
      headers: {
        'Accept-Datetime': timestamp.toISOString()
      }
    });
    
    return {
      url,
      timestamp,
      body: await response.text(),
      headers: response.headers
    };
  }
}
```

### 4.4 State Snapshot Approaches

**Client-Side State Extraction**:
```typescript
// Extract application state from SPA
async function extractSPAState(page: Page): Promise<SPAState> {
  return await page.evaluate(() => {
    const state: SPAState = {
      // React state
      reactState: window.__REDUX_STATE__ || window.__INITIAL_STATE__,
      
      // Vue state
      vueState: window.__VUE_STATE__,
      
      // Angular state
      angularState: window.ng?.getState?.(),
      
      // Generic data attributes
      dataAttributes: {},
      
      // localStorage/sessionStorage
      storage: {
        local: { ...localStorage },
        session: { ...sessionStorage }
      }
    };
    
    // Extract data attributes
    document.querySelectorAll('[data-state]').forEach(el => {
      const key = el.getAttribute('data-state');
      if (key) {
        state.dataAttributes[key] = el.getAttribute('data-value');
      }
    });
    
    return state;
  });
}

// Inject state into archived page
function injectState(html: string, state: SPAState): string {
  const script = `
    <script>
      // Restore application state
      window.__ARCHIVED_STATE__ = ${JSON.stringify(state)};
      
      // Restore storage
      Object.entries(${JSON.stringify(state.storage.local)}).forEach(([k, v]) => {
        localStorage.setItem(k, v);
      });
    </script>
  `;
  
  return html.replace('</head>', `${script}</head>`);
}
```

**ReplayWeb.page 2.0 Approach**:
- Browser-based archive viewer (serverless)
- Page snapshot dropdowns for multiple captures
- Thumbnail support
- Experimental ad-blocking for embeds
- WACZ format support

---

## 5. Practical Implementation Patterns

### 5.1 Resource Capture Service (SOLID Principles)

```typescript
// Interface Segregation Principle
interface ResourceFetcher {
  fetch(url: string): Promise<Resource>;
}

interface ResourceProcessor {
  process(resource: Resource): Promise<ProcessedResource>;
}

interface ResourceStorage {
  store(resource: ProcessedResource): Promise<void>;
  retrieve(url: string): Promise<ProcessedResource>;
}

// Single Responsibility Principle
class NetworkResourceFetcher implements ResourceFetcher {
  constructor(private httpClient: HttpClient) {}
  
  async fetch(url: string): Promise<Resource> {
    const response = await this.httpClient.get(url);
    return {
      url,
      body: await response.arrayBuffer(),
      headers: response.headers,
      timestamp: new Date()
    };
  }
}

// Open/Closed Principle
class ResourceProcessorPipeline implements ResourceProcessor {
  private processors: ResourceProcessor[] = [];
  
  addProcessor(processor: ResourceProcessor): void {
    this.processors.push(processor);
  }
  
  async process(resource: Resource): Promise<ProcessedResource> {
    let processed = resource as ProcessedResource;
    
    for (const processor of this.processors) {
      processed = await processor.process(processed);
    }
    
    return processed;
  }
}

// Dependency Inversion Principle
class ArchiveService {
  constructor(
    private fetcher: ResourceFetcher,
    private processor: ResourceProcessor,
    private storage: ResourceStorage
  ) {}
  
  async archive(url: string): Promise<void> {
    const resource = await this.fetcher.fetch(url);
    const processed = await this.processor.process(resource);
    await this.storage.store(processed);
  }
}
```

### 5.2 Complete Capture Pipeline

```typescript
class WebArchivePipeline {
  private browser: Browser;
  private config: ArchiveConfig;
  
  async capture(url: string): Promise<Archive> {
    const page = await this.browser.newPage();
    
    try {
      // 1. Initialize network capture
      const networkCapture = new NetworkCapture();
      await networkCapture.initialize(page);
      
      // 2. Navigate with wait strategy
      await page.goto(url, {
        waitUntil: 'networkidle0',
        timeout: this.config.timeout
      });
      
      // 3. Wait for SPA hydration
      await this.waitForHydration(page);
      
      // 4. Scroll to trigger lazy loading
      await this.triggerLazyLoading(page);
      
      // 5. Capture DOM state
      const domSnapshot = await page.content();
      
      // 6. Get captured resources
      const resources = networkCapture.getResources();
      
      // 7. Extract SPA state
      const state = await this.extractState(page);
      
      // 8. Build archive
      return this.buildArchive({
        url,
        timestamp: new Date(),
        html: domSnapshot,
        resources,
        state
      });
      
    } finally {
      await page.close();
    }
  }
  
  private async waitForHydration(page: Page): Promise<void> {
    // Wait for common SPA frameworks
    await page.waitForFunction(() => {
      return (
        document.querySelector('[data-reactroot]') ||
        document.querySelector('[data-v-]') ||
        document.querySelector('[ng-version]') ||
        document.readyState === 'complete'
      );
    }, { timeout: 10000 });
  }
  
  private async triggerLazyLoading(page: Page): Promise<void> {
    await page.evaluate(async () => {
      // Scroll down
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      // Scroll back up
      window.scrollTo(0, 0);
      await new Promise(resolve => setTimeout(resolve, 500));
    });
  }
}
```

---

## 6. Tool Comparison Matrix

| Feature | SingleFile | Monolith | pywb | Freeze-dry | Browsertrix |
|---------|-----------|----------|------|------------|-------------|
| **Language** | TypeScript | Rust | Python | TypeScript | Python |
| **Runtime** | Browser/CLI | CLI | Server | Browser/Node | Server |
| **SPA Support** | Good | Limited | Excellent | Good | Excellent |
| **Offline Playback** | Excellent | Excellent | Excellent | Excellent | Excellent |
| **Dynamic Assets** | Good | Limited | Excellent | Good | Excellent |
| **Service Workers** | No | No | Yes | No | Yes |
| **WebSockets** | No | No | Limited | No | Limited |
| **Output Format** | HTML | HTML | WARC/WACZ | HTML | WACZ |
| **Customization** | High | Medium | High | Very High | Medium |

---

## 7. Recommendations for Implementation

### 7.1 Core Architecture

1. **Use TypeScript** for type safety and maintainability
2. **Follow SOLID principles** for modularity
3. **Implement plugin architecture** for extensibility
4. **Support multiple output formats** (HTML, WACZ, MHTML)

### 7.2 Resource Capture

1. **Use Playwright** for browser automation
2. **Implement CDP Fetch domain** for complete control
3. **Capture both requests and responses**
4. **Handle CORS and authentication properly**

### 7.3 Dynamic Content

1. **Wait for network idle** before capture
2. **Trigger lazy loading** through scrolling
3. **Extract and preserve SPA state**
4. **Consider Service Worker generation** for replay

### 7.4 Offline Playback

1. **Inline all resources as data URLs** for maximum portability
2. **Remove or disable scripts** to prevent changes
3. **Use Service Workers** for dynamic replay
4. **Implement URL rewriting** for compatibility

### 7.5 Best Practices

1. **Compress resources** before inlining
2. **Deduplicate resources** to reduce size
3. **Add metadata** (timestamp, original URL, etc.)
4. **Implement proper error handling** for failed resources
5. **Provide configuration options** for customization

---

## 8. Key Libraries and Tools

### Production Tools
- **SingleFile**: `npm install single-file` (AGPL-3.0)
- **Freeze-dry**: `npm install freeze-dry` (Apache-2.0)
- **Playwright**: `npm install playwright` (Apache-2.0)
- **wabac.js**: `npm install @webrecorder/wabac` (AGPL-3.0)
- **wombat.js**: `npm install @webrecorder/wombat` (AGPL-3.0)

### Browser Automation
- **Puppeteer**: `npm install puppeteer` (Apache-2.0)
- **Playwright**: `npm install playwright` (Apache-2.0)

### Archiving Formats
- **warcio** (Python): `pip install warcio`
- **wacz**: `npm install @webrecorder/wacz` (AGPL-3.0)

### Utilities
- **csstree**: CSS parsing and modification
- **parse5**: HTML parsing
- **dompurify**: HTML sanitization

---

## 9. References and Resources

### GitHub Repositories
- SingleFile: https://github.com/gildas-lormeau/SingleFile
- Freeze-dry: https://github.com/WebMemex/freeze-dry
- wabac.js: https://github.com/webrecorder/wabac.js
- wombat.js: https://github.com/webrecorder/wombat
- pywb: https://github.com/webrecorder/pywb
- ReplayWeb.page: https://github.com/webrecorder/replayweb.page
- Monolith: https://github.com/Y2Z/monolith

### Documentation
- Playwright Network: https://playwright.dev/docs/network
- Chrome DevTools Protocol: https://chromedevtools.github.io/devtools-protocol/
- Memento Framework: https://mementoweb.org/guide/rfc/
- Webrecorder: https://webrecorder.net/

### Standards
- WARC Format: ISO 28500
- WACZ Format: https://specs.webrecorder.net/wacz/1.1.1/
- Memento Protocol: RFC 7089
