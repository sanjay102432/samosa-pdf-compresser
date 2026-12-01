# Contributing to SamosaFiles

Thanks for helping. SamosaFiles is deliberately small: one page, two compression
engines and no backend. The best contributions are focused fixes, better
compression results, clearer errors and documentation corrections.

---

## Ways to contribute

| You have… | Do this |
|---|---|
| A bug | Open an issue with the browser, file type, target size and what happened |
| A file that compresses badly | Attach a **non-private** sample or describe it precisely |
| A false "Best effort" result | Include the original size, target and output size |
| A UI/accessibility improvement | Open a PR that keeps the visual language |
| A new format or workflow | Open an issue first; the tool is intentionally narrow |
| Better docs | PRs welcome — claims must be reproducible |

Please never attach private documents, IDs, medical records or anything you do
not have permission to share.

---

## 1. Ground rules

- **Files never leave the device.** No analytics, no server upload, no remote
  processing. A PR that adds one will be rejected.
- **No accounts, no tracking, no cookies.**
- **One page, no router.** The app is a single view; avoid adding routing for
  its own sake.
- **TypeScript strict.** `npm run typecheck` must pass.
- **Keep the bundle lean.** Lazy-load heavy work (the PDF engine already is).
- **Do not silently degrade quality.** If a target is impossible, say so and
  label the result **Best effort**.
- **Preserve originals when recompression would enlarge a file.**

---

## 2. Setup

```bash
git clone https://github.com/sanjay102432/samosa-pdf-compresser.git
cd samosa-pdf-compresser
npm ci
npm run dev        # http://localhost:3000
```

Before pushing:

```bash
npm run typecheck
npm run build
npm run preview    # check the production bundle
```

---

## 3. Code style

- TypeScript + React function components and hooks.
- 2-space indentation, single quotes, semicolons (match the existing files).
- Keep `App.tsx` orchestration readable; put algorithms in `src/engines/`.
- Prefer `const`, early returns and small pure helpers.
- Comments should explain **why** a constraint exists (for example why PNG
  reduces resolution instead of quality).
- Do not reformat unrelated code in a PR.

### File placement

| Kind of code | Where |
|---|---|
| UI state and orchestration | `src/App.tsx` |
| Image compression | `src/engines/imageEngine.ts` |
| PDF compression/conversion | `src/engines/pdfEngine.ts` |
| Types shared across modules | `src/types/index.ts` |
| Formatting, detection, download helpers | `src/utils/fileUtils.ts` |
| Inline SVG icons | `src/components/Icons.tsx` |

---

## 4. Compression invariants

These rules keep results predictable:

1. **Never encode from an already compressed result.** For JPEG/WebP, start
   every attempt from the original decoded source. Recompressing compounds
   artifacts and makes the quality search unreliable.
2. **Keep output at or under the target when technically possible.** Binary
   search must choose the largest quality/scale that fits, not the first guess.
3. **PNG is lossless.** Reduce dimensions, never pretend to lower PNG quality.
4. **JPEG flattens transparency onto white; PNG/WebP keep it.**
5. **PDF first tries structural optimization** (object streams, metadata
   stripping). Only rasterize when the target cannot otherwise be met.
6. **Do not remove a PDF page or reorder content.**
7. **Treat byte size after PDF assembly as the real result**, including overhead
   from `pdf-lib`. Image-to-PDF reserves room before embedding.
8. **Release canvases and object URLs.** Large files can exhaust memory.
9. **Process files sequentially.** Parallel compression multiplies peak memory.

---

## 5. Testing checklist

There is no automated browser test suite yet, so a PR should cover the relevant
rows manually:

- [ ] JPG → JPG at 250 KB, 20 KB and 1 MB.
- [ ] PNG → PNG (lossless; check dimensions shrink).
- [ ] Transparent PNG → JPG (white background) and → WebP (alpha kept).
- [ ] Image larger than 100 MB is rejected with a clear message.
- [ ] Multiple formats from one image produce correctly named files.
- [ ] PDF → PDF: text stays selectable when structural optimization is enough.
- [ ] PDF → PDF: small target rasterizes and the note says text may not be
      selectable.
- [ ] PDF → JPG/PNG/WebP produces one file per page.
- [ ] Image → PDF stays under the target when possible.
- [ ] Password-protected PDF shows the unlock message.
- [ ] PDF over 150 pages is refused with the split-first message.
- [ ] "Download all" ZIP contains every result.
- [ ] Changing the target after compressing clears stale results.
- [ ] Mobile layout at 360–500 px has no horizontal scroll.
- [ ] Offline reload serves the app shell (production build).
- [ ] No network request contains file data (DevTools → Network).

---

## 6. Accessibility

- Every control must be reachable by keyboard.
- Icon-only buttons need `aria-label`.
- Toggle buttons should expose `aria-pressed`.
- Errors use `role="alert"`.
- Keep colour contrast at WCAG AA or better.
- Do not remove the visible focus ring.

---

## 7. Commits and pull requests

Use a short imperative subject, optionally scoped:

```text
image: keep alpha when encoding WebP
pdf: cap raster scale for 100+ page files
ui: clarify best-effort badge
docs: correct PDF page limit
```

PR checklist:

- [ ] The change is focused and explained.
- [ ] `npm run typecheck` passes.
- [ ] `npm run build` passes.
- [ ] No private sample files, secrets or `.vercel/` in the diff.
- [ ] Docs/CHANGELOG updated for user-visible changes.
- [ ] Privacy invariants are untouched.

---

## 8. Reporting bugs

Include:

1. Browser and version, OS and device.
2. File type, dimensions/page count and original size (no private content).
3. Target size and quality mode.
4. Actual output size and the badge shown (**Under target** or **Best effort**).
5. Console errors, if any.

---

## 9. License of contributions

By submitting a pull request you agree that your contribution is licensed under
the project's **MIT** license (see `LICENSE`).
