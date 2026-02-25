**WebGL Scraping Solution for Srappy**
**Architecture Document v1.0**

---

## 1. Executive Summary

**Problem:** WebGL/Three.js sites (e.g., lusion.co) fail to render when scraped because JavaScript dynamically loads resources (`fetch()`, `XMLHttpRequest`) using hardcoded external URLs (`https://lusion.dev/assets/models/...`). After local deployment, CORS policies block these cross-origin requests, leaving the canvas blank.

**Solution:** Implement a **Two-Phase JavaScript Pipeline** that mirrors the existing CSS processing architecture:
1. **Phase 1 (Discovery):** Extract URLs from JS files during crawling via AST analysis
2. **Phase 2 (Rewriting):** Replace hardcoded URLs with local relative paths during output generation

**Alternative Approaches Rejected:**
- **Runtime Interception** (`addInitScript`): Works during crawling but modifications are not persisted in saved HTML
- **Service Worker Proxy**: Can intercept cross-origin requests but cannot bypass CORS read restrictions for external responses
- **Base64 Inline**: Increases file size by ~33% and impractical for large 3D textures (10MB+)

---

## 2. Problem Analysis

### 2.1 Root Cause: The CORS Boundary

When a scraped site runs on `localhost:3000`, JavaScript executing `fetch("https://lusion.dev/assets/model.buf")` triggers a CORS preflight check. The browser blocks the response reading because:
- Protocol differs (`http` vs `https`)  
- Domain differs (`localhost` vs `lusion.dev`)
- Port differs (`3000` vs `443`)

**Critical Limitation:** `file://` protocol is treated as an opaque origin and cannot make CORS requests at all.

### 2.2 Why Existing Solutions Fail

| Approach | Limitation | Source |
|----------|------------|--------|
| **HTTrack-style Regex** | Breaks on minified JS, dynamic concatenation (`base + path`), and modern bundlers |  |
| **Playwright Interception** | Non-persistent; `page.addInitScript()` executes in RAM and is not serialized to disk |  |
| **Service Worker** | Can intercept but cannot modify CORS headers from external servers; opaque responses unreadable by JS |  |
| **Proxy Server** | Requires internet connectivity and external infrastructure, violating offline autonomy requirement |  |

---

## 3. Solution Architecture

### 3.1 High-Level Flow

```
Crawling Phase:
  ResourceInterceptor (page.route) 
    ↓ [Captures binary assets: .buf, .ktx2, .glb]
  AssetRegistry 
    ↓ [Maps external URL → local path]
  JsAnalyzer 
    ↓ [AST parsing extracts hardcoded URLs from JS]
  Download Queue 
    ↓ [Saves to assets/external/...]

Post-Processing Phase:
  JsRewriter 
    ↓ [Replaces "https://external.com/x" with "assets/external/..."]
  HTML Injection 
    ↓ [Inserts window.__ASSETS__ map for dynamic URLs]
  OutputWriter 
    ↓ [Saves modified JS + HTML]
    
Runtime (Localhost):
  Browser loads from localhost 
    ↓ [Same-origin requests]
  No CORS errors 
    ↓ [All URLs point to localhost assets]
  WebGL renders correctly
```

### 3.2 Core Components

#### **JsAnalyzer** (Discovery)
Parses JavaScript using ESTree-compatible AST traversal to identify:
- String literals containing URLs: `"https://..."`
- Template literals with URL segments
- Import statements and dynamic imports

**Why not Regex:** HTTrack's regex-based approach fails on minified code and cannot distinguish between URLs in strings vs. comments.

#### **JsRewriter** (Transformation)
Transforms JS code to replace absolute URLs with relative paths:
```javascript
// Before:
fetch("https://lusion.dev/assets/models/cross.buf")

// After:
fetch("/assets/external/lusion.dev/assets/models/cross.buf")
```

**Safety:** Uses Babel-style AST transformation to preserve source structure and avoid breaking syntax.

#### **Runtime Config Injection** (Fallback)
For dynamically constructed URLs (e.g., `MODEL_PATH + "file.buf"`), injects a global configuration object before site scripts execute:

```html
<script>
window.__SRAPPY_ASSETS__ = {
  "lusion.dev": "/assets/external/lusion.dev",
  "cdn.example": "/assets/external/cdn.example"
};
// Override fetch to check registry before calling native fetch
</script>
```

**Note:** This script must be **inlined in HTML** (not `addInitScript`) to persist.

---

## 4. Implementation Strategy

### 4.1 Phase 1: Asset Discovery (Crawl Time)

1. **Intercept JS files** via `page.route('**/*.js')`
2. **Parse AST** to extract all string literals matching URL patterns
3. **Register discovered URLs** in `AssetRegistry` for downloading
4. **Store mappings** for later rewriting phase

### 4.2 Phase 2: Post-Processing (Output Generation)

1. **Read saved JS files** from disk
2. **Apply AST transformations**:
   - Replace string literals containing registered URLs
   - Update source maps if present
3. **Inject runtime script** into HTML `<head>` for dynamic URL interception
4. **Write modified files** to output directory

### 4.3 Handling Edge Cases

| Edge Case | Mitigation |
|-----------|------------|
| **Minified JS** | Use AST parser (acorn/babel) rather than regex to handle lack of whitespace |
| **Source Maps** | Regenerate or strip source maps to prevent 404s |
| **Web Workers** | Inline worker code or intercept `new Worker()` calls |
| **Module Bundlers** | Handle `import()` dynamic expressions via registry lookup |

---

## 5. Validation Strategy

### 5.1 Success Metrics

| Metric | Before | After |
|--------|--------|-------|
| WebGL Canvas | Black/Empty | Rendered 3D scene |
| Console Errors | CORS errors (50+) | Zero CORS errors |
| Network Requests | External URLs (blocked) | Localhost URLs (200 OK) |
| Asset Completeness | 40% (HTML/CSS only) | 100% (including .buf, .ktx2) |

### 5.2 Test Protocol

1. **Scrape lusion.co** with new pipeline
2. **Verify** `assets/external/lusion.dev/assets/models/` contains `.buf` files
3. **Check** JS files for rewritten paths (grep for `assets/external`)
4. **Serve locally** (`npx serve`) and verify:
   - No CORS errors in DevTools Console
   - Canvas element has WebGL context (`canvas.getContext('webgl2')` exists)
   - Textures load without 404s

---

## 6. Conclusion

The **Two-Phase JavaScript Pipeline** is the only approach that satisfies all constraints for WebGL scraping:

1. **Offline Autonomy:** No external dependencies or proxy servers required
2. **CORS Compliance:** All requests become same-origin by rewriting URLs to localhost
3. **Completeness:** Captures dynamically loaded resources missed by HTML-only parsing
4. **Robustness:** AST-based transformation avoids fragility of regex approaches

This architecture aligns with industry standards (Monolith's base64 approach) but optimizes for size and performance by using path rewriting instead of data URI inlining.

---

## References

: HTTrack Forum, "HTTrack not downloading dynamic content," https://forum.httrack.com/readmsg/28550/index.html

: Playwright Documentation, "page.addInitScript()", https://playwright.dev/docs/api/class-page#page-add-init-script

: Monolith Documentation, "Single-file archiving," https://lib.rs/crates/monolith

: MDN Web Docs, "CORS errors," https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS/Errors

: Chrome Extension for CORS, "How it works," https://chromewebstore.google.com/detail/allow-cors-access-control/lhobafahddgcelffkeicbaginigeehlf

: MDN Web Docs, "Reason: CORS request not HTTP," https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS/Errors/CORSRequestNotHttp

: Sentry Answers, "Why am I getting a CORS error," https://sentry.io/answers/why-am-i-getting-a-cors-error/

: MDN Web Docs, "ServiceWorkerGlobalScope: fetch event," https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/fetch_event

: Stack Overflow, "How to bypass CORS in a Service Worker," https://stackoverflow.com/questions/35404392/how-to-bypass-cors-in-a-service-worker

: Chrome Issue #40082866, "Service Worker opaque response handling," https://issues.chromium.org/issues/40082866

---

**Document Status:** Ready for Implementation  
**Priority:** High (Critical for WebGL/SPA support)  
**Estimated Effort:** 4-6 hours (AST parsing + registry integration)