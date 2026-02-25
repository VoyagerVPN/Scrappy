# Srappy

[![npm version](https://img.shields.io/badge/version-0.1.0-blue.svg)](https://github.com/horggorg88/srappy)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node](https://img.shields.io/badge/Node-%3E%3D18.0.0-green.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue.svg)](https://www.typescriptlang.org/)

**CLI-утилита и Electron GUI для скраппинга фронтенда современных веб-сайтов с полной автономностью.**

Скачанные сайты работают **offline** без веб-сервера. Поддержка SPA, WebGL, интерактивных анимаций и сложного JavaScript.

---

## Contents

- [Features](#features)
- [Quick Start](#quick-start)
- [Usage](#usage)
  - [CLI](#cli)
  - [Electron GUI](#electron-gui)
- [Output Structure](#output-structure)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Comparison](#comparison)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

---

## Features

| Category | Capabilities |
|----------|-------------|
| **SPA Support** | React, Vue, Next.js, Angular, Svelte — full client-side rendering |
| **Offline Ready** | Downloaded sites work without server — just open `index.html` |
| **Clean URLs** | `/about/` → `about/index.html`, relative paths everywhere |
| **Asset Deduplication** | Each file downloaded once, content-hash naming |
| **Tracker Blocking** | Google Analytics, Facebook Pixel, etc. — auto blocked |
| **Cookie Consent** | Automatic acceptance of cookie banners |
| **Pagination** | Infinite scroll, load more, classic pagination |
| **WebGL/Canvas** | Full support via CDP + network interception |
| **Security** | SSRF protection, private IP blocking |
| **Branding Extraction** | Colors, fonts, spacing — automatic design tokens |
| **React Generation** | Optional React component output |

---

## Quick Start

```bash
# Clone repository
git clone https://github.com/horggorg88/srappy.git
cd srappy

# Install dependencies
npm install

# Run CLI scrape
npx tsx src/cli/index.ts https://example.com --depth 3 --output ./my-site

# Or launch GUI
npm run dev
```

**Requirements:** Node.js ≥ 18.0.0, Chromium (auto-installed via `playwright install`)

---

## Usage

### CLI

```bash
Usage: srappy <url> [options]

Arguments:
  url                      Site URL to scrape (required)

Options:
  -d, --depth <number>     Crawl depth (1-5, default: 5)
  -o, --output <path>      Output directory (default: ./scraped/{domain})
  -h, --help               Show help
```

**Examples:**

```bash
# Basic scrape with default depth (5)
npx tsx src/cli/index.ts https://example.com

# Custom depth and output
npx tsx src/cli/index.ts https://example.com --depth 3 --output ./my-site

# Single page only
npx tsx src/cli/index.ts https://example.com --depth 1
```

> **Note:** Use `npx tsx src/cli/index.ts` instead of `npm start` — npm intercepts flags like `--output`.

### Electron GUI

```bash
# Launch GUI in development mode
npm run dev

# Build production version
npm run build
npm run preview
```

GUI features:
- Visual progress tracking
- Multiple project management
- Preview scraped sites
- Real-time asset statistics
- Performance monitoring

---

## Output Structure

```
./scraped/example.com/
├── index.html                    # Home page
├── about/
│   └── index.html                # /about/ → clean URL
├── products/
│   ├── index.html                # /products/
│   └── item-123/
│       └── index.html            # /products/item-123/
└── assets/
    ├── css/
    │   ├── main.a1b2c3.css       # Content-hashed filename
    │   └── vendor.x9y8z7.css
    ├── js/
    │   ├── main.a1b2c3.js
    │   └── chunk.1a2b3c.js
    ├── images/
    │   ├── banner.png
    │   └── logo.svg
    └── fonts/
        └── inter-regular.woff2
```

---

## Architecture

Project follows **SOLID principles** with clear layer separation:

```
src/
├── cli/                    # Entry point, argument parsing
├── main/                   # Electron main process
│   ├── IpcRouter.ts        # IPC communication
│   ├── ScrapedProjectsManager.ts
│   └── preview-server.ts   # Local preview server
├── renderer/               # Electron renderer (React UI)
├── crawler/                # Crawler layer
│   ├── CrawleeAdapter.ts   # PlaywrightCrawler wrapper
│   └── CrawlerOrchestrator.ts
├── assets/                 # Asset management
│   ├── AssetRegistry.ts    # Deduplication, CDN resolution
│   ├── CssRewriter.ts      # CSS URL rewriting
│   └── CanonicalCdnStrategy.ts
├── analysis/               # Design extraction
│   ├── BrandingExtractor.ts
│   ├── TailwindMapper.ts
│   └── HtmlComponentDetector.ts
├── output/                 # Result persistence
│   ├── OutputWriter.ts
│   └── ServiceWorkerGenerator.ts
├── di/                     # Dependency Injection
│   └── container.ts
├── services/               # Shared utilities
│   ├── Logger.ts
│   └── UrlNormalizer.ts
├── monitoring/             # Performance tracking
│   ├── PerformanceMonitor.ts
│   └── BrowserProcessMonitor.ts
└── shared/                 # IPC types
    └── ipc.ts
```

### Dependency Flow

```
CLI/GUI Layer → DI Container → Crawler Layer
                                   ↓
                  Assets Layer ← → Output Layer
                                   ↓
                             Core Layer (types, interfaces)
                                   ↓
                             Services Layer
```

---

## Tech Stack

| Package | Purpose |
|---------|---------|
| `crawlee` | Crawler core (request queue, retry, deduplication) |
| `@crawlee/playwright` | PlaywrightCrawler for SPA |
| `playwright` | Headless browser, network interception |
| `electron` | Desktop GUI framework |
| `react` / `react-dom` | UI components |
| `commander` | CLI arguments |
| `postcss` | CSS parsing |
| `postcss-value-parser` | Extract `url()` from CSS |
| `@babel/parser` | JavaScript AST analysis |
| `@babel/traverse` | AST traversal |
| `dompurify` | HTML sanitization |
| `jsdom` | DOM simulation |
| `p-limit` / `p-retry` | Concurrency & retry |
| `vite` | Frontend bundler |
| `tsx` | TypeScript execution |
| `vitest` | Testing |

---

## Comparison

| Solution | SPA | Offline | CLI | GUI | Free | Active |
|----------|-----|---------|-----|-----|------|--------|
| **HTTrack** | ❌ | ✅ | ✅ | ❌ | ✅ | ⚠️ Slow |
| **wget** | ❌ | ✅ | ✅ | ❌ | ✅ | ✅ |
| **SingleFile** | ✅ | ✅ | ⚠️ Extension | ❌ | ✅ | ✅ |
| **ScrapingBee** | ✅ | ❌ | ❌ API | ❌ | ❌ | ✅ |
| **Srappy** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

---

## Roadmap

| Phase | Name | Status | Progress |
|-------|------|--------|----------|
| 0 | Infrastructure Setup | ✅ Complete | 100% |
| 1 | Core — Types | ✅ Complete | 100% |
| 2 | Core — Interfaces | ✅ Complete | 100% |
| 3 | Core — Constants | ✅ Complete | 100% |
| 4 | Services Layer | ✅ Complete | 100% |
| 5 | Assets Layer | 🔄 In Progress | 67% |
| 6 | Output Layer | 🔄 In Progress | 75% |
| 7 | Crawler — Handlers | 🔄 In Progress | 40% |
| 8 | Crawler — Core | 🔄 In Progress | 25% |
| 9 | DI & CLI | ✅ Complete | 100% |
| 10 | Integration Testing | 🔲 Not Started | 0% |
| 11 | Polish & Documentation | 🔲 Not Started | 0% |

---

## Scripts

```bash
# Development
npm run dev              # Start Electron GUI with hot reload
npx tsx src/cli/index.ts <url>  # CLI scrape

# Build
npm run build            # Build Electron app
npm run build:cli        # Build CLI to dist/

# Production
npm run preview          # Preview built Electron app
npm run start:cli:dist   # Run built CLI

# Quality
npm test                 # Run tests with vitest
npm run typecheck        # TypeScript validation
npm run knip             # Find unused code
```

---

## Known Limitations

- **No proxy support** — Designed for local use
- **No CAPTCHA solving** — Beyond basic scope
- **No robots.txt respect** — Ignores restrictions
- **No source map analysis** — Intentionally avoided

---

## Contributing

Contributions are welcome! Please read our contributing guidelines before submitting PRs.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'feat: add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Development Setup

```bash
git clone https://github.com/horggorg88/srappy.git
cd srappy
npm install
npm run dev
```

### Code Style

- Strict TypeScript (no `any` without justification)
- Follow existing patterns in codebase
- Run `npm run typecheck` before committing
- Atomic commits with conventional commit messages

---

## Documentation

Extended documentation available in `/docs`:

- [Architecture Overview](docs/ARCHITECTURE_CANONICAL_CDN.md)
- [Project Roadmap](docs/ROADMAP.md)
- [Optimization Analysis](docs/OPTIMIZATION_ANALYSIS.md)
- [UML Diagrams](docs/UML_DIAGRAMS.md)

---

## License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

---

## Acknowledgments

- [Crawlee](https://crawlee.dev/) — Web scraping framework
- [Playwright](https://playwright.dev/) — Browser automation
- [Electron](https://electronjs.org/) — Desktop apps with web technologies

---

*Last updated: 2026-02-25*
