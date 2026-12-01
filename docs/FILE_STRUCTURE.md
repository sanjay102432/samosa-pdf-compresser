# File Structure

An annotated reference for every tracked file and directory in the SamosaFiles
repository (`samosa-pdf-compresser`).

All paths are relative to the repository root. The web app lives at the root,
not in a nested `app/` folder, so Vercel and other hosts work with zero path
configuration.

---

## 1. Repository tree

```text
samosa-pdf-compresser/
├── .github/
│   └── workflows/
│       └── ci.yml
├── docs/
│   ├── images/
│   │   ├── banner.svg
│   │   ├── logo.png
│   │   ├── screenshot-desktop.png
│   │   └── screenshot-mobile.png
│   ├── ARCHITECTURE.md
│   ├── BUILDING.md
│   ├── COMPARISON.md
│   ├── FILE_STRUCTURE.md
│   └── UML.md
├── public/
│   ├── manifest.webmanifest
│   └── sw.js
├── src/
│   ├── assets/
│   │   ├── logo.png
│   │   └── logo_bg.png
│   ├── components/
│   │   └── Icons.tsx
│   ├── engines/
│   │   ├── imageEngine.ts
│   │   └── pdfEngine.ts
│   ├── types/
│   │   └── index.ts
│   ├── utils/
│   │   └── fileUtils.ts
│   ├── App.tsx
│   ├── app.css
│   ├── main.tsx
│   └── vite-env.d.ts
├── .gitattributes
├── .gitignore
├── CHANGELOG.md
├── CONTRIBUTING.md
├── index.html
├── LICENSE
├── package-lock.json
├── package.json
├── README.md
├── SECURITY.md
├── THIRD_PARTY_NOTICES.md
├── tsconfig.json
└── vite.config.js
```

---

## 2. Root configuration files

| File | What it is | Why it matters |
|---|---|---|
| `package.json` | Project metadata and scripts | Declares React 18, Vite 6, TypeScript 5, Tailwind 4, pdf-lib, PDF.js and JSZip. Scripts: `dev`, `build`, `preview`, `typecheck`. |
| `package-lock.json` | Exact dependency graph | Enables reproducible `npm ci` installs locally and in CI. Commit it. |
| `vite.config.js` | Vite configuration | Adds `@vitejs/plugin-react` and `@tailwindcss/vite`; dev server listens on `0.0.0.0:3000`. |
| `tsconfig.json` | TypeScript configuration | Strict mode, ES2020 target, DOM libs, `moduleResolution: bundler`, `jsx: react-jsx`, `noEmit`. |
| `index.html` | HTML entry point | Sets charset, viewport, favicon, description, theme colour, title and manifest; mounts `#root`; loads `/src/main.tsx`. |
| `.gitignore` | Ignore rules | Excludes `node_modules/`, `dist/`, `release/`, `.vercel/`, env files, editor folders, logs, OS files and test output. |
| `.gitattributes` | Line-ending and binary rules | Keeps text as LF in the repo; marks images, PDFs and ZIPs as binary. |
| `LICENSE` | MIT license text | The project's code license. Detected automatically by GitHub. |
| `README.md` | Main project page | Live link, screenshots, features, pipeline diagrams, architecture, comparison, build and FAQ. |
| `CHANGELOG.md` | Version history | Keep a Changelog format; starts public history at 2.0.0. |
| `CONTRIBUTING.md` | Contribution guide | Setup, code style, compression invariants, testing checklist, PR rules. |
| `SECURITY.md` | Security policy | Private reporting, threat model, in-scope and out-of-scope issues. |
| `THIRD_PARTY_NOTICES.md` | Dependency licenses | MIT/Apache-2.0 notices for bundled libraries and trademark statement. |

### `index.html` details

- The favicon points at `./src/assets/logo_bg.png`. Vite fingerprints it at
  build time.
- `manifest.webmanifest` is linked relatively so the app also works under a
  subpath deployment.
- There is no router; one `#root` mount is enough.
- The description and title are the SEO surface. Both mention the target-size
  promise.

---

## 3. `src/` - application source

### 3.1 Entry and shell

| File | Approx. size | Responsibility |
|---|---:|---|
| `src/main.tsx` | <1 KB | Creates the React root, imports `app.css`, renders `<App />`, and registers `sw.js` only when `import.meta.env.PROD`. |
| `src/App.tsx` | ~54 KB | The entire UI and orchestration: state, drag-and-drop, validation, queue, format fan-out, progress, results, ZIP download and layout. |
| `src/app.css` | ~1 KB | Imports Tailwind 4, defines the orange `samosa` palette as `@theme` tokens, sets global body and form styles. |
| `src/vite-env.d.ts` | <1 KB | Vite's client type reference (`/// <reference types="vite/client" />`). |

`App.tsx` is intentionally large for a single component file, but it is
organized in reading order:

1. Imports and module-level constants (`MAX_FILE_BYTES`, `PRESETS`,
   `ACCEPTED_TYPES`, `IMAGE_FORMATS`, `FORMAT_LABELS`, `FORMAT_MIME`).
2. `loadPdfEngine` (memoized dynamic import with one retry).
3. Pure helpers (`matchesImageFormat`, `clearResult`).
4. `Spinner`.
5. `App` state and derived values.
6. Effects (target invalidation, PDF preload, URL cleanup).
7. Handlers (`addFiles`, drag events, remove, clear, presets, unit change,
   format/quality toggles).
8. `handleCompress` (the queue).
9. `handleDownloadAll`.
10. Layout and subcomponents (`FileRow`, `ResultRow`, etc.).

### 3.2 Engines

| File | Approx. size | Key exports | Responsibility |
|---|---:|---|---|
| `src/engines/imageEngine.ts` | ~17.5 KB | `compressImageToTarget`, `compressCanvasToTarget`, `ImageCompressionOptions`, `ImageCompressionResult` | Decode, clamp, resize, quality/scale search, PNG lossless search, alpha handling |
| `src/engines/pdfEngine.ts` | ~19 KB | `compressPdfToTarget`, `renderPdfPagesToImages`, `compressImageToPdfTarget` | Structural PDF optimization, PDF.js rendering, rasterized PDF search, page export, image embedding |

#### `imageEngine.ts` internals

| Function | Role |
|---|---|
| `supportsWebpEncoding()` | One-time feature detect by encoding a 1x1 canvas |
| `loadHtmlImage(url)` | Fallback decoder for SVG and stubborn formats |
| `decodeImage(file)` | `createImageBitmap` with EXIF orientation, else `<img>` |
| `canvasToBlob(canvas, mime, quality)` | Promise wrapper around `canvas.toBlob` |
| `drawHighQuality(...)` | Progressive halving for clean downscales |
| `renderToCanvas(...)` | Allocate target canvas, white background for JPEG |
| `encodeAtSize(...)` | Render + encode at a specific size |
| `bestQualityAtSize(...)` | Binary search quality for a fixed size |
| `bestPngAtSize(...)` | Binary search scale for lossless PNG |
| `sourceSupportsAlpha(file)` | MIME + extension check for alpha |
| `compressDecodedSource(...)` | Shared scale ladder and result assembly |
| `compressImageToTarget(...)` | Public entry for a `File` |
| `compressCanvasToTarget(...)` | Public entry for an already-rendered canvas (PDF pages) |

#### `pdfEngine.ts` internals

| Function | Role |
|---|---|
| `toBlob(bytes)` | Wrap pdf-lib bytes in an `application/pdf` blob |
| `canvasToBlob(...)` | Promise wrapper for page JPEGs |
| `optimizeStructure(file)` | Metadata strip + object streams; null on failure/encryption |
| `mapPdfError(error)` | Friendly password/invalid/message mapping |
| `renderPageAssets(pdf, onProgress)` | Render every page to a JPEG asset with point/pixel sizes |
| `buildRasterizedPdf(assets, scale, quality)` | Assemble a rasterized PDF at one candidate setting |
| `bestQualityAtScale(...)` | Binary search quality at a fixed scale |
| `compressPdfToTarget(...)` | Public PDF compression entry |
| `renderPdfPagesToImages(...)` | Public PDF-to-JPG/PNG/WebP entry |
| `compressImageToPdfTarget(...)` | Public image-to-PDF entry |

### 3.3 Shared modules

| File | Approx. size | Exports |
|---|---:|---|
| `src/types/index.ts` | <1 KB | `FileKind`, `SizeUnit`, `ItemStatus`, `ImageFormat`, `ImageOutputFormat`, `QualityMode`, `ProgressUpdate`, `CompressionOutput`, `CompressorItem` |
| `src/utils/fileUtils.ts` | ~2.8 KB | `formatFileSize`, `parseTargetBytes`, `getExtension`, `getBaseName`, `generateId`, `isImageFile`, `isPdfFile`, `detectKind`, `targetLabel`, `uniqueName`, `downloadBlob` |
| `src/components/Icons.tsx` | ~3.4 KB | Inline SVG components: upload, image, file-text, download, trash, check, alert, spinner-adjacent icons, etc. |

`fileUtils.ts` is deliberately dependency-free so it can be unit-tested or
reused in a worker later.

`Icons.tsx` avoids an icon package. Each icon is a small function component
accepting `className`, using `stroke="currentColor"` so Tailwind text colours
work.

### 3.4 Assets

| File | Approx. size | Dimensions | Use |
|---|---:|---:|---|
| `src/assets/logo.png` | ~1.51 MB | 1254x1254 source | Header mascot, displayed at 44 px |
| `src/assets/logo_bg.png` | ~1.20 MB | 1254x1254 source | Favicon and install icon |

These are the largest first-load assets. They are preserved at full resolution
in 2.0.0; resizing them is the top performance roadmap item. See
[ARCHITECTURE.md](ARCHITECTURE.md#12-performance-budget).

---

## 4. `public/` - served as-is

| File | Approx. size | Responsibility |
|---|---:|---|
| `public/sw.js` | ~1 KB | Service worker: precache app shell, versioned cache cleanup, cache-first GET with network fallback |
| `public/manifest.webmanifest` | <1 KB | PWA name, short name, description, start URL, standalone display, theme/background colours |

Files in `public/` keep their names in `dist/` (no content hash). That is
required for `sw.js` and the manifest to keep stable URLs. `manifest.webmanifest`
is linked from `index.html`; `sw.js` is registered from `main.tsx` in
production.

---

## 5. `docs/` - documentation and images

| File | Contents |
|---|---|
| `docs/ARCHITECTURE.md` | Layers, state flow, image and PDF algorithms, memory, PWA, security, performance, failure modes |
| `docs/FILE_STRUCTURE.md` | This file |
| `docs/UML.md` | Component, class, sequence, state, activity and deployment diagrams |
| `docs/COMPARISON.md` | Feature matrix against eight tools, per-tool notes, trade-offs |
| `docs/BUILDING.md` | Local setup, scripts, build output, deployment, releases, troubleshooting |
| `docs/images/logo.png` | 256x256 README mascot (derived from `logo_bg.png`) |
| `docs/images/banner.svg` | 1200x280 repository banner |
| `docs/images/screenshot-desktop.png` | Real 1440 px screenshot of the deployed app |
| `docs/images/screenshot-mobile.png` | Real 500 px compact screenshot (Chrome's minimum headless width) |

Screenshots are real captures of **https://samosafiles.vercel.app**, not
mockups. The mobile capture is 500 px wide because headless Chrome clips
narrower window sizes; the app's CSS supports 320 px and up.

---

## 6. `.github/workflows/` - CI

| File | Responsibility |
|---|---|
| `.github/workflows/ci.yml` | On push/PR to `main` and manual dispatch: checkout, Node 22 with npm cache, `npm ci`, `npm run typecheck`, `npm run build`, print bundle sizes, upload `dist` as an artifact (14 days) |

Details:

- `permissions: contents: read` keeps the token least-privileged.
- `concurrency` cancels superseded runs on the same ref.
- `timeout-minutes: 15` prevents hung installs from burning minutes.
- The artifact name is `samosafiles-dist`.
- The workflow does **not** deploy. Vercel deploys from the GitHub integration
  (or the CLI), which keeps CI fast and avoids storing a Vercel token.

---

## 7. Generated or ignored files

These exist in a working copy but are **never committed**:

| Path | Created by | Why ignored |
|---|---|---|
| `node_modules/` | `npm install` / `npm ci` | Reproducible from the lockfile; huge |
| `dist/` | `npm run build` | Build output; attached to releases as a ZIP instead |
| `release/` | Local packaging | Release staging area |
| `.vercel/` | `vercel link` / `vercel` | Contains `projectId` and `orgId`; environment-specific |
| `.env`, `.env.*` | Local secrets | Never publish credentials |
| `.vscode/`, `.idea/` | Editors | Personal settings |
| `*.log` | npm/Vite | Noise |
| `coverage/`, `playwright-report/`, `test-results/` | Future test tooling | Generated |
| `.DS_Store`, `Thumbs.db`, `desktop.ini` | Operating systems | Noise |

The original working project may also contain an internal `prompt.txt`. It is
**not** part of this repository and must not be published.

---

## 8. Build output (`dist/`)

A production build emits:

```text
dist/
├── assets/
│   ├── index-<hash>.css
│   ├── index-<hash>.js
│   ├── jszip.min-<hash>.js
│   ├── pdfEngine-<hash>.js
│   ├── pdf.worker.min-<hash>.mjs
│   ├── logo-<hash>.png
│   └── logo_bg-<hash>.png
├── index.html
├── manifest.webmanifest
└── sw.js
```

Notes:

- `pdfEngine` and `jszip` are separate chunks because they are dynamically
  imported.
- The PDF.js worker is emitted as an `.mjs` asset and its URL is injected by
  Vite (`?url` import in `pdfEngine.ts`).
- Hashes change per build; do not hand-copy files between deployments.
- `dist/` is uploaded as CI artifact and zipped for the GitHub release, but is
  not committed to git.

---

## 9. Source size reference

Measured on the 2.0.0 tree:

| File | Bytes |
|---|---:|
| `src/App.tsx` | 54,077 |
| `src/engines/pdfEngine.ts` | 19,033 |
| `src/engines/imageEngine.ts` | 17,529 |
| `src/components/Icons.tsx` | 3,448 |
| `src/utils/fileUtils.ts` | 2,752 |
| `src/app.css` | 1,026 |
| `src/types/index.ts` | 861 |
| `src/main.tsx` | 367 |
| `src/vite-env.d.ts` | 38 |
| `src/assets/logo.png` | 1,508,744 |
| `src/assets/logo_bg.png` | 1,195,732 |
| `public/sw.js` | 987 |
| `public/manifest.webmanifest` | 262 |

The JavaScript/TypeScript source is about 100 KB unminified; the artwork is
about 2.7 MB. That ratio is why image optimization tops the roadmap.

---

## 10. Conventions

### Naming

| Kind | Convention | Example |
|---|---|---|
| React components | PascalCase | `App`, `FileRow`, `ResultRow` |
| Functions and variables | camelCase | `handleCompress`, `targetBytes` |
| Types and interfaces | PascalCase | `CompressorItem` |
| Constants | UPPER_SNAKE_CASE | `MAX_FILE_BYTES` |
| CSS tokens | kebab-case with prefix | `--color-samosa-500` |
| Docs | UPPER_SNAKE_CASE `.md` | `FILE_STRUCTURE.md` |

### Encoding and line endings

- UTF-8 without BOM for all text files.
- LF in the repository (`.gitattributes` normalizes CRLF on Windows).
- No smart quotes or typographic dashes in code strings; UI copy uses plain
  punctuation.
- Binary assets are marked `binary` so Git never rewrites them.

### Where new code goes

| Kind of code | Location |
|---|---|
| New UI state or interaction | `src/App.tsx` |
| Image algorithm or encoder | `src/engines/imageEngine.ts` |
| PDF algorithm or assembly | `src/engines/pdfEngine.ts` |
| Reusable pure helper | `src/utils/fileUtils.ts` |
| Shared type | `src/types/index.ts` |
| Icon | `src/components/Icons.tsx` |
| Global style or theme token | `src/app.css` |
| Static file with a stable URL | `public/` |
| Documentation | `docs/` |

### Adding a file checklist

1. Put it in the correct layer above.
2. Add its type/export where needed.
3. Update this file and, if user-visible, `CHANGELOG.md`.
4. Run `npm run typecheck` and `npm run build`.
5. Confirm no private sample, secret or `.vercel/` file entered the diff.

---

## 11. Related documents

- [ARCHITECTURE.md](ARCHITECTURE.md) - how the modules work together
- [UML.md](UML.md) - diagrams of the same structure
- [BUILDING.md](BUILDING.md) - commands and deployment
- [../README.md](../README.md) - project overview
