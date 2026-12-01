# Changelog

All notable changes to SamosaFiles are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[semantic versioning](https://semver.org/).

---

## [2.0.0] — 2026-12-01

First public release. Live at **https://samosafiles.vercel.app**.

### Added

- **Target-size compression** for images and PDFs, with presets (20 KB, 50 KB,
  100 KB, 250 KB, 500 KB, 1 MB) and any custom value from 1 KB to 100 MB.
- **Image output formats**: JPG, JPEG, PNG and WebP, one or several at once.
- **PDF output** from images and **image output** from PDF pages.
- **PDF → JPG/PNG/WebP** page export with a separate size check per page.
- **Quality modes**: *Fit size limit* (target first) and *Keep quality*
  (detail first, may exceed the target and be marked **Best effort**).
- **Batch processing**, per-file progress, per-result size savings and a
  **Download all (.zip)** action.
- **100% client-side processing** using Canvas, `createImageBitmap`, PDF.js and
  pdf-lib. No uploads, accounts, analytics or servers.
- **Installable PWA / offline app shell** via a service worker.
- Full documentation: architecture, file structure, UML, comparison, build and
  deployment guide, security policy and contributing guide.
- GitHub Actions CI that typechecks, builds and uploads the production bundle.

### Changed

- Public repository name is `samosa-pdf-compresser`; the product is called
  **SamosaFiles**.

### Fixed (from earlier private builds)

- Downscaling uses progressive halving, so text and edges stay clean.
- JPEG/WebP quality search encodes from the original decoded source instead of
  repeatedly recompressing an already-compressed image.
- PDF compression first tries structural optimization so text stays selectable
  whenever the target allows it.
- Oversized results are labelled **Best effort** instead of failing silently.
- Original files are kept when recompression would make them larger.

---

## Earlier versions

Versions before 2.0.0 were private iterations of the same tool and were never
published. The public history starts at 2.0.0.
