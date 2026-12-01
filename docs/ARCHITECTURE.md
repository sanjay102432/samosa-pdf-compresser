# Architecture

This document explains how SamosaFiles is put together: the layers, the data
model, the two compression engines, the search strategies that hit a byte
target, and the browser constraints that shaped the design.

- Product: **SamosaFiles**
- Live app: **https://samosafiles.vercel.app**
- Repository: `samosa-pdf-compresser`
- Stack: React 18, TypeScript 5, Vite 6, Tailwind CSS 4

---

## 1. Design goals

SamosaFiles exists to answer one question: *make this file fit under X bytes*.
Every architectural choice follows from that.

| Goal | Consequence |
|---|---|
| **Private by construction** | No backend, no upload endpoint, no analytics. Compression runs on data already in the tab. |
| **Target-first** | The byte limit is the primary input. The engines search quality and resolution to fit it, instead of offering vague low/medium/high levels. |
| **Honest output** | If a target is impossible, the result is labelled **Best effort** with a reason. Originals are kept when recompression would enlarge them. |
| **Small surface** | One page, two engines, one utility module. No router, no state library, no UI kit. |
| **Bounded memory** | Files are processed sequentially; canvases and object URLs are released promptly. |
| **Cheap first load** | The PDF engine (pdf-lib, PDF.js, worker) is lazy-loaded only when a PDF is involved. |

### Non-goals

SamosaFiles is not a PDF editor, an image editor, a cloud drive, an OCR tool,
or a universal converter. Merge, split, sign, annotate, unlock and office
conversion are deliberately out of scope.

---

## 2. Runtime topology

The shipped product is a static bundle. There is no application server.

```mermaid
flowchart TB
    subgraph Browser["User's browser (one tab)"]
        direction TB
        UI["React UI<br/>App.tsx"]
        IMG["imageEngine.ts"]
        PDF["pdfEngine.ts<br/>(lazy chunk)"]
        UTIL["fileUtils.ts<br/>types/index.ts"]
        CANVAS["Canvas 2D +<br/>createImageBitmap"]
        WORKER["PDF.js Web Worker"]
        LIB["pdf-lib"]
        ZIP["JSZip<br/>(dynamic import)"]
        SW["Service worker<br/>app-shell cache"]
        DL["Blob + &lt;a download&gt;"]
    end

    HOST["Static host<br/>(Vercel / any CDN)"]
    USER["User files<br/>(local disk)"]

    HOST -- "HTML, JS, CSS,<br/>worker, images" --> UI
    USER -- "drag & drop / file picker" --> UI
    UI --> IMG
    UI -. "import()" .-> PDF
    PDF --> IMG
    IMG --> CANVAS
    PDF --> CANVAS
    PDF --> WORKER
    PDF --> LIB
    UI --> UTIL
    UI --> ZIP
    UI --> DL
    SW --> UI
```

The only network traffic is the initial page load (and cached asset revalidation).
No request ever carries file data.

---

## 3. Layers and boundaries

| Layer | Files | Runs on | Responsibility |
|---|---|---|---|
| **Document** | `index.html` | browser | Title, description, theme colour, manifest, favicon, React mount point |
| **Entry** | `src/main.tsx` | main thread | Create the React root, import global CSS, register the service worker in production |
| **UI** | `src/App.tsx`, `src/components/Icons.tsx`, `src/app.css` | main thread | Layout, controls, drag-and-drop, progress, results, errors |
| **Orchestration** | `src/App.tsx` | main thread | Validation, queue, format fan-out, naming, keep-original rules, ZIP |
| **Engines** | `src/engines/imageEngine.ts`, `src/engines/pdfEngine.ts` | main thread + worker | Decode, resize, encode, target-size search, PDF assembly |
| **Utilities** | `src/utils/fileUtils.ts`, `src/types/index.ts` | main thread | Kind detection, formatting, target parsing, IDs, naming, downloads, shared types |
| **Platform** | Canvas, `createImageBitmap`, PDF.js, pdf-lib, JSZip | browser | Decoding, rendering, PDF object assembly, ZIP generation |
| **Offline** | `public/sw.js`, `public/manifest.webmanifest` | service worker | App-shell cache and installability |

### Why the PDF engine is a separate chunk

`pdfEngine.ts` imports `pdf-lib` (about 300 KB minified) and `pdfjs-dist`
(about 800 KB minified) plus a 1.38 MB worker. Visitors who only compress
images should not pay for that. `App.tsx` holds a single module promise:

```ts
let pdfEnginePromise: Promise<typeof import('./engines/pdfEngine')> | null = null;

async function loadPdfEngine() {
  if (!pdfEnginePromise) {
    pdfEnginePromise = import('./engines/pdfEngine').catch(async () => {
      pdfEnginePromise = null;
      await new Promise((resolve) => window.setTimeout(resolve, 500));
      try {
        return await import('./engines/pdfEngine');
      } catch {
        throw new Error(
          'The PDF tools could not load. Reload the page and try again; your file has not been uploaded.'
        );
      }
    });
  }
  return pdfEnginePromise;
}
```

Properties:

- **One import attempt in flight** at a time; concurrent callers share it.
- **One retry** after 500 ms to survive a transient chunk fetch failure.
- **A failed promise is cleared**, so a later action can try again.
- The error message explicitly says the file was **not uploaded**, which is
  true and reassuring.

---

## 4. Data model

The shared types live in `src/types/index.ts`.

```ts
type FileKind = 'image' | 'pdf';
type SizeUnit = 'KB' | 'MB';
type ItemStatus = 'ready' | 'working' | 'done' | 'error';
type ImageFormat = 'jpg' | 'jpeg' | 'png' | 'webp';
type ImageOutputFormat = ImageFormat | 'pdf';
type QualityMode = 'balanced' | 'quality';

interface ProgressUpdate { percent: number; stage: string; }

interface CompressionOutput {
  id: string;
  name: string;
  blob: Blob;
  mime: string;
  originalSize: number;
  targetBytes: number;
  hitTarget: boolean;
  note?: string;
  width?: number;
  height?: number;
  quality?: number;
  pageCount?: number;
}

interface CompressorItem {
  id: string;
  file: File;
  kind: FileKind;
  preview?: string;      // object URL for image thumbnails
  status: ItemStatus;
  progress: number;      // 0-100
  stage?: string;        // human-readable current step
  outputs: CompressionOutput[];
  errors: string[];
}
```

Design notes:

- **`File` is the source of truth for bytes.** Outputs are `Blob`s; nothing is
  written back to disk until the user downloads.
- **`hitTarget` is not the same as "under the original".** It means the output
  is at or below the requested byte target. A best-effort result can be smaller
  than the input yet still `hitTarget: false`.
- **`note` carries the explanation** shown next to a result ("Already under
  your target", "Text may no longer be selectable", etc.).
- **`quality` is optional** because PNG has no quality knob and kept originals
  have no encoder setting.
- **`pageCount`** distinguishes PDF outputs from image outputs.

---

## 5. Orchestration and state flow

### Single source of truth

`App.tsx` owns one array:

```ts
const [items, setItems] = useState<CompressorItem[]>([]);
```

Everything else is derived with `useMemo` or a reduce:

| Derived value | How |
|---|---|
| `outputs` | `items.flatMap(item => item.outputs)` |
| `itemsWithOutputs` | `items.filter(item => item.outputs.length > 0)` |
| `errorEntries` | Flat map of per-item errors with stable ids |
| `totalInputSize` | Sum of `item.file.size` |
| `totalOriginal` | Sum of input sizes for items that produced output |
| `totalOutput` | Sum of output blob sizes |
| `savedPercent` | `1 - totalOutput / totalOriginal`, clamped at 0 |
| `overallProgress` | Completed items plus the working item's fraction |

There is no duplicate copy of these values in state, so they cannot drift.

### Adding files

`addFiles` is the only entry point for drag-and-drop and the file picker.

1. Ignore the action while processing.
2. Build a dedupe key from `name:size:lastModified`.
3. Reject files that are neither image nor PDF (`detectKind`).
4. Reject files over **100 MB**.
5. Reject duplicates already in the queue or earlier in the same drop.
6. Create a preview object URL for images only.
7. Append accepted items and surface rejected-file messages.

Adding more files **clears existing results** (`clearResult`) because the
settings are shared across the queue.

### Settings invalidation

Results are only valid for the settings that produced them. Changing any of
these maps every item through `clearResult()`:

- target size (via `useEffect` on `targetBytes`)
- selected image formats
- quality mode
- PDF page-export toggle

The target effect also clears the banner error. Unit changes are converted so
the byte value is preserved (250 KB becomes 0.24 MB, not 250 MB).

### The compression queue

`handleCompress` processes items **sequentially** with `for...of`. For each
item:

1. Mark it `working`, reset progress, outputs and errors.
2. Clear every other item's stale result.
3. Fan out by kind:
   - **PDF**: always produce a compressed PDF; optionally produce page images
     for each selected non-PDF format.
   - **Image**: produce one output per selected format (`jpg`, `jpeg`, `png`,
     `webp`, `pdf`).
4. Wrap each task in `try/catch` so one failed format does not lose the others.
5. Mark the item `done` if at least one output exists, otherwise `error`.
6. Keep `problems` as per-item error strings.

Sequential processing is deliberate: parallel canvas work multiplies peak
memory and can freeze low-end phones.

### Format fan-out

For an image with `jpg` and `webp` selected, the loop runs twice. Progress is
mapped into a slice of the item's 0-100 range:

```ts
((index + percent / 100) / formats.length) * 100
```

So the first format owns 0-50%, the second 50-100%, and the stage label is
prefixed with the format (`JPG · Finding the best quality...`).

### Naming

Output names are built from the base name plus a target label:

| Input | Target | Formats | Output |
|---|---|---|---|
| `photo.png` | 250 KB | JPG | `photo-250KB.jpg` |
| `photo.png` | 250 KB | JPG + WebP | `photo-250KB.jpg`, `photo-250KB.webp` |
| `scan.pdf` | 1 MB | PDF + JPG pages | `scan-1MB.pdf`, `scan-page-1-1MB.jpg`, ... |
| `photo.jpg` | 250 KB | JPG, already 90 KB | `photo.jpg` (kept original) |

`uniqueName` appends `-2`, `-3`, ... before the extension when two outputs
would collide.

### Keep-original rules

Two separate rules protect users from worse files:

1. **Already small enough, same format.** If the input is already under the
   target and is the requested format, it is returned untouched.
2. **Compression would enlarge it.** If the encoded result is not smaller than
   the input (same format), the original is kept and the note says why.

This is why a heavily optimized JPEG can come back byte-identical.

### Download all

- One output: download it directly, no ZIP.
- Multiple outputs: dynamically import JSZip, add every blob under its output
  name, generate with `compression: 'STORE'`, and download a file named
  `samosafiles-<target>-<count>-files.zip`.
- `STORE` is used because the payloads are already compressed images/PDFs;
  deflate would cost time for little gain.

---

## 6. Image engine

Source: `src/engines/imageEngine.ts`.

### 6.1 Constants

| Constant | Value | Purpose |
|---|---:|---|
| `MAX_SIDE` | 8192 px | Safe canvas side limit across browsers |
| `MAX_PIXELS` | 32,000,000 | Safe canvas area limit |
| `MIN_QUALITY` | 0.05 | Hard encoder floor |
| `MAX_QUALITY` | 0.95 | Encoder ceiling (avoids huge files at 1.0) |
| `DEFAULT_PREFERRED_QUALITY` | 0.85 | Default starting point for keep-quality mode |
| `DEFAULT_QUALITY_FLOOR` | 0.30 | Minimum quality in fit-size mode |
| `MIN_SCALE` | 0.05 | Smallest resize for JPG/JPEG/WebP |
| `MIN_PNG_SCALE` | 0.005 | PNG can go smaller because it has no quality knob |
| `QUALITY_ITERATIONS` | 8 | Binary-search steps for quality |
| `SCALE_ITERATIONS` | 8 | Binary-search steps for PNG scale |

Fit-size mode passes `undefined` options and therefore uses the defaults.
Keep-quality mode passes:

```ts
{ qualityFloor: 0.85, preferredQuality: 0.92, minScale: 0.5 }
```

### 6.2 Decoding

```ts
if (typeof createImageBitmap === 'function') {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  // use bitmap, close it later
} else {
  // <img> element fallback, needed for SVG and some browsers
}
```

- `imageOrientation: 'from-image'` respects EXIF orientation, so phone photos
  are not sideways.
- The `<img>` fallback covers formats that `createImageBitmap` refuses (notably
  SVG in some browsers).
- `dispose()` closes the bitmap or revokes the object URL in a `finally` block.
- If dimensions are unreadable, the user gets a concrete message naming
  JPG/PNG/WebP.

### 6.3 Canvas safety clamp

Before any search:

```ts
const limitScale = Math.min(
  1,
  MAX_SIDE / Math.max(baseWidth, baseHeight),
  Math.sqrt(MAX_PIXELS / (baseWidth * baseHeight))
);
```

If the source exceeds 8192 px on a side or 32 MP, it is scaled down once and a
note is appended: *"The image was scaled down to fit browser canvas limits."*
This prevents silent blank canvases on very large inputs.

### 6.4 Progressive halving

A single giant `drawImage` downscale produces harsh aliasing. The engine halves
the source repeatedly until it is within 2x of the target, then draws the final
step:

```ts
while (currentWidth > target.width * 2 || currentHeight > target.height * 2) {
  nextWidth = max(target.width, round(currentWidth / 2));
  nextHeight = max(target.height, round(currentHeight / 2));
  // draw current into a step canvas with high smoothing
}
targetContext.drawImage(current, 0, 0, target.width, target.height);
```

The cost is a few extra temporary canvases; the benefit is visibly cleaner text
and edges, which matters most for screenshots and scanned documents.

### 6.5 Quality search (JPG / JPEG / WebP)

For a fixed output size, `bestQualityAtSize` does:

1. Render the source **once** into a canvas at the candidate dimensions.
   - JPEG gets a white background so transparency is flattened predictably.
   - PNG/WebP keep alpha.
2. Encode at the quality floor.
   - If even the floor is too large, return `null` and let the caller drop to a
     smaller size.
3. Encode at the ceiling.
   - If the ceiling fits, return it immediately (best possible quality).
4. Otherwise binary-search between floor and ceiling for 8 iterations,
   remembering the **largest quality that still fits**.

Because every encode comes from the same canvas built from the **original
decoded source**, compression artifacts never compound across attempts. This is
the single most important quality decision in the engine.

### 6.6 Scale ladder

If the quality search cannot fit at the current size, the engine walks down:

```ts
for (let step = 0; step <= 12 && scale >= minScale; step += 1) {
  // try (baseWidth * scale, baseHeight * scale)
  scale = Math.max(minScale, scale * 0.9);
}
```

That is 100%, 90%, 81%, 72.9%, ... down to the floor. At each rung it repeats
the quality search. The first rung that fits wins, which is the largest
resolution that stays under the target.

While walking, it remembers the smallest result seen. If nothing fits, that
result is returned with `hitTarget: false` and a note explaining the target was
too small.

### 6.7 PNG

PNG has no quality parameter, so pretending to lower "quality" would be
dishonest. `bestPngAtSize` instead searches **dimensions**:

1. Encode at full size. If it fits, return it losslessly.
2. Encode at the scale floor. If even that is too large, return `null`.
3. Binary-search scale for 8 iterations, keeping the largest dimensions that
   fit.

The floor is 0.5% instead of 5%, because a small PNG may still be the only way
to hit a tiny target. The UI note says: *"PNG is lossless; when needed, its size
is reduced by lowering the resolution."*

### 6.8 Alpha and format notes

| Source | Output | Behaviour | Note |
|---|---|---|---|
| Transparent PNG | JPG/JPEG | Alpha flattened onto white | "Transparent areas were flattened onto white." |
| Transparent PNG | PNG | Alpha preserved | Lossless |
| Transparent PNG | WebP | Alpha preserved | Usually smaller than PNG |
| GIF | Any | First frame only | "Animated GIFs are compressed to a still image." |
| SVG | Any | Rasterized at intrinsic size | "The SVG was rasterized into a regular image." |
| HEIC/TIFF | Any | Browser-dependent | Clear failure if undecodable |

WebP is feature-detected once (`supportsWebpEncoding`) by encoding a 1x1
canvas and checking the resulting MIME type. If the browser cannot encode WebP,
the engine throws an actionable message instead of returning a mislabelled
file.

### 6.9 Progress reporting

The engine reports percentages at stage boundaries:

- 3% reading, 8% start of search, 8-90% search, 100% done.
- Within a rung, the quality fraction is folded into the rung's slice.
- PNG reports 8% for the full-size test and 8-90% for the scale search.

Progress is advisory. It never gates correctness.

### 6.10 Result semantics

`ImageCompressionResult` returns the blob, MIME, extension, final dimensions,
`hitTarget`, optional `quality`, and optional `note`. `App.tsx` adds naming,
keep-original handling and target labels.

---

## 7. PDF engine

Source: `src/engines/pdfEngine.ts`.

### 7.1 Constants

| Constant | Value | Purpose |
|---|---:|---|
| `MAX_RASTER_PAGES` | 150 | Hard cap for rasterization and page export |
| `MIN_SCALE` | 0.03 | Smallest raster scale |
| `MIN_QUALITY` | 0.05 | JPEG quality floor |
| `MAX_QUALITY` | 0.92 | JPEG quality ceiling |
| `SCALE_SEARCH_QUALITY` | 0.55 | Fixed quality used while searching scale |
| `MAX_PDF_PAGE_SIDE` | 1440 pt | Long-side cap for image-to-PDF pages |
| `PDF_IMAGE_ATTEMPTS` | 4 | Image-to-PDF retry count |
| `PDF_OVERHEAD_BYTES` | 2048 | Space reserved for PDF structure |
| `PDF_PAGE_IMAGE_SIDE_CAP` | 2400 px | Render cap for PDF-to-image |
| `PDF_PAGE_IMAGE_MAX_SCALE` | 2.5x | Render scale cap for PDF-to-image |

Iterations and render caps adapt to page count:

| Pages | Quality iterations | Scale iterations | Render side cap |
|---:|---:|---:|---:|
| ≤ 20 | 6 | 6 | 2000 px |
| 21-40 | 6 | 6 | 2000 px |
| > 40 | 4 | 4 | 1400 px |

The render scale is `min(2, sideCap / longestSide)`, so a small page is not
upscaled beyond 2x and a large page is brought under the cap.

### 7.2 Structural optimization first

`optimizeStructure` loads the PDF with pdf-lib:

```ts
PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
```

Then:

- Refuses to re-save if `document.isEncrypted` is true, because encrypted
  streams cannot be safely rewritten without the password.
- Clears title, author, subject, keywords, creator and producer.
- Saves with `useObjectStreams: true`, which compresses the object graph.

If the result is at or under the target, it is returned immediately with
`mode: 'optimized'` and the note *"The PDF was optimized without rasterizing its
pages, so text stays selectable."* This is the best outcome: smaller file,
intact text, no rendering cost.

### 7.3 Rasterization fallback

When structural optimization is not enough:

1. Load the PDF with PDF.js (`isEvalSupported: false` for safety).
2. Map PDF.js errors to human messages (password, invalid/corrupt).
3. Refuse more than 150 pages with a split-first message.
4. Render every page to a canvas at the adaptive side cap, white background,
   `alpha: false`, then encode each page to JPEG at quality 0.9.
5. Keep each page's **point size** (original viewport at scale 1) and **pixel
   size** (rendered canvas) so rebuilt pages keep the original page geometry.

The JPEG assets are the intermediate; the final PDF is assembled per candidate.

### 7.4 Scale and quality search for PDFs

`buildRasterizedPdf(assets, scale, quality)`:

- Creates a new pdf-lib document with blank metadata.
- For each page: resize the JPEG to `pixelSize * scale`, draw it on a white
  canvas, encode to JPEG at `quality`, embed, and add a page sized in **points**
  from the original viewport.
- Saves with object streams.

The search runs in two phases:

1. **Cheap feasibility check.**
   - There is a pixel heuristic: a JPEG needs at least ~0.005 bytes per pixel,
     so if `totalPixels * 0.005 > targetBytes`, the target is clearly reachable
     at full resolution. The engine tries full resolution with the quality
     search first.
   - Otherwise it builds the smallest possible PDF (`scale = 0.03`,
     `quality = 0.05`). If even that is too large, no raster result can fit and
     the engine skips the expensive searches.
2. **Scale search, then quality fine-tune.**
   - If the smallest raster fits, search scale at a fixed quality of 0.55
     (cheaper and more stable than searching two dimensions at once).
   - Then run the quality binary search at the chosen scale.

Every candidate is fed to `consider()`, which keeps the smallest blob seen. A
structural result is seeded as a candidate too. This guarantees the engine
never returns something larger than the best it actually produced.

### 7.5 Final selection

After the search:

- If the smallest candidate is **smaller than the input**, use it.
- Otherwise return the **original file**, because recompression would enlarge it.
- `hitTarget` is computed from the actual returned blob.
- `mode` is `optimized`, `rasterized` or `original`.
- The note states whether text may no longer be selectable, or that the target
  was impossible and gives the smallest size.

`loadingTask.destroy()` runs in `finally`, releasing the worker document.

### 7.6 PDF to images

`renderPdfPagesToImages`:

1. Load with PDF.js and apply the same 150-page cap and error mapping.
2. For each page:
   - Render at `min(2.5, 2400 / longestSide)`.
   - White background, `alpha: false`.
   - Call `compressCanvasToTarget` from the image engine with the selected
     format and target.
   - Store `{ pageNumber, blob, width, height, hitTarget, note }`.
   - Set `canvas.width = 0; canvas.height = 0` immediately to release the
     backing store.
3. Return one result per page.

Each page is checked against the target independently. A PDF that cannot fit as
a whole can still yield page images that do.

### 7.7 Image to PDF

`compressImageToPdfTarget` compresses the image as JPEG with a **reserved
overhead**, embeds it, measures the actual PDF, and retries:

```ts
imageTarget =
  targetBytes > PDF_OVERHEAD_BYTES * 4
    ? Math.max(512, targetBytes - PDF_OVERHEAD_BYTES)
    : Math.max(256, Math.floor(targetBytes * 0.8));
```

For up to four attempts:

1. Compress the image to `imageTarget` as JPEG.
2. Create a pdf-lib document with blank metadata.
3. Embed the JPEG and add a page whose size is the image size scaled so the
   long side is at most 1440 pt.
4. Save with object streams and measure the real PDF size.
5. If it fits, return it; otherwise multiply `imageTarget` by 0.7 and retry.

The engine keeps the smallest PDF it produced. If none hit the target, it
returns the smallest with a note naming its size, rather than throwing away
useful output.

### 7.8 PDF error mapping

| PDF.js error name | User-facing message |
|---|---|
| `PasswordException` | This PDF is password-protected. Unlock it first, then try again. |
| `InvalidPDFException` | This file is not a valid PDF, or it is corrupted. |
| Anything else | The error's own message, or "Could not read this PDF." |

Structural failures are swallowed (`optimizeStructure` returns `null`) because
falling back to rasterization is the correct response; they are not user errors.

---

## 8. Progress and responsiveness

The app stays on the main thread. Compression is CPU- and GPU-bound, so the UI
can still feel busy during a large job. Mitigations:

- **Sequential queue**: one item at a time, never parallel canvases.
- **Stage labels**: the user sees what is happening ("Rendering page 4 of 120").
- **Yielding between pages**: `await` on canvas encoding and PDF.js rendering
  gives the event loop room to paint progress.
- **Lazy PDF engine**: image-only users never download it.
- **Dynamic JSZip**: only loaded when the user asks for a ZIP.

The roadmap includes moving heavy encoding into a Web Worker. It is not done
yet, because pdf-lib and Canvas interactions would need a careful message
protocol and transferable buffers.

---

## 9. Memory management

Large files can exhaust memory quickly. The engine is written to release
resources at the earliest safe point:

| Resource | Released by |
|---|---|
| Decoded bitmap | `bitmap.close()` in `dispose()` |
| Fallback `<img>` object URL | `URL.revokeObjectURL` in `dispose()` |
| Temporary resize canvases | Become garbage after each step |
| PDF page canvases | `canvas.width = 0; canvas.height = 0` after encoding |
| PDF.js documents | `loadingTask.destroy()` in `finally` |
| PDF.js pages | `page.cleanup()` after render |
| Image preview URLs | Revoked on remove, clear all, and unmount |
| Download URLs | Revoked 30 seconds after the click |

At most one source bitmap, one target canvas and one output blob per task are
alive at once in the common path.

---

## 10. PWA and offline behaviour

### Registration

`src/main.tsx` registers the worker **only in production**:

```ts
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () =>
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
  );
}
```

Development is excluded so hot reloads are never served from a stale cache.

### Cache strategy

`public/sw.js`:

- **Install**: precache `./` and `./index.html`, then `skipWaiting()`.
- **Activate**: delete every cache whose name is not the current version, then
  `clients.claim()`.
- **Fetch**: only GET requests. Cache-first; on a miss, fetch and cache
  successful responses; on network failure, fall back to the cached
  `index.html`.

Implications:

- Revisits open fast and work offline.
- A new deploy bumps the cache name (`samosafiles-v5`), so old entries are
  removed on activation.
- Because hashed asset names change per build, cached HTML and assets stay
  consistent within a version.
- The worker never touches user files, only app assets.

### Manifest

`public/manifest.webmanifest` provides the name, short name, description,
`start_url: "./"`, standalone display, theme colour `#f97316` and background
`#fbf8f4`. The `icons` array is currently empty; adding install icons is on the
roadmap. Browsers still allow installation based on the manifest and worker,
but a proper icon set improves the installed experience.

---

## 11. Security and privacy architecture

| Property | Implementation |
|---|---|
| **No upload path** | There is no `fetch`/`XMLHttpRequest` that sends file bytes. All processing uses local APIs. |
| **No persistence of files** | Files live in memory as `File`/`Blob` and disappear when the tab closes. |
| **No analytics** | No third-party scripts, pixels or telemetry. |
| **No cookies** | The app sets none. |
| **PDF.js hardening** | `isEvalSupported: false` disables eval-based font/JS paths. |
| **Encrypted PDFs** | Never re-saved structurally; they fall back to rendering or fail with a clear message. |
| **Output isolation** | Object URLs are page-scoped and revoked; downloads use `<a download rel="noopener">`. |
| **Dependency surface** | Five runtime dependencies, all bundled; no runtime CDN calls. |

The threat model and reporting process are in [`SECURITY.md`](../SECURITY.md).

---

## 12. Performance budget

Production build (2026-12-01):

| Asset | Size | Gzip | When loaded |
|---|---:|---:|---|
| `pdf.worker.min-*.mjs` | 1.38 MB | - | First PDF operation |
| `pdfEngine-*.js` | 804 KB | 289 KB | First PDF operation |
| `logo-*.png` | 1.51 MB | - | Initial load (header) |
| `logo_bg-*.png` | 1.20 MB | - | Initial load (favicon) |
| `index-*.js` | 187 KB | 59 KB | Initial load |
| `jszip.min-*.js` | 98 KB | 30 KB | "Download all" with >1 output |
| `index-*.css` | 30 KB | 6.4 KB | Initial load |

The artwork PNGs dominate first load. They are displayed at 44 px and used as a
favicon, so resizing them to 256 px and 128 px would remove about 2.6 MB from
the initial download with no visible change. This is the first roadmap item; the
full-resolution source art is intentionally preserved in this release.

Other budget decisions:

- No animation library, icon package or component kit.
- Inline SVG icons only.
- Tailwind generates only the classes used.
- The PDF engine is split at the import boundary by Vite automatically.

---

## 13. Failure modes and fallbacks

| Failure | Behaviour |
|---|---|
| Browser cannot decode the image | Clear error naming supported formats |
| Browser cannot encode WebP | Error suggesting JPG/JPEG/PNG |
| Canvas cannot be created | "Your browser could not prepare..." message |
| PDF is password-protected | "Unlock it first" message |
| PDF is corrupt | "Not a valid PDF, or it is corrupted" |
| PDF exceeds 150 pages | Split-first message with the actual page count |
| PDF engine chunk fails to load | One retry, then a reload message that confirms no upload |
| Target impossible | Smallest usable output, `hitTarget: false`, explanatory note |
| Recompression enlarges the file | Original kept with a note |
| ZIP creation fails | Error suggesting individual downloads |
| Duplicate file dropped | "Already in the list" message |
| File over 100 MB | Rejected with a clear message |
| Unsupported type | Rejected with a clear message |

The rule throughout: **never fail silently, and never claim success you did not
achieve.**

---

## 14. Extension guide

Where to change what:

| Task | Touch |
|---|---|
| Add an output format | `ImageFormat` in `types`, `FORMAT_MIME` in `App.tsx` and `imageEngine.ts`, `IMAGE_FORMATS`, `FORMAT_LABELS`, the engine's encoder path |
| Add a target preset | `PRESETS` in `App.tsx` |
| Change the file size cap | `MAX_FILE_BYTES` in `App.tsx` (mirror it in docs/UI copy) |
| Change PDF page cap | `MAX_RASTER_PAGES` in `pdfEngine.ts` |
| Tune quality/scale bounds | Constants at the top of each engine |
| Add a new workflow | New engine function plus an orchestration branch in `handleCompress` |
| Change the visual theme | `--color-samosa-*` tokens in `src/app.css` |
| Change caching | `CACHE` name and strategy in `public/sw.js` |

When adding a format, update the format note logic in `compressImageToTarget`
and the compatibility copy in the UI; users rely on those notes to understand
what happened.

---

## 15. Related documents

- [FILE_STRUCTURE.md](FILE_STRUCTURE.md) - every file and what it does
- [UML.md](UML.md) - component, class, sequence and state diagrams
- [COMPARISON.md](COMPARISON.md) - how SamosaFiles compares with other tools
- [BUILDING.md](BUILDING.md) - local development, deployment and releases
- [../CONTRIBUTING.md](../CONTRIBUTING.md) - invariants and PR checklist
- [../SECURITY.md](../SECURITY.md) - threat model and reporting
