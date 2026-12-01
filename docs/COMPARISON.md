# Comparison

How SamosaFiles compares with other image and PDF tools, and where it is
honestly the wrong choice.

- SamosaFiles: **https://samosafiles.vercel.app**
- Version compared: **2.0.0**

---

## 1. Method and fairness

This is a **capability comparison**, not a benchmark.

- SamosaFiles' behaviour is taken from its source and production build in this
  repository.
- Other tools are described from their **public documentation and typical free
  tiers** at the time of writing.
- Vendors change limits, pricing and features often. Verify anything that
  matters on the vendor's own site before relying on it.
- No private file was uploaded to any third-party service to produce this page.
- "Better" depends on the job. A full document suite is better at being a full
  document suite; SamosaFiles is not trying to be one.

Where SamosaFiles is weaker, that is stated plainly in
[section 6](#6-where-samosafiles-loses).

---

## 2. Quick matrix

Legend: **Yes** = supported, **No** = not supported, **Partial** = limited or
conditional, **-** = not applicable.

| | **SamosaFiles** | iLovePDF | Smallpdf | TinyPNG | Squoosh | Adobe Acrobat online | PDF24 | Stirling PDF |
|---|---|---|---|---|---|---|---|---|
| **Processing location** | **Your browser** | Vendor cloud | Vendor cloud | Vendor cloud | **Your browser** | Vendor cloud | Vendor cloud / desktop app | Your server (self-hosted) |
| **File leaves your device** | **No** | Yes | Yes | Yes | **No** | Yes | Yes (web) | Only to your own server |
| **Account required** | **No** | Optional | Optional | No | No | Optional | No | No |
| **Install required** | **No** | No | No | No | No | No | No (web) / Yes (desktop) | Docker/server |
| **Exact byte target ("≤250 KB")** | **Yes** | No | No | No | No | No | No | No |
| **Compression levels instead of targets** | - | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| **JPG output** | **Yes** | Yes | Yes | Yes | **Yes** | Yes | Yes | Yes |
| **PNG output** | **Yes** | Yes | Yes | Yes | **Yes** | Yes | Yes | Yes |
| **WebP output** | **Yes** | Yes | Yes | Yes | **Yes** | Yes | Partial | Partial |
| **AVIF output** | No | No | No | No | **Yes** | No | No | No |
| **Image → PDF** | **Yes** | Yes | Yes | - | - | Yes | Yes | Yes |
| **PDF → PDF under a size** | **Yes** | Yes | Yes | - | - | Yes | Yes | Yes |
| **PDF → JPG/PNG/WebP pages** | **Yes** | Yes | Yes | - | - | Yes | Yes | Yes |
| **Keeps text selectable when possible** | **Yes** | Partial | Partial | - | - | Partial | Partial | Partial |
| **Batch processing** | **Yes** | Yes (limits) | Yes (limits) | Yes (20 images) | No | Partial | Yes | Yes |
| **ZIP download** | **Yes** | Yes | Yes | Yes (paid) | No | Partial | Yes | Yes |
| **Works offline** | **Yes (app shell)** | No | No | No | **Yes** | No | Desktop app only | Depends on hosting |
| **PWA / installable** | **Yes** | No | No | No | **Yes** | No | No | No |
| **Open source** | **Yes (MIT)** | No | No | No | **Yes** | No | No | **Yes** |
| **Self-hostable** | **Yes (static)** | No | No | No | **Yes** | No | Partial | **Yes** |
| **Merge / split PDFs** | No | Yes | Yes | - | - | Yes | Yes | Yes |
| **Sign / annotate PDFs** | No | Yes | Yes | - | - | Yes | Yes | Partial |
| **OCR** | No | Yes (paid) | Yes (paid) | - | - | Yes (paid) | Yes | Partial |
| **Unlock password-protected PDFs** | No | Yes | Yes | - | - | Yes | Yes | Partial |
| **Office ↔ PDF conversion** | No | Yes | Yes | - | - | Yes | Yes | Partial |
| **Free tier** | **Unlimited, no account** | Limited | Limited | 20 images / 5 MB each | Unlimited | Limited | Free | Free (self-host) |
| **Watermark on free tier** | **Never** | Sometimes | Sometimes | No | No | Sometimes | No | No |

---

## 3. The core difference: target-first vs level-first

Most tools ask *"how much do you want to compress?"* and offer **Low / Medium /
High** or a quality slider. The result is unpredictable: "Medium" might produce
180 KB for one photo and 4 MB for another.

SamosaFiles asks *"what is the maximum size allowed?"* and searches quality and
resolution until the output fits. That matches the real constraint in most
workflows:

| Real-world rule | Level-based tool | SamosaFiles |
|---|---|---|
| "The form accepts up to 250 KB" | Guess a level, check the size, retry | Enter 250 KB, get a file at or under it |
| "Email limit is 10 MB for 6 photos" | Compress all, discover the total is too big | Target ~1.5 MB each |
| "The portal rejects files over 2 MB" | Trial and error | Enter 2 MB |
| "I need a thumbnail under 20 KB" | Quality slider roulette | Enter 20 KB |

If the target is physically impossible for the selected format, SamosaFiles
returns the smallest usable file and labels it **Best effort** instead of
pretending it succeeded.

---

## 4. Per-tool notes

### iLovePDF

- **Strength:** broad PDF suite - merge, split, compress, convert, sign, OCR,
  watermark, rotate, unlock.
- **Compression model:** level-based. Good defaults, but not an exact byte
  target.
- **Privacy:** files are uploaded to iLovePDF servers and handled under their
  retention policy.
- **Free tier:** limits on file size, task count and some advanced features.
- **Choose it when:** you need a document workflow, not a single size limit.

### Smallpdf

- **Strength:** polished all-in-one PDF and document suite with strong UX.
- **Compression model:** level-based.
- **Privacy:** cloud processing.
- **Free tier:** usage limits; some features are Pro-only.
- **Choose it when:** you want a guided UI for many document tasks and do not
  mind uploading.

### TinyPNG

- **Strength:** excellent PNG/JPEG optimization (quantization plus compression)
  with a very simple workflow.
- **Formats:** PNG, JPG, WebP. No PDF support.
- **Compression model:** automatic, not target-based. Output size is whatever
  the optimizer achieves.
- **Free tier:** typically 20 images per batch and a per-file size cap; ZIP
  downloads and larger batches are paid.
- **Privacy:** uploads to TinyPNG.
- **Choose it when:** you want the smallest possible PNG/JPEG and do not need a
  specific byte count.

### Squoosh

- **Strength:** best-in-class local image optimization with codec-level control,
  including AVIF and MozJPEG. Runs in the browser.
- **Compression model:** quality/effort sliders and visual comparison, not a
  byte target.
- **Scope:** images only. No PDFs, no batch queue, no ZIP.
- **Privacy:** local, like SamosaFiles.
- **Choose it when:** you are optimizing a handful of images for the web and
  want to compare codecs visually.

### Adobe Acrobat online

- **Strength:** authoritative PDF handling, strong conversion and editing,
  brand trust.
- **Compression model:** level-based presets.
- **Privacy:** cloud processing under Adobe's terms.
- **Free tier:** limited tasks; most editing and advanced compression require a
  subscription.
- **Choose it when:** you already pay for Acrobat or need Adobe-grade PDF
  fidelity and editing.

### PDF24

- **Strength:** a very broad free PDF toolbox, plus a Windows desktop app.
- **Compression model:** level-based.
- **Privacy:** the web tools upload; the desktop app runs locally.
- **Scope:** PDF-centric; image support is secondary.
- **Choose it when:** you want many PDF utilities for free and are comfortable
  with a desktop install for local work.

### Stirling PDF

- **Strength:** open-source, self-hosted PDF platform with dozens of tools and
  no vendor cloud.
- **Compression model:** level-based settings, not a byte target.
- **Privacy:** excellent if you host it yourself; you are responsible for the
  server, updates and access control.
- **Scope:** PDF-focused; heavier to run than a static page.
- **Choose it when:** an organization needs a private, self-hosted document
  toolbox and has someone to operate it.

---

## 5. Where SamosaFiles wins

### 5.1 The target is the interface

There is no guessing. A preset or any custom value from 1 KB to 100 MB is the
primary control, and the engines search to meet it. That is the whole product.

### 5.2 Privacy is structural, not a promise

There is no upload endpoint. Files are decoded with browser APIs and never sent
anywhere. This is stronger than a privacy policy, because there is no code path
that could transmit a file:

- No `fetch` or `XMLHttpRequest` carries file data.
- No analytics, crash reporting or ad SDK.
- No cookies or accounts.
- All libraries are bundled; there are no runtime CDN calls.

You can confirm this in DevTools → Network while compressing.

### 5.3 No quota, no account, no watermark

Free tools often meter tasks, file sizes or downloads. SamosaFiles has no
server-side cost per job, so there is nothing to meter. Batch size is bounded by
your device memory, not by a plan.

### 5.4 Images and PDFs in one flow

- Image → JPG/JPEG/PNG/WebP/PDF.
- PDF → compressed PDF, and optionally JPG/PNG/WebP per page.
- One queue, one target, one ZIP.

Most competitors split these across separate tools and pages.

### 5.5 Honest results

- **Under target** is reported only when the actual blob is at or below it.
- Impossible targets are labelled **Best effort** with the reason.
- If recompression would enlarge a file, the original is kept.
- The UI warns when PDF rasterization removes selectable text.

### 5.6 Small and auditable

The application is one page, two engines and a utility module. The public
source is small enough to read in an afternoon and MIT licensed, so you can
self-host or fork it without a vendor relationship.

### 5.7 Offline-capable

After the first load, the service worker serves the app shell from cache. The
tool reopens without a connection, which cloud tools cannot do.

---

## 6. Where SamosaFiles loses

### 6.1 It is not a document suite

No merge, split, sign, annotate, OCR, unlock, rotate, redact, compare, or
Office ↔ PDF conversion. If you need those, use iLovePDF, Smallpdf, Adobe or
Stirling PDF.

### 6.2 PDF rasterization can remove selectable text

When a very small target cannot be met by structural optimization, pages are
rendered to JPEG and re-embedded. Text becomes pixels: it looks the same but
cannot be selected, searched or copied. SamosaFiles says so in the result note,
but a full PDF editor would give you more control.

### 6.3 No cloud storage or share links

Results live in the tab until you download them. There is no Drive integration,
no share URL, no history.

### 6.4 Device-bound performance

Very large PDFs are limited by the device's memory and CPU. The raster path is
capped at 150 pages per file; larger documents must be split first. A cloud
service can throw a bigger machine at the job.

### 6.5 Format support follows the browser

HEIC, TIFF and some rare formats depend on browser decoders. Chrome and Edge do
not decode every HEIC variant. Safari is better for HEIC. SamosaFiles does not
bundle a decoder for every format.

### 6.6 No AVIF output

Squoosh offers AVIF; SamosaFiles currently outputs JPG, JPEG, PNG and WebP.
AVIF encoding is not available in every browser canvas, so it is not a portable
guarantee yet.

### 6.7 Large first load

The artwork PNGs and the lazy PDF chunk make the initial download heavier than a
minimal tool. Images-only users never fetch the PDF chunk, but they do fetch
about 2.7 MB of artwork. This is a known, documented issue and the top roadmap
item.

### 6.8 Main-thread work

Compression runs on the main thread. On a low-end phone, a large batch can make
the UI feel sluggish between progress updates. A Web Worker is on the roadmap.

---

## 7. Choose by need

| If you need... | Best fit | Why |
|---|---|---|
| A file under an **exact size** | **SamosaFiles** | Target-first search, honest best-effort label |
| **No upload** of a sensitive document | **SamosaFiles** (PDF + images) or Squoosh (images) | Local processing |
| Merge, split, sign or OCR | iLovePDF, Smallpdf, Adobe, Stirling PDF | Full document suites |
| Smallest possible PNG/JPEG | Squoosh or TinyPNG | Codec-level optimization |
| **AVIF** | Squoosh | Supported codec |
| Self-hosted PDF toolbox for a team | Stirling PDF | Open source, server-side |
| One-off conversion with no install | **SamosaFiles** | Static page, no account |
| Offline image compression | **SamosaFiles** or Squoosh | Both run locally / cache |
| Office ↔ PDF | iLovePDF, Smallpdf, Adobe | Conversion engines |
| Unlock a password-protected PDF | iLovePDF, Smallpdf, Adobe, PDF24 | SamosaFiles refuses encrypted files |

---

## 8. Cost and lock-in

| | SamosaFiles | Typical freemium tools | Self-hosted Stirling PDF |
|---|---|---|---|
| Software cost | **Free (MIT)** | Free tier + subscription | Free (MIT) |
| Per-file cost | **0** | Metered / plan-dependent | Server cost |
| Account | **None** | Often required for limits | Depends on deployment |
| Data lock-in | **None** - files stay local | Files pass through vendor | Controlled by you |
| Exit path | **Download the static build, host anywhere** | Export files manually | Migrate the container |
| Maintenance | **Browser updates only** | Vendor-managed | You patch the server |

SamosaFiles' "exit path" is unusually strong: the release ZIP is a complete
static site. There is no database, no API key and no service to cancel.

---

## 9. Security comparison

| Question | SamosaFiles | Cloud tools | Self-hosted |
|---|---|---|---|
| Who can access the file? | **Only the user's browser** | Vendor infrastructure and staff per policy | Whoever operates the server |
| Data in transit | **None after page load** | TLS upload/download | Depends on deployment |
| Data at rest | **None** | Vendor storage, retention policy | Your storage |
| Breach impact | **No stored files to breach** | Depends on vendor retention | Depends on your hardening |
| Supply-chain surface | Five bundled runtime libraries | Vendor stack | Your container + upstream |
| Client-side attack surface | Static page, no eval in PDF.js | Larger web app | Server + web UI |

No tool is risk-free. SamosaFiles removes the server-side data store entirely,
which removes a whole class of breach and retention risk, but it still depends
on the browser, the bundled libraries and the host serving unmodified assets.

---

## 10. What would change this comparison

SamosaFiles could close gaps by adding:

- Web Worker encoding (responsiveness)
- resized artwork (first-load size)
- AVIF output where supported
- PDF merge/split and page ranges
- optional local settings persistence

It should **not** add uploads, accounts, analytics or cloud storage. Those would
erase its main advantage.

---

## 11. Verify it yourself

1. Open **https://samosafiles.vercel.app**.
2. Open DevTools → **Network** and clear the log.
3. Compress a file you can identify (use a non-private sample).
4. Confirm no request body contains the file and no upload endpoint is called.
5. Compare the shown output size with your file manager.
6. Try an impossible target (for example 1 KB for a large photo) and confirm the
   **Best effort** label and note.

If a claim on this page does not match what you observe, please open an issue.
Documentation corrections are welcome.

---

## 12. Related documents

- [ARCHITECTURE.md](ARCHITECTURE.md) - how the target search works
- [UML.md](UML.md) - sequence diagrams for each pipeline
- [BUILDING.md](BUILDING.md) - self-hosting the static build
- [../README.md](../README.md) - project overview
