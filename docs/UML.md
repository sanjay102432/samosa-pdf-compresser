# UML and Diagrams

Visual reference for SamosaFiles. All diagrams use
[Mermaid](https://mermaid.js.org/) and render on GitHub.

Contents:

1. [Component diagram](#1-component-diagram)
2. [Module dependency graph](#2-module-dependency-graph)
3. [Class diagram](#3-class-diagram)
4. [Sequence: image compression](#4-sequence-image-compression)
5. [Sequence: PDF compression](#5-sequence-pdf-compression)
6. [Sequence: PDF to images](#6-sequence-pdf-to-images)
7. [Sequence: image to PDF](#7-sequence-image-to-pdf)
8. [Sequence: download all](#8-sequence-download-all)
9. [State diagram: item lifecycle](#9-state-diagram-item-lifecycle)
10. [Activity diagram: format decision tree](#10-activity-diagram-format-decision-tree)
11. [Deployment diagram](#11-deployment-diagram)

---

## 1. Component diagram

```mermaid
flowchart LR
    subgraph Entry["Entry"]
        HTML["index.html"]
        MAIN["main.tsx"]
        CSS["app.css"]
    end

    subgraph UI["UI layer"]
        APP["App.tsx"]
        ICONS["components/Icons.tsx"]
        ROW["FileRow / ResultRow<br/>(inside App.tsx)"]
    end

    subgraph Core["Compression core"]
        IMG["engines/imageEngine.ts"]
        PDF["engines/pdfEngine.ts"]
        UTIL["utils/fileUtils.ts"]
        TYPES["types/index.ts"]
    end

    subgraph Platform["Browser platform"]
        BITMAP["createImageBitmap<br/>+ &lt;img&gt; fallback"]
        CANVAS["Canvas 2D"]
        PDFJS["PDF.js + worker"]
        LIB["pdf-lib"]
        ZIP["JSZip"]
        BLOB["Blob + object URL<br/>+ &lt;a download&gt;"]
    end

    subgraph Offline["Offline"]
        SW["public/sw.js"]
        MANIFEST["manifest.webmanifest"]
    end

    HTML --> MAIN
    MAIN --> APP
    CSS --> APP
    APP --> ICONS
    APP --> ROW
    APP --> IMG
    APP -. "dynamic import" .-> PDF
    PDF --> IMG
    APP --> UTIL
    IMG --> UTIL
    PDF --> UTIL
    APP --> TYPES
    IMG --> TYPES
    PDF --> TYPES

    IMG --> BITMAP
    IMG --> CANVAS
    PDF --> CANVAS
    PDF --> PDFJS
    PDF --> LIB
    APP --> ZIP
    APP --> BLOB
    SW -. "serves cached shell" .-> APP
    MANIFEST -. "install metadata" .-> HTML
```

---

## 2. Module dependency graph

Arrows point from importer to imported module. This is the actual import graph
of the source, excluding type-only imports.

```mermaid
flowchart TD
    MAIN["main.tsx"] --> APP["App.tsx"]
    MAIN --> CSS["app.css"]
    APP --> TYPES["types/index.ts"]
    APP --> UTIL["utils/fileUtils.ts"]
    APP --> IMG["engines/imageEngine.ts"]
    APP --> ICONS["components/Icons.tsx"]
    APP -. "import()" .-> PDF["engines/pdfEngine.ts"]
    APP -. "import()" .-> JSZIP["jszip"]
    PDF --> IMG
    PDF --> UTIL
    PDF --> TYPES
    PDF --> LIB["pdf-lib"]
    PDF --> PDFJS["pdfjs-dist"]
    PDF --> WORKER["pdf.worker.min.mjs?url"]
    IMG --> UTIL
    IMG --> TYPES
```

Rules enforced by this graph:

- `imageEngine` never imports `pdfEngine`, so image work has no PDF code.
- `pdfEngine` may use the image engine (PDF pages become image inputs).
- `App` is the only module that talks to both engines.
- Utilities never import engines or React.

---

## 3. Class diagram

```mermaid
classDiagram
    direction LR

    class App {
        -items: CompressorItem[]
        -targetValue: string
        -unit: SizeUnit
        -imageFormats: ImageOutputFormat[]
        -qualityMode: QualityMode
        -exportPdfPages: boolean
        -processing: boolean
        -zipping: boolean
        -error: string
        -dragDepth: number
        -lastTargetBytes: number
        -itemsRef: CompressorItem[]
        +addFiles(files)
        +handleCompress()
        +handleDownloadAll()
        +removeItem(id)
        +clearAll()
        +choosePreset(value, unit)
        +changeUnit(unit)
        +toggleImageFormat(format)
        +chooseQualityMode(mode)
        +toggleExportPdfPages()
    }

    class CompressorItem {
        +id: string
        +file: File
        +kind: FileKind
        +preview: string
        +status: ItemStatus
        +progress: number
        +stage: string
        +outputs: CompressionOutput[]
        +errors: string[]
    }

    class CompressionOutput {
        +id: string
        +name: string
        +blob: Blob
        +mime: string
        +originalSize: number
        +targetBytes: number
        +hitTarget: boolean
        +note: string
        +width: number
        +height: number
        +quality: number
        +pageCount: number
    }

    class ProgressUpdate {
        +percent: number
        +stage: string
    }

    class ImageCompressionResult {
        +blob: Blob
        +mime: string
        +extension: ImageFormat
        +width: number
        +height: number
        +hitTarget: boolean
        +quality: number
        +note: string
    }

    class PdfCompressionResult {
        +blob: Blob
        +pageCount: number
        +hitTarget: boolean
        +mode: PdfMode
        +note: string
    }

    class PdfPageImageResult {
        +pageNumber: number
        +blob: Blob
        +width: number
        +height: number
        +hitTarget: boolean
        +note: string
    }

    class ImageToPdfResult {
        +blob: Blob
        +width: number
        +height: number
        +hitTarget: boolean
        +note: string
    }

    class FileUtils {
        <<module>>
        +formatFileSize(bytes) string
        +parseTargetBytes(value, unit) number
        +getExtension(name) string
        +getBaseName(name) string
        +generateId() string
        +isImageFile(file) boolean
        +isPdfFile(file) boolean
        +detectKind(file) FileKind
        +targetLabel(bytes) string
        +uniqueName(name, used) string
        +downloadBlob(blob, name) void
    }

    class ImageEngine {
        <<module>>
        +compressImageToTarget(file, target, format, onProgress, options) ImageCompressionResult
        +compressCanvasToTarget(canvas, target, format, onProgress, options) ImageCompressionResult
    }

    class PdfEngine {
        <<module>>
        +compressPdfToTarget(file, target, onProgress) PdfCompressionResult
        +renderPdfPagesToImages(file, format, target, onProgress, options) PdfPageImageResult[]
        +compressImageToPdfTarget(file, target, onProgress, options) ImageToPdfResult
    }

    App "1" o-- "0..*" CompressorItem
    CompressorItem "1" o-- "0..*" CompressionOutput
    App ..> ImageEngine : calls
    App ..> PdfEngine : lazy import
    App ..> FileUtils : uses
    ImageEngine ..> ProgressUpdate : reports
    PdfEngine ..> ProgressUpdate : reports
    PdfEngine ..> ImageEngine : uses for pages
    ImageEngine ..> ImageCompressionResult : returns
    PdfEngine ..> PdfCompressionResult : returns
    PdfEngine ..> PdfPageImageResult : returns
    PdfEngine ..> ImageToPdfResult : returns
```

`PdfMode` is the union `'optimized' | 'rasterized' | 'original'`.

---

## 4. Sequence: image compression

This is the path for one image and one output format. `App.tsx` repeats it for
each selected format and each queued file.

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant A as App.tsx
    participant E as imageEngine
    participant B as createImageBitmap
    participant C as Canvas 2D
    participant D as Blob / download

    U->>A: Drop file, choose target + format
    U->>A: Press Compress
    A->>A: Mark item working, clear stale outputs
    A->>E: compressImageToTarget(file, target, format)
    E->>E: supportsWebpEncoding() if WebP
    E->>B: decodeImage(file)
    alt createImageBitmap works
        B-->>E: bitmap + dimensions
    else fallback
        E->>E: load via <img> object URL
    end

    E->>E: Clamp to 8192 px / 32 MP
    E->>E: Build scale ladder 100% → 90% → 81% ...

    loop Each scale until it fits
        E->>C: renderToCanvas at candidate size
        E->>C: progressive halving draw
        E->>C: encode at quality floor
        alt floor too large
            C-->>E: size > target, try smaller scale
        else ceiling fits
            C-->>E: best possible quality
        else binary search
            loop 8 quality steps
                E->>C: toBlob(mid quality)
                C-->>E: byte size
            end
            C-->>E: largest fitting quality
        end
    end

    E-->>A: ImageCompressionResult(blob, size, quality, note)
    A->>A: keep original if smaller, build name
    A->>A: Append CompressionOutput
    A-->>U: Show size, saving %, dimensions
    U->>A: Download / Download all
    A->>D: downloadBlob(blob, name)
    D-->>U: File saved locally
```

Failure paths omitted for readability:

- Decode failure throws a message naming supported formats.
- WebP unsupported throws before decoding.
- No fitting candidate returns the smallest result with `hitTarget: false`.

---

## 5. Sequence: PDF compression

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant A as App.tsx
    participant P as pdfEngine
    participant L as pdf-lib
    participant J as PDF.js worker
    participant C as Canvas 2D

    U->>A: Drop PDF, choose target
    U->>A: Press Compress
    A->>A: loadPdfEngine() (dynamic import, 1 retry)
    A->>P: compressPdfToTarget(file, target)

    P->>L: load with ignoreEncryption, updateMetadata=false
    alt encrypted
        L-->>P: isEncrypted = true
        P->>P: skip structural save
    else readable
        P->>L: clear metadata, save with object streams
        L-->>P: optimized bytes
        alt optimized size <= target
            P-->>A: mode = optimized, text selectable
        else need rasterization
            P->>P: continue
        end
    end

    P->>J: getDocument(arrayBuffer, isEvalSupported=false)
    J-->>P: PDFDocumentProxy
    P->>P: refuse if pages > 150
    P->>J: render each page
    J->>C: draw page at adaptive scale
    C-->>P: JPEG asset (quality 0.9)

    P->>P: pixel heuristic: totalPixels * 0.005
    alt target likely reachable
        P->>L: build PDF at scale 1, search quality
    end

    P->>L: build smallest PDF (scale 0.03, quality 0.05)
    alt smallest still too large
        P->>P: skip expensive searches
    else smallest fits
        P->>L: binary search scale at quality 0.55
        P->>L: binary search quality at chosen scale
    end

    P->>P: choose smallest candidate vs original
    P-->>A: PdfCompressionResult(blob, mode, hitTarget, note)
    A->>A: name and store output
    A-->>U: Show result, mode and note
    P->>J: loadingTask.destroy() in finally
```

---

## 6. Sequence: PDF to images

Triggered when a PDF is queued and **"Also export each PDF page as an image"**
is enabled with JPG, PNG or WebP selected.

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant A as App.tsx
    participant P as pdfEngine
    participant J as PDF.js worker
    participant C as Canvas 2D
    participant E as imageEngine

    U->>A: Enable page export, choose formats
    A->>P: renderPdfPagesToImages(file, format, target, options)
    P->>J: getDocument(...)
    J-->>P: document
    P->>P: refuse if pages > 150

    loop Every page
        P->>J: getPage(n), getViewport(scale=min(2.5, 2400/side))
        J->>C: render onto white canvas
        C-->>P: rendered page
        P->>E: compressCanvasToTarget(canvas, target, format)
        E-->>P: compressed blob + dimensions + hitTarget
        P->>P: push PdfPageImageResult
        P->>P: canvas.width = 0, height = 0
        P-->>A: progress update
    end

    P-->>A: PdfPageImageResult[]
    A->>A: one CompressionOutput per page
    A-->>U: page-1, page-2, ... results
```

A 3-page PDF with JPG selected produces three JPGs **plus** the compressed PDF
(if PDF is also selected), because `App.tsx` treats the PDF output as its own
task.

---

## 7. Sequence: image to PDF

Triggered when **PDF** is one of the selected formats for an image.

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant A as App.tsx
    participant P as pdfEngine
    participant E as imageEngine
    participant L as pdf-lib

    U->>A: Select PDF output for an image
    A->>P: compressImageToPdfTarget(file, target, options)
    P->>P: imageTarget = target - 2048 bytes<br/>(or 80% for tiny targets)

    loop Up to 4 attempts
        P->>E: compressImageToTarget(file, imageTarget, jpg)
        E-->>P: JPEG blob + dimensions
        P->>L: create document, clear metadata
        P->>L: embedJpg, add page (long side <= 1440 pt)
        P->>L: save with object streams
        L-->>P: PDF bytes
        alt PDF <= target
            P-->>A: success
        else too large and attempts remain
            P->>P: imageTarget *= 0.7
        end
    end

    P->>P: keep smallest PDF if none fit
    P-->>A: ImageToPdfResult(blob, hitTarget, note)
    A-->>U: One-page PDF result
```

---

## 8. Sequence: download all

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant A as App.tsx
    participant Z as JSZip
    participant D as Browser download

    U->>A: Press Download all (.zip)
    alt exactly one output
        A->>D: downloadBlob(blob, name)
    else two or more outputs
        A->>A: setZipping(true)
        A->>Z: import('jszip')
        Z-->>A: JSZip constructor
        loop Every output
            A->>Z: zip.file(name, blob)
        end
        A->>Z: generateAsync({ type: 'blob', compression: 'STORE' })
        Z-->>A: ZIP blob
        A->>D: downloadBlob(zip, samosafiles-<target>-<n>-files.zip)
        A->>A: setZipping(false)
    end
    D-->>U: File saved locally
```

`STORE` is intentional: the payloads are already compressed, so deflate would
add CPU time for negligible savings.

---

## 9. State diagram: item lifecycle

```mermaid
stateDiagram-v2
    [*] --> ready: file accepted

    ready --> working: Compress
    working --> done: at least one output
    working --> error: every output failed

    done --> ready: target / format / quality change
    error --> ready: target / format / quality change

    ready --> [*]: remove file
    done --> [*]: remove file
    error --> [*]: remove file

    note right of working
        progress 0-100
        stage label updates
    end note

    note right of done
        outputs contain blobs
        errors may still exist
        for failed formats
    end note

    note right of error
        outputs empty
        errors explain why
    end note
```

An item can be `done` **and** carry errors: for example, JPG succeeded but WebP
failed in a browser without a WebP encoder. The UI shows both.

---

## 10. Activity diagram: format decision tree

This is the decision logic inside `handleCompress` for one item.

```mermaid
flowchart TD
    START(["Item in queue"]) --> KIND{"kind?"}

    KIND -->|PDF| PDFKEEP{"file <= target?"}
    PDFKEEP -->|Yes| PDFORIG["Keep original PDF<br/>note: already under target"]
    PDFKEEP -->|No| PDFCOMP["compressPdfToTarget"]
    PDFCOMP --> PDFDONE["Add PDF output"]

    PDFDONE --> PAGEEXPORT{"export pages?"}
    PDFORIG --> PAGEEXPORT
    PAGEEXPORT -->|No| ITEMDONE
    PAGEEXPORT -->|Yes| PAGELOOP["For each image format"]

    PAGELOOP --> RENDER["renderPdfPagesToImages"]
    RENDER --> PAGEADD["Add one output per page"]
    PAGEADD --> ITEMDONE

    KIND -->|Image| FMTLOOP["For each selected format"]

    FMTLOOP --> ISPDF{"format == pdf?"}
    ISPDF -->|Yes| IMG2PDF["compressImageToPdfTarget"]
    IMG2PDF --> ADD2PDF["Add PDF output"]

    ISPDF -->|No| SAME{"same format and<br/>already under target?"}
    SAME -->|Yes| KEEP["Keep original image"]
    SAME -->|No| IMGCOMP["compressImageToTarget"]

    IMGCOMP --> LARGER{"result >= original?"}
    LARGER -->|Yes, same format| KEEP2["Keep original image"]
    LARGER -->|No| ADDOUT["Add output blob"]

    KEEP --> NEXTFMT
    KEEP2 --> NEXTFMT
    ADDOUT --> NEXTFMT
    ADD2PDF --> NEXTFMT
    NEXTFMT{"more formats?"} -->|Yes| FMTLOOP
    NEXTFMT -->|No| ITEMDONE

    ITEMDONE(["status = done if outputs exist,<br/>else error"])
```

Per-format errors are caught inside the loop, so one failure never discards the
outputs already created.

---

## 11. Deployment diagram

```mermaid
flowchart TB
    subgraph Dev["Developer machine"]
        SRC["Git working tree"]
        BUILD["npm run build"]
        DIST["dist/ static files"]
        ZIP["samosafiles-2.0.0-dist.zip"]
    end

    subgraph GitHub["GitHub"]
        REPO["Repository<br/>sanjay102432/samosa-pdf-compresser"]
        ACTIONS["GitHub Actions<br/>ci.yml"]
        RELEASE["Release v2.0.0<br/>+ dist ZIP"]
    end

    subgraph Vercel["Vercel"]
        PROJECT["Project samosafiles"]
        CDN["Global CDN<br/>HTTPS"]
    end

    subgraph Client["Visitor device"]
        BROWSER["Browser tab"]
        SW["Service worker<br/>cache"]
        FILES["Local files<br/>(never uploaded)"]
    end

    SRC --> BUILD
    BUILD --> DIST
    DIST --> ZIP
    SRC -- "git push" --> REPO
    REPO --> ACTIONS
    ZIP --> RELEASE
    REPO -- "integration / CLI" --> PROJECT
    PROJECT --> CDN
    CDN -- "HTML/JS/CSS/worker" --> BROWSER
    BROWSER <--> SW
    FILES --> BROWSER
    BROWSER -- "downloads only" --> FILES
```

Key property: there is **no arrow from the browser to a server** after the
initial asset load, and none of the user-file arrows ever leave the device.

---

## 12. Related documents

- [ARCHITECTURE.md](ARCHITECTURE.md) - prose explanation of these diagrams
- [FILE_STRUCTURE.md](FILE_STRUCTURE.md) - file-by-file reference
- [COMPARISON.md](COMPARISON.md) - feature comparison
- [BUILDING.md](BUILDING.md) - build and release steps
