<div align="center">

<img src="docs/images/logo.png" width="112" alt="SamosaFiles mascot">

# SamosaFiles

**Compress any image or PDF to the size limit you need — entirely in your browser.**

[![Live app](https://img.shields.io/badge/live-samosafiles.vercel.app-f97316?style=flat-square)](https://samosafiles.vercel.app)
[![Release](https://img.shields.io/github/v/release/sanjay102432/samosa-pdf-compresser?style=flat-square&color=f97316&label=release)](https://github.com/sanjay102432/samosa-pdf-compresser/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/sanjay102432/samosa-pdf-compresser/ci.yml?style=flat-square&label=build)](https://github.com/sanjay102432/samosa-pdf-compresser/actions)
[![License](https://img.shields.io/github/license/sanjay102432/samosa-pdf-compresser?style=flat-square)](LICENSE)
[![React](https://img.shields.io/badge/React-18-61dafb?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-6-646cff?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)
[![Uploads](https://img.shields.io/badge/uploads-0-2ea44f?style=flat-square)](#privacy-and-permissions)

**[Live app](https://samosafiles.vercel.app)** · [Features](#features) · [How it works](#how-it-works) · [Architecture](#architecture) · [Comparison](#how-it-compares) · [Build](#build-from-source) · [FAQ](#faq-and-limitations)

</div>

![SamosaFiles banner](docs/images/banner.svg)

> [!NOTE]
> **SamosaFiles is browser-only.** Files are decoded, compressed and downloaded
> on your device. Nothing is uploaded, there is no account, and there is no
> analytics or tracking.

> [!TIP]
> Try it now: **https://samosafiles.vercel.app** — drop an image or PDF, pick
> 250 KB (or any value), and download the best quality that fits.

---

## Table of contents

<details open>
<summary><b>Open the map</b></summary>

- [Quick facts](#quick-facts)
- [What SamosaFiles is — and isn't](#what-samosafiles-is--and-isnt)
- [Screenshots](#screenshots)
- [Features](#features)
  - [Targets and formats](#targets-and-formats)
  - [Image compression](#image-compression)
  - [PDF compression](#pdf-compression)
  - [Batch, progress and downloads](#batch-progress-and-downloads)
  - [Privacy and PWA](#privacy-and-pwa)
- [How it works](#how-it-works)
  - [Image pipeline](#image-pipeline)
  - [PDF pipeline](#pdf-pipeline)
  - [PDF to images](#pdf-to-images)
  - [Image to PDF](#image-to-pdf)
- [Architecture](#architecture)
- [Component map](#component-map)
- [File structure](#file-structure)
- [UML](#uml)
- [How it compares](#how-it-compares)
  - [Where SamosaFiles wins](#where-samosafiles-wins)
  - [Where SamosaFiles loses](#where-samosafiles-loses)
  - [Choose by need](#choose-by-need)
- [Privacy and permissions](#privacy-and-permissions)
- [Install and use](#install-and-use)
- [Build from source](#build-from-source)
- [Deploy](#deploy)
- [Performance notes](#performance-notes)
- [FAQ and limitations](#faq-and-limitations)
- [Roadmap](#roadmap)
- [Documentation](#documentation)
- [Credits](#credits)
- [License](#license)

</details>

---

## Quick facts

| | |
|---|---|
| **Live app** | **https://samosafiles.vercel.app** |
| **Version** | `2.0.0` |
| **Stack** | React 18 · TypeScript 5 · Vite 6 · Tailwind CSS 4 |
| **Compression** | Canvas + `createImageBitmap` for images; PDF.js + pdf-lib for PDFs |
| **Processing** | **100% in the browser** — no server, no upload |
| **Input limit** | 100 MB per file |
| **PDF raster limit** | 150 pages per file |
| **Target range** | 1 KB to 100 MB per output file |
| **Output** | JPG, JPEG, PNG, WebP, PDF, and ZIP for batch download |
| **Accounts / uploads / analytics** | **none** |
| **License** | MIT |

The repository is named `samosa-pdf-compresser`; the product and website are
called **SamosaFiles**.

---

## What SamosaFiles is — and isn't

**It is** a focused utility that answers one question: *"make this file fit
under X"*. You drop an image or PDF, choose a limit and the formats you want,
and it returns the best quality it can that stays under the limit.

**It isn't** a full PDF editor, an image editor, a cloud drive or a converter
for every format. It does not merge, split, sign, OCR, annotate or store files.

That focus explains the design:

- **No backend.** Compression is CPU work on data you already have; uploading it
  would be slower and less private.
- **No account.** There is nothing to store, so there is nothing to sign in to.
- **One screen.** Input, settings and results live on one page.
- **Best effort is explicit.** If a target is impossible without destroying the
  file, the result is labelled **Best effort** rather than silently failing.
- **Originals win ties.** If recompression would make a file bigger, the
  original is kept and the result says so.

---

## Screenshots

Real screenshots of the deployed app (Chrome, empty state):

| Desktop | Compact |
|---|---|
| <img src="docs/images/screenshot-desktop.png" width="720" alt="SamosaFiles desktop interface"> | <img src="docs/images/screenshot-mobile.png" width="240" alt="SamosaFiles compact interface"> |

The desktop layout is a two-column workflow: **add files** on the left,
**size, formats and quality** on the right, results below. The compact layout
stacks the same cards into one column.

---

## Features

### Targets and formats

| Feature | Detail |
|---|---|
| **Presets** | 20 KB, 50 KB, 100 KB, 250 KB, 500 KB, 1 MB |
| **Custom target** | Any value from 1 KB to 100 MB, in KB or MB |
| **Image outputs** | JPG, JPEG, PNG, WebP — pick any combination |
| **PDF from image** | Select **PDF** to also embed the image in a one-page PDF |
| **Images from PDF** | Toggle "Also export each PDF page as an image" to get JPG/PNG/WebP per page |
| **Naming** | Outputs include the target, e.g. `photo-250KB.webp`; duplicates get `-2`, `-3` |
| **Already small files** | A file already under the target in a selected format is returned untouched |

### Image compression

- **Progressive halving** when downscaling, so text and edges stay clean instead
  of turning jagged in one giant resize.
- **JPEG/WebP quality search**: eight binary-search steps between the quality
  floor and 95%, always encoded from the **original decoded source**.
- **Dimension ladder**: 100% → 90% → 81% → … → 5%, with the quality search
  repeated at each step until the target fits.
- **PNG stays lossless**: quality is not faked; the search reduces dimensions
  instead.
- **Alpha handling**: JPEG flattens transparency onto white; PNG and WebP keep it.
- **Browser limits**: images are clamped to an 8192 px side and 32 megapixels,
  with a note when that happens.
- **GIF/SVG**: animated GIFs become a still image; SVGs are rasterized.

### PDF compression

- **Structural optimization first** with pdf-lib: metadata is stripped and
  object streams are used. If that fits, **text stays selectable**.
- **Rasterization fallback** with PDF.js when the target is smaller: pages are
  rendered to JPEG and re-embedded, then a scale/quality search finds the best
  fit.
- **Page cap**: up to 150 pages per file for rasterization or page export.
- **Honest notes**: the result says when text may no longer be selectable.
- **Password-protected PDFs** produce a clear "unlock it first" message.

### Batch, progress and downloads

- Add many files; they are processed **sequentially** to keep memory bounded.
- Per-file and per-format progress with the current stage.
- Results show format, original size, output size, percentage saved, pixel
  dimensions and encoder quality where relevant.
- **Download all (.zip)** bundles every output; a single result downloads
  directly.
- Changing the target size, formats or quality mode clears stale results so you
  never download a file made with old settings.

### Privacy and PWA

- **No uploads, no accounts, no cookies, no analytics.**
- The service worker caches the app shell so the tool can reopen offline after
  the first visit.
- Installable to the home screen via the web manifest.
- All third-party libraries are bundled; the page makes **no runtime calls** to
  external services.

---

## How it works

The app has two engines. `App.tsx` decides *what* to produce; the engines decide
*how* to hit the byte target.

```mermaid
flowchart TD
    A["User drops a file"] --> B{"Image or PDF?"}

    B -->|Image| C["Decode with createImageBitmap<br/>(fallback: img element)"]
    C --> D{"Same format and<br/>already under target?"}
    D -->|Yes| E["Keep the original"]
    D -->|No| F{"Requested format"}

    F -->|PNG| G["Lossless: binary search<br/>over dimensions"]
    F -->|JPG / WebP| H["For each scale step:<br/>binary search over quality"]
    G --> I["Best result under target"]
    H --> I
    I --> J["Blob + download"]

    B -->|PDF| K["Re-save with object streams<br/>and stripped metadata"]
    K --> L{"Under target?"}
    L -->|Yes| M["Optimized PDF<br/>text stays selectable"]
    L -->|No| N["Render pages with PDF.js<br/>(≤150 pages)"]
    N --> O["Scale search at 55% quality,<br/>then quality fine-tune"]
    O --> P["Rasterized PDF<br/>text may not be selectable"]
```

### Image pipeline

| Constant | Value | Meaning |
|---|---|---|
| Quality range | 5% – 95% | Hard encoder bounds |
| Quality search | 8 steps | Binary search for the highest fitting quality |
| Scale step | ×0.9 | 100%, 90%, 81%, … |
| Scale floor | 5% | Smallest allowed resize (JPG/WebP) |
| PNG scale floor | 0.5% | PNG has no quality knob |
| Browser side cap | 8192 px | Canvas safety limit |
| Browser pixel cap | 32 MP | Canvas safety limit |
| Default floor | 30% | Minimum quality in *Fit size limit* |
| Keep-quality floor | 85% | Minimum quality in *Keep quality* |
| Keep-quality preferred | 92% | Target quality for its resolution search |
| Keep-quality min scale | 50% | Never resize below half |

For JPEG and WebP, each candidate is rendered **once** to a canvas and encoded
repeatedly at different qualities. That avoids compounding compression artifacts
and keeps every quality step comparable. If even the floor quality does not fit
at a given size, the ladder drops to the next size.

### PDF pipeline

| Constant | Value |
|---|---|
| Maximum raster pages | 150 |
| Render side cap | 2000 px (≤40 pages) / 1400 px (>40 pages) |
| Render scale cap | 2× |
| Scale floor | 3% |
| Quality range | 5% – 92% |
| Scale-search quality | 55% |
| Search iterations | 6 (≤20 pages) / 4 (>20 pages) |
| Page-image export cap | 2400 px, ≤2.5× |
| Image-to-PDF overhead reserve | 2048 bytes |
| Image-to-PDF attempts | 4, shrinking ×0.7 |
| Image-to-PDF page cap | 1440 pt |

A cheap pixel heuristic (`totalPixels × 0.005`) skips the full-resolution search
when the target is obviously too small, which saves a lot of time on large PDFs.
The engine keeps the smallest candidate it has seen and falls back to the
original if recompression would enlarge it.

### PDF to images

When "Also export each PDF page as an image" is on, every page is rendered with
PDF.js at up to 2400 px, then passed to the **same image engine** with the
selected JPG/PNG/WebP formats. Each page gets its own target check. A 3-page PDF
with JPG selected yields three JPGs **plus** the compressed PDF.

### Image to PDF

The image is compressed as JPEG with a smaller internal target that leaves room
for PDF structure, embedded with pdf-lib, measured, and retried up to four times
if the final PDF is still too large. The PDF page keeps the image aspect ratio
and is capped at 1440 pt on the long side.

---

## Architecture

```mermaid
flowchart LR
    subgraph UI["UI layer · React"]
        APP["App.tsx<br/>state, queue, progress"]
        ROW["FileRow · ResultRow"]
        ICON["Icons.tsx"]
        CSS["app.css · Tailwind theme"]
    end

    subgraph CORE["Compression core"]
        IMG["imageEngine.ts"]
        PDF["pdfEngine.ts"]
        UTIL["fileUtils.ts"]
        TYPES["types/index.ts"]
    end

    subgraph PLATFORM["Browser platform"]
        CANVAS["Canvas 2D<br/>createImageBitmap"]
        PDFJS["PDF.js worker"]
        LIB["pdf-lib"]
        ZIP["JSZip · dynamic import"]
        SW["Service worker<br/>app-shell cache"]
        DL["Blob + a[download]"]
    end

    APP --> IMG
    APP -. "lazy import" .-> PDF
    PDF --> IMG
    PDF --> PDFJS
    PDF --> LIB
    APP --> UTIL
    APP --> TYPES
    APP --> ZIP
    APP --> DL
    IMG --> CANVAS
    PDF --> CANVAS
    SW --> APP
    ROW --> APP
    ICON --> ROW
    CSS --> APP
```

### Layers

| Layer | Files | Runs on | Owns |
|---|---|---|---|
| **UI** | `App.tsx`, `Icons.tsx`, `app.css`, `index.html` | main thread | layout, state, drag-and-drop, progress, results |
| **Orchestration** | `App.tsx` | main thread | queue, format fan-out, naming, keep-original rules |
| **Engines** | `imageEngine.ts`, `pdfEngine.ts` | main thread + PDF.js worker | target-size search, encoding, PDF assembly |
| **Utilities** | `fileUtils.ts`, `types/index.ts` | main thread | detection, formatting, IDs, downloads, shared types |
| **Platform** | Canvas, PDF.js, pdf-lib, JSZip | browser | decode, render, assemble, zip |
| **Offline** | `public/sw.js`, `manifest.webmanifest` | service worker | app-shell cache, installability |

The PDF engine is **lazy-loaded** on first PDF use (with one retry and a friendly
error), so visitors who only compress images never download pdf-lib or the
PDF.js worker.

### State and data flow

- A single `items: CompressorItem[]` array is the source of truth. Each item
  carries its file, kind, preview URL, status, progress, outputs and errors.
- Derived values (total input/output, savings, overall progress, error list) are
  computed with `useMemo`; no duplicate state.
- Changing the target, formats or quality mode maps every item through
  `clearResult()` so stale outputs disappear.
- Files are processed **sequentially**. Parallel compression would multiply
  peak canvas memory and freeze low-end devices.
- Object URLs are revoked on remove, clear and unmount.
- If recompression would make an image larger, the original is kept.
- If the original is already under the target in the requested format, it is
  kept untouched.

---

## Component map

| File | Size | Responsibility |
|---|---:|---|
| `src/App.tsx` | ~54 KB | Whole app: state, drag-and-drop, validation, sequential queue, per-format fan-out, progress, results, ZIP download, layout |
| `src/engines/imageEngine.ts` | ~17.5 KB | Decoding, progressive-halving resize, quality/scale binary searches, PNG lossless search, alpha handling, canvas-limit clamping |
| `src/engines/pdfEngine.ts` | ~19 KB | Structural PDF optimization, PDF.js rendering, rasterized PDF search, PDF→image export, image→PDF embedding |
| `src/utils/fileUtils.ts` | ~2.8 KB | Kind detection, size formatting, target parsing, names, IDs, blob download |
| `src/types/index.ts` | ~0.9 KB | Shared types for files, outputs, status and progress |
| `src/components/Icons.tsx` | ~3.4 KB | Inline SVG icon set (no icon dependency) |
| `src/app.css` | ~1 KB | Tailwind import, orange `samosa` palette, base styles |
| `src/main.tsx` | <1 KB | React root and production-only service-worker registration |
| `index.html` | <1 KB | Title, description, theme colour, manifest, favicon |
| `public/sw.js` | ~1 KB | App-shell cache, network-first with cache fallback |
| `public/manifest.webmanifest` | <1 KB | PWA name, colours, display mode |
| `vite.config.js` | <1 KB | React + Tailwind plugins, dev server on port 3000 |
| `tsconfig.json` | <1 KB | Strict TypeScript, ES2020, bundler resolution |

The detailed, line-by-line reference is in **[docs/FILE_STRUCTURE.md](docs/FILE_STRUCTURE.md)**.

---

## File structure

```text
samosa-pdf-compresser/
├── .github/
│   └── workflows/
│       └── ci.yml                   # npm ci → typecheck → build → artifact
├── docs/
│   ├── ARCHITECTURE.md              # deep dive: engines, state, memory, PWA
│   ├── FILE_STRUCTURE.md            # annotated every-file reference
│   ├── UML.md                       # component, class, sequence and state diagrams
│   ├── COMPARISON.md                # SamosaFiles vs 8 tools
│   ├── BUILDING.md                  # local dev, deploy, release, troubleshooting
│   └── images/
│       ├── logo.png                 # 256 px mascot for the README
│       ├── banner.svg               # repository banner
│       ├── screenshot-desktop.png   # real desktop screenshot
│       └── screenshot-mobile.png    # real compact screenshot
├── public/
│   ├── manifest.webmanifest         # PWA metadata
│   └── sw.js                        # service worker (app shell)
├── src/
│   ├── assets/
│   │   ├── logo.png                 # header mascot
│   │   └── logo_bg.png              # favicon / install icon
│   ├── components/
│   │   └── Icons.tsx                # inline SVG icons
│   ├── engines/
│   │   ├── imageEngine.ts           # image target-size engine
│   │   └── pdfEngine.ts             # PDF engine + conversions
│   ├── types/
│   │   └── index.ts                 # shared types
│   ├── utils/
│   │   └── fileUtils.ts             # detection, naming, download helpers
│   ├── App.tsx                      # the whole UI and orchestration
│   ├── app.css                      # Tailwind + theme
│   ├── main.tsx                     # entry point
│   └── vite-env.d.ts                # Vite types
├── .gitattributes
├── .gitignore
├── CHANGELOG.md
├── CONTRIBUTING.md
├── LICENSE
├── README.md
├── SECURITY.md
├── THIRD_PARTY_NOTICES.md
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
└── vite.config.js
```

Generated and ignored: `node_modules/`, `dist/`, `.vercel/`, logs and OS files.

---

## UML

A simplified view; the full diagrams — including PDF→image, image→PDF and the
item lifecycle — are in **[docs/UML.md](docs/UML.md)**.

```mermaid
classDiagram
    direction LR

    class App {
        -items: CompressorItem[]
        -targetValue: string
        -unit: SizeUnit
        -imageFormats: ImageOutputFormat[]
        -qualityMode: QualityMode
        -processing: boolean
        +addFiles(files)
        +handleCompress()
        +handleDownloadAll()
        +clearAll()
    }

    class CompressorItem {
        +id: string
        +file: File
        +kind: FileKind
        +status: ItemStatus
        +progress: number
        +outputs: CompressionOutput[]
        +errors: string[]
    }

    class CompressionOutput {
        +name: string
        +blob: Blob
        +mime: string
        +originalSize: number
        +hitTarget: boolean
        +width: number
        +height: number
    }

    class ImageEngine {
        +compressImageToTarget(file, target, format, onProgress, options)
        +compressCanvasToTarget(canvas, target, format, onProgress, options)
    }

    class PdfEngine {
        +compressPdfToTarget(file, target, onProgress)
        +renderPdfPagesToImages(file, format, target, onProgress, options)
        +compressImageToPdfTarget(file, target, onProgress, options)
    }

    class FileUtils {
        +detectKind(file) FileKind
        +formatFileSize(bytes) string
        +parseTargetBytes(value, unit) number
        +downloadBlob(blob, name)
    }

    App --> CompressorItem
    CompressorItem --> CompressionOutput
    App --> ImageEngine
    App ..> PdfEngine : lazy import
    PdfEngine --> ImageEngine
    App --> FileUtils
```

The item lifecycle and error handling are explicit:

```mermaid
stateDiagram-v2
    [*] --> ready
    ready --> working: Compress
    working --> done: at least one output
    working --> error: every output failed
    done --> ready: target/formats change
    error --> ready: target/formats change
    ready --> [*]: remove file
```

---

## How it compares

> **Method.** The table reflects publicly documented behaviour and typical free
> tiers. Vendors change limits often; verify anything important on their site.
> This is not a controlled lab benchmark. SamosaFiles' capabilities are taken
> from its source and build.

| | **SamosaFiles** | iLovePDF | Smallpdf | TinyPNG | Squoosh | Adobe Acrobat online | PDF24 | Stirling PDF |
|---|---|---|---|---|---|---|---|---|
| **Runs on your device** | **Yes** | No (upload) | No (upload) | No (upload) | **Yes** | No (upload) | No (upload) / desktop app | Yes, if self-hosted |
| **Account required** | **No** | Optional | Optional | No | No | Optional | No | No |
| **Exact target size (e.g. ≤250 KB)** | **Yes** | No (levels) | No (levels) | No | No | No (levels) | No (levels) | No (levels) |
| **Images → JPG/PNG/WebP** | **Yes** | Yes | Yes | PNG/JPG/WebP | **Yes (+AVIF)** | Yes | Yes | Partial |
| **PDF → PDF under a size** | **Yes** | Yes | Yes | — | — | Yes | Yes | Yes |
| **PDF → page images** | **Yes** | Yes | Yes | — | — | Yes | Yes | Yes |
| **Images → PDF** | **Yes** | Yes | Yes | — | — | Yes | Yes | Yes |
| **Batch + ZIP** | **Yes** | Yes (limits) | Yes (limits) | Partial | No | Partial | Yes | Yes |
| **Works offline / PWA** | **Yes (app shell)** | No | No | No | **Yes** | No | Desktop app only | Self-hosted |
| **Open source** | **Yes, MIT** | No | No | No | **Yes** | No | No | **Yes** |
| **Price** | **Free** | Freemium | Freemium | Free/paid | Free | Freemium | Free | Free (self-host) |

### Where SamosaFiles wins

- **Target-first, not level-first.** "Under 250 KB" is the primary control; the
  engine searches scale and quality until it fits, instead of offering
  "low/medium/high".
- **Private by construction.** There is no upload endpoint to leak, log or
  retain. DevTools shows no request carrying file data.
- **No account, no quota, no watermark, no file-count limit.**
- **Images and PDFs in one place**, including PDF→image and image→PDF.
- **Honest results.** Under target is green; an impossible target is labelled
  **Best effort**, with the reason.
- **Small, auditable codebase.** One page, two engines, six utilities; MIT.

### Where SamosaFiles loses

- **Not a document suite.** No merge, split, sign, OCR, annotate, unlock,
  rotate or office conversion.
- **PDF rasterization loses selectable text** when a very small target forces
  page re-rendering.
- **No cloud storage or share links.** Results live in the tab until downloaded.
- **No server-side muscle.** Very large PDFs are bounded by device memory; the
  raster path is capped at 150 pages.
- **Format support follows the browser.** HEIC, TIFF and some rare formats may
  not decode everywhere.
- **Large first load.** The artwork and PDF.js worker dominate the bundle; see
  [Performance notes](#performance-notes).

### Choose by need

| If you want… | Choose |
|---|---|
| A file that must be **under an exact size** | **SamosaFiles** |
| No upload of sensitive documents | **SamosaFiles** or Squoosh (images only) |
| Merge, split, sign or OCR PDFs | iLovePDF, Smallpdf, Adobe or Stirling PDF |
| Best-in-class PNG/JPEG optimisation with AVIF | Squoosh or TinyPNG |
| Self-hosted PDF toolbox for a team | Stirling PDF |
| One-off conversion without installing anything | **SamosaFiles** |

The longer version, with per-tool notes, is in
**[docs/COMPARISON.md](docs/COMPARISON.md)**.

---

## Privacy and permissions

SamosaFiles has **no backend**. After the static files load, every operation is
local.

| Item | Behaviour |
|---|---|
| **File upload** | None. Files stay in the tab as `File`/`Blob` objects. |
| **Analytics / telemetry** | None. No Google Analytics, no Sentry, no pixels. |
| **Cookies** | None set by the app. |
| **Accounts** | None. |
| **Third-party requests** | None at runtime; all libraries are bundled. |
| **Service worker** | Caches the app shell and static assets for offline reuse. |
| **Downloads** | Generated locally with object URLs and `<a download>`. |
| **Browser permissions** | Only the file picker. No camera, microphone, location or clipboard access. |

**What to check yourself:** open DevTools → Network, compress a file, and
confirm no request body contains the file. The only traffic should be the
initial page load.

Report a privacy or security problem through the process in
**[SECURITY.md](SECURITY.md)**.

---

## Install and use

### Use the hosted app

1. Open **https://samosafiles.vercel.app**.
2. Drop one or more images/PDFs (up to 100 MB each) or browse.
3. Pick a preset or type a custom limit.
4. Select output formats. For PDFs, optionally enable page-image export.
5. Choose **Fit size limit** or **Keep quality**.
6. Press **Compress**.
7. Download each result, or **Download all (.zip)**.

On mobile you can use the browser's **Add to Home screen**; the manifest and
service worker make it behave like an app.

### Self-host

The build is a static `dist/` folder. Any static host works (Netlify, Cloudflare
Pages, GitHub Pages, S3, nginx). See [Deploy](#deploy).

---

## Build from source

Requirements: **Node.js 20+** (22 recommended) and npm.

```bash
git clone https://github.com/sanjay102432/samosa-pdf-compresser.git
cd samosa-pdf-compresser

npm ci               # reproducible install from package-lock.json
npm run dev          # http://localhost:3000
npm run typecheck    # tsc --noEmit
npm run build        # production build in dist/
npm run preview      # serve dist/ locally
```

`npm run build` warns about chunks over 500 KB. That is expected: the PDF engine
(~804 KB) and its worker (~1.38 MB) are separate chunks, lazy-loaded only when a
PDF is used.

Full details, including release steps and troubleshooting, are in
**[docs/BUILDING.md](docs/BUILDING.md)**.

---

## Deploy

The live site is deployed on **Vercel**:
**https://samosafiles.vercel.app**.

### Vercel dashboard

1. Push this repository to GitHub.
2. Vercel → **Add New… → Project** → import `samosa-pdf-compresser`.
3. Framework preset: **Vite**.
4. Root directory: `./` (the app is at the repository root).
5. Build command: `npm run build`; output directory: `dist`.
6. Deploy.

Vercel then deploys every push to `main` and gives preview URLs for pull
requests.

### Vercel CLI

```bash
npm i -g vercel
vercel          # link/preview
vercel --prod   # production
```

### Any static host

```bash
npm run build
# upload the contents of dist/
```

There is no client-side router, so no SPA rewrite rule is required. Serve over
HTTPS so the service worker can register (localhost is exempt).

> [!IMPORTANT]
> `npm run build` requires the PDF.js worker to be emitted from the bundle. Do
> not copy `dist/` between deployments by hand; rebuild so hashed filenames and
> the worker stay in sync.

---

## Performance notes

Measured from a local production build on 2026-12-01:

| Asset | Size | Notes |
|---|---:|---|
| `pdf.worker.min-*.mjs` | ~1.38 MB | Only fetched when a PDF is opened |
| `pdfEngine-*.js` | ~804 KB (289 KB gzip) | Lazy-loaded on first PDF use |
| `logo-*.png` | ~1.51 MB | Artwork; displayed at 44 px in the header |
| `logo_bg-*.png` | ~1.20 MB | Artwork; used as the favicon |
| `index-*.js` | ~187 KB (59 KB gzip) | App, React, utilities |
| `index-*.css` | ~30 KB (6.4 KB gzip) | Tailwind output |

The two artwork PNGs are the **largest first-load cost**. Resizing them to the
displayed sizes (for example 256 px and 128 px) would cut roughly **2.6 MB**
from the initial download with no visible difference. This is listed first on
the roadmap; the source artwork is intentionally kept at full resolution in this
release.

Other choices that keep the app responsive:

- PDF engine lazy-loaded, with one retry and a clear error.
- Sequential file processing to bound memory.
- Canvases released after each page; object URLs revoked.
- Runtime caching via the service worker for repeat visits.
- No animation libraries, icon packages or CSS frameworks beyond Tailwind.

---

## FAQ and limitations

<details>
<summary><b>Are my files uploaded anywhere?</b></summary>

No. The app has no upload code and no backend. All processing uses browser APIs
on your device. You can verify with DevTools → Network.
</details>

<details>
<summary><b>Does it work offline?</b></summary>

After the first visit, the service worker caches the app shell and static
assets, so the tool can reopen without a connection. The first load and updates
need network access.
</details>

<details>
<summary><b>Why is the result marked "Best effort"?</b></summary>

The target was too small to reach without unacceptable quality loss, or you used
**Keep quality**, which deliberately refuses to drop below its quality and
resolution floor. The result is the best the engine could do; choose a larger
target or switch to **Fit size limit**.
</details>

<details>
<summary><b>Why did the PDF lose selectable text?</b></summary>

Very small targets force page rasterization: pages are rendered to images and
re-embedded. Text becomes part of the image. If structural optimization alone
fits, text stays selectable and the app says so.
</details>

<details>
<summary><b>Why is the PDF limited to 150 pages for some operations?</b></summary>

Rasterizing and exporting every page is memory- and time-intensive. Split larger
documents first. Structural optimization still works for larger PDFs.
</details>

<details>
<summary><b>Why does JPG and JPEG produce the same data?</b></summary>

They are the same format; only the file extension differs. Both options exist
because people search for both.
</details>

<details>
<summary><b>Why is a multi-format result larger than the original?</b></summary>

Choosing several formats creates several files from one source. Each individual
file aims to be under the target, but the combined output can exceed the input.
</details>

<details>
<summary><b>Why won't my HEIC/TIFF file open?</b></summary>

Decoding depends on the browser's image support. Chrome, Edge and Firefox do not
decode every HEIC/TIFF variant. Convert to JPG/PNG/WebP first, or use Safari
where HEIC support is better.
</details>

<details>
<summary><b>Can I compress a password-protected PDF?</b></summary>

Not yet. Unlock it in a PDF reader first, then compress it.
</details>

<details>
<summary><b>Is the target a hard guarantee?</b></summary>

It is a hard guarantee when technically possible in **Fit size limit** mode. If
the target is below what the format can represent, the result is the smallest
usable file and is labelled **Best effort**.
</details>

<details>
<summary><b>Why does an animated GIF become still?</b></summary>

The image engine works on a single canvas frame. Animation is not preserved.
</details>

<details>
<summary><b>Where is the source code?</b></summary>

**https://github.com/sanjay102432/samosa-pdf-compresser** — MIT licensed.
</details>

---

## Roadmap

- [ ] Resize the 1.5 MB and 1.2 MB artwork PNGs (largest first-load win)
- [ ] Automated browser tests for the image and PDF engines
- [ ] Move heavy image encoding into a Web Worker
- [ ] Optional ZIP compression (currently `STORE` for speed)
- [ ] PDF merge/split and page range selection
- [ ] Per-platform presets (for example 2 MB upload limits)
- [ ] Dark mode
- [ ] Drag-to-reorder the queue
- [ ] Save settings between visits (local only)

---

## Documentation

| Document | What's inside |
|---|---|
| **[ARCHITECTURE.md](docs/ARCHITECTURE.md)** | Layers, state flow, image/PDF algorithms, memory, service worker, security and performance |
| **[FILE_STRUCTURE.md](docs/FILE_STRUCTURE.md)** | Every file and directory, what generates it and what is ignored |
| **[UML.md](docs/UML.md)** | Component, class, sequence and state diagrams |
| **[COMPARISON.md](docs/COMPARISON.md)** | Feature matrix vs 8 tools, per-tool notes, trade-offs |
| **[BUILDING.md](docs/BUILDING.md)** | Local development, build, deploy, release and troubleshooting |
| **[CHANGELOG.md](CHANGELOG.md)** | Version history |
| **[CONTRIBUTING.md](CONTRIBUTING.md)** | Code style, compression invariants, PR checklist |
| **[SECURITY.md](SECURITY.md)** | Reporting and threat model |
| **[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)** | Library licenses |

---

## Credits

- **React**, **Vite**, **TypeScript** and **Tailwind CSS** — the UI and build.
- **pdf-lib** — PDF assembly and structural optimization.
- **PDF.js** — rendering PDF pages.
- **JSZip** — batch download.
- Everyone who tests with awkward real-world files and reports what breaks.

SamosaFiles is not affiliated with iLovePDF, Smallpdf, TinyPNG, Squoosh, Adobe,
PDF24, Stirling PDF or any browser vendor.

---

## License

**MIT** — see **[LICENSE](LICENSE)**. Third-party libraries keep their own
licenses; see **[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)**.

If you deploy your own copy, keep the MIT notice. The site is free to use.
