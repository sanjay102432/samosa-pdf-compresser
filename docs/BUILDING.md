# Building and Deploying

Everything needed to run, build, deploy and release SamosaFiles locally.

- Live app: **https://samosafiles.vercel.app**
- Repository: `samosa-pdf-compresser`
- Version: `2.0.0`

---

## 1. Prerequisites

| Requirement | Minimum | Recommended | Notes |
|---|---|---|---|
| Node.js | 20 | **22** | CI uses Node 22; Vite 6 requires 18+ but 20+ is safer |
| npm | 9 | 10 | `package-lock.json` is lockfile v3 |
| Git | any recent | latest | Needed only to clone/push |
| Browser | Chrome/Edge/Firefox/Safari recent | latest Chrome or Edge | Dev needs Canvas, `createImageBitmap`, dynamic `import()` |
| Disk | ~300 MB | ~500 MB | `node_modules` plus build output |

No global CLI is required. Vercel CLI is optional.

Check versions:

```bash
node --version
npm --version
```

---

## 2. Get the code

```bash
git clone https://github.com/sanjay102432/samosa-pdf-compresser.git
cd samosa-pdf-compresser
```

If you already have a local copy, just `cd` into it. The app is at the
repository root.

---

## 3. Install dependencies

```bash
npm ci
```

Why `npm ci` instead of `npm install`:

- Installs exactly what `package-lock.json` pins.
- Deletes `node_modules` first, so it cannot inherit stale packages.
- Fails if the lockfile and `package.json` disagree.
- Matches CI and production, which makes "works on my machine" less likely.

Use `npm install` only when you intentionally add or update a dependency, and
commit the updated lockfile.

---

## 4. Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the Vite dev server on **http://localhost:3000** (also bound to `0.0.0.0`) |
| `npm run typecheck` | `tsc --noEmit` - strict type checking, no output files |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the built `dist/` locally for a production check |

There is no lint or test script in 2.0.0. See
[section 13](#13-testing-and-verification) for the manual checklist and the
roadmap note.

---

## 5. Development

```bash
npm run dev
```

Open **http://localhost:3000**.

What to know:

- **Port 3000** comes from `vite.config.js` (`server.port: 3000`,
  `host: "0.0.0.0"`). The host setting lets a phone on the same network open
  `http://<your-lan-ip>:3000`.
- **Hot module replacement** is on for React.
- **The service worker does not register in development.** `main.tsx` checks
  `import.meta.env.PROD`, so a stale cache cannot hide your changes.
- **The PDF engine loads on demand.** The first PDF action may pause briefly
  while Vite serves the chunk and worker.
- **Dev is not a performance test.** Unminified modules are much larger than the
  production bundle; measure with `npm run preview` instead.

### Trying a production build locally

```bash
npm run build
npm run preview
```

Vite prints the preview URL (usually `http://localhost:4173`). Open it, then:

1. Confirm the app loads.
2. Hard-reload once so the service worker installs.
3. Reload again and check that the shell still loads.
4. Open DevTools → Application → Service Workers and confirm `sw.js` is active.

To test offline: DevTools → Network → **Offline**, then reload. The app shell
should still appear. A first-ever load cannot work offline, by definition.

---

## 6. Type checking

```bash
npm run typecheck
```

This is the same command CI runs. `tsconfig.json` uses strict mode, so fix type
errors rather than suppressing them. There is no emit; Vite handles transpiling.

Common causes of type failures:

| Symptom | Cause | Fix |
|---|---|---|
| `Cannot find module './x.tsx'` | Missing file or wrong path | Check the import and casing |
| `Property 'x' does not exist on type` | Stale type or widened union | Update the shared type in `src/types/index.ts` |
| `Type 'Blob' is not assignable to 'BlobPart'` | pdf-lib `Uint8Array` generic mismatch | The code already casts via `as unknown as BlobPart`; keep that pattern |
| `Cannot find name 'import.meta'` | Missing Vite types | Ensure `src/vite-env.d.ts` exists |

---

## 7. Production build

```bash
npm run build
```

Vite writes to `dist/`. A successful 2.0.0 build looks like this (sizes vary
slightly by dependency patch):

```text
vite v6.4.4 building for production...
transforming...
✓ 220 modules transformed.
rendering chunks...
computing gzip size...

dist/index.html                            0.84 kB │ gzip:   0.49 kB
dist/assets/logo_bg-<hash>.png         1,195.73 kB
dist/assets/pdf.worker.min-<hash>.mjs  1,375.84 kB
dist/assets/logo-<hash>.png            1,508.74 kB
dist/assets/index-<hash>.css              30.02 kB │ gzip:   6.41 kB
dist/assets/jszip.min-<hash>.js           97.69 kB │ gzip:  30.38 kB
dist/assets/index-<hash>.js              187.47 kB │ gzip:  59.27 kB
dist/assets/pdfEngine-<hash>.js          804.32 kB │ gzip: 288.56 kB

(!) Some chunks are larger than 500 kB after minification.
✓ built in ~6s
```

### About the chunk-size warning

The warning is expected and not a failure:

- `pdfEngine` and `pdf.worker.min.mjs` are large because they contain PDF.js
  and pdf-lib.
- Both are **lazy-loaded** on the first PDF operation.
- Splitting them further inside pdf-lib/PDF.js is not practical; the worker is
  already a separate file.

If you need to silence the warning locally, raise
`build.chunkSizeWarningLimit` in `vite.config.js`. Do not do this to hide a real
regression; check the table first.

### Build output

| Path | Purpose |
|---|---|
| `dist/index.html` | Entry document with hashed asset links |
| `dist/assets/index-*.js` | App, React, utilities |
| `dist/assets/index-*.css` | Tailwind output |
| `dist/assets/pdfEngine-*.js` | Lazy PDF engine chunk |
| `dist/assets/pdf.worker.min-*.mjs` | PDF.js worker |
| `dist/assets/jszip.min-*.js` | Lazy ZIP chunk |
| `dist/assets/logo-*.png` | Header artwork |
| `dist/assets/logo_bg-*.png` | Favicon/install artwork |
| `dist/manifest.webmanifest` | Copied from `public/` |
| `dist/sw.js` | Copied from `public/` |

`dist/` is reproducible from the lockfile but the hashes differ per build.
Never hand-edit it and never copy files between deployments.

---

## 8. Deploy to Vercel

The production site is hosted on Vercel.

### 8.1 Dashboard (recommended)

1. Push the repository to GitHub.
2. In Vercel, choose **Add New... → Project**.
3. Import `samosa-pdf-compresser`.
4. Configure:
   - **Framework preset:** Vite
   - **Root directory:** `./` (default; the app is at the root)
   - **Build command:** `npm run build`
   - **Output directory:** `dist`
   - **Install command:** `npm ci`
5. Deploy.

Vercel then:

- Deploys every push to `main` to production.
- Creates preview deployments for pull requests.
- Serves the static output over HTTPS from its CDN.

No environment variables are required.

### 8.2 Vercel CLI

```bash
npm i -g vercel
vercel          # link and create a preview deployment
vercel --prod   # production deployment
```

The CLI writes `.vercel/project.json`, which contains `projectId` and `orgId`.
That file is ignored by git and must not be published.

### 8.3 Connect the existing project

If the Vercel project already exists (as `samosafiles`), linking the GitHub
repository in **Project → Settings → Git** is enough. Keep the build settings
above; the app moved to the repository root specifically so no root-directory
override is needed.

---

## 9. Deploy to another static host

The build is plain static files. Any host works.

```bash
npm run build
# upload the contents of dist/
```

Examples:

| Host | Notes |
|---|---|
| **Netlify** | Build `npm run build`, publish `dist` |
| **Cloudflare Pages** | Build `npm run build`, output `dist` |
| **GitHub Pages** | Publish `dist` via an action; if served under `/<repo>/`, set Vite `base` accordingly |
| **S3 + CloudFront** | Upload `dist`, set `index.html` as the default document |
| **nginx** | `root /path/to/dist; try_files $uri $uri/ /index.html;` |

### Base path

There is no client-side router, so no SPA rewrite is strictly required. If you
deploy under a subpath (for example `https://example.com/tools/samosafiles/`),
set the Vite base at build time:

```bash
npx vite build --base=/tools/samosafiles/
```

The manifest and service worker use relative URLs (`./`), so they follow the
base path.

### HTTPS

Serve over HTTPS (or `localhost`) so the service worker can register. Most hosts
provide TLS automatically.

---

## 10. PWA notes

- `sw.js` registers only in production builds.
- The cache name is `samosafiles-v5`. **Bump it when changing cache behaviour**
  so old caches are deleted on activation.
- `sw.js` precaches `./` and `./index.html`, then caches successful GET
  responses at runtime.
- The manifest currently has an empty `icons` array. Add real icons before
  submitting to an app store or expecting a polished install prompt.
- Service workers require a secure context. `http://localhost` is treated as
  secure; a LAN IP over plain HTTP is not.

### Testing an update

1. Deploy a change.
2. Reload the site twice: the first load installs the new worker, the second is
   controlled by it.
3. Check DevTools → Application → Cache Storage for the new cache name.
4. If an old version persists, use **Update on reload** or unregister the
   worker while debugging.

---

## 11. Release process

The public release is **`v2.0.0`**. The release asset is the production build,
not source-only.

### 11.1 Pre-release checklist

- [ ] `npm ci` succeeds from a clean state.
- [ ] `npm run typecheck` passes.
- [ ] `npm run build` succeeds.
- [ ] `npm run preview` loads and compresses an image and a PDF.
- [ ] `package.json` `version` matches the intended tag.
- [ ] `CHANGELOG.md` has an entry for the version.
- [ ] `README.md` links and screenshots render.
- [ ] No `node_modules/`, `dist/`, `.vercel/`, `.env`, private keys or
      `prompt.txt` are staged.
- [ ] `LICENSE` and `THIRD_PARTY_NOTICES.md` are current.

### 11.2 Bump the version

`package.json` is the source of truth:

```json
{
  "name": "samosa-files",
  "version": "2.0.0"
}
```

Use [semantic versioning](https://semver.org/): patch for fixes, minor for
backwards-compatible features, major for behaviour changes that could surprise
users (for example changing default output).

### 11.3 Build the release asset

```bash
npm ci
npm run build
```

Zip the **contents** of `dist/` (not the folder itself) so the archive extracts
to `index.html` at the top level.

PowerShell:

```powershell
$root = "D:\SAMOSA_TOOLS\samosa-pdf-compresser"
Remove-Item "$root\release" -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path "$root\release" | Out-Null
Compress-Archive -Path "$root\dist\*" -DestinationPath "$root\release\samosafiles-2.0.0-dist.zip" -Force
```

Bash:

```bash
mkdir -p release
(cd dist && zip -r ../release/samosafiles-2.0.0-dist.zip .)
```

Verify the archive:

```bash
unzip -l release/samosafiles-2.0.0-dist.zip | head -30
```

It must contain `index.html`, `manifest.webmanifest`, `sw.js` and `assets/`.

### 11.4 Tag and release

```bash
git tag -a v2.0.0 -m "SamosaFiles 2.0.0"
git push origin main
git push origin v2.0.0

gh release create v2.0.0 \
  "release/samosafiles-2.0.0-dist.zip" \
  --title "SamosaFiles v2.0.0" \
  --notes-file release-notes.md
```

Or let `gh` generate notes from commits:

```bash
gh release create v2.0.0 "release/samosafiles-2.0.0-dist.zip" \
  --title "SamosaFiles v2.0.0" --generate-notes
```

After publishing:

- [ ] Release shows the ZIP asset.
- [ ] Asset downloads and extracts correctly.
- [ ] `https://samosafiles.vercel.app` serves the same build.
- [ ] CI is green on `main`.
- [ ] GitHub detects the MIT license.
- [ ] Private vulnerability reporting is enabled (Security tab).

### 11.5 Post-release verification

```bash
# Tag exists remotely
git ls-remote --tags origin "v2.0.0"

# Release and asset exist
gh release view v2.0.0

# CI status
gh run list --workflow ci.yml --limit 3
```

---

## 12. Continuous integration

`.github/workflows/ci.yml` runs on:

- push to `main`
- pull request to `main`
- manual `workflow_dispatch`

Steps: checkout → Node 22 with npm cache → `npm ci` → `npm run typecheck` →
`npm run build` → print the largest files in `dist` → upload the build as the
`samosafiles-dist` artifact (14 days).

It does **not** deploy or publish. Vercel handles deployment; releases are
manual. This keeps secrets out of CI.

If CI fails:

| Failure | Likely cause |
|---|---|
| `npm ci` cannot find a lock entry | `package.json` changed without updating the lockfile |
| Typecheck error only on CI | Different TypeScript patch resolved; run `npm ci` locally, not `npm install` |
| Build out-of-memory | Rare; split a chunk or raise Node memory in the workflow |
| Artifact upload fails | `dist` missing because the build failed earlier |

---

## 13. Testing and verification

There is no automated browser test suite in 2.0.0. A release candidate should
pass this manual matrix on at least one desktop browser:

### Images

- [ ] JPG → JPG at 250 KB, 20 KB and 1 MB.
- [ ] PNG → PNG; dimensions shrink when needed, no quality faking.
- [ ] Transparent PNG → JPG shows white background and the note.
- [ ] Transparent PNG → WebP keeps transparency.
- [ ] Multi-format (JPG + WebP + PDF) produces correctly named files.
- [ ] A file already under the target in the same format is returned untouched.
- [ ] A file over 100 MB is rejected with a clear message.
- [ ] An unsupported type is rejected with a clear message.
- [ ] GIF produces a still image and the note.
- [ ] Impossible target returns **Best effort** with a reason.

### PDFs

- [ ] PDF → PDF under a reachable target stays selectable when structural
      optimization suffices.
- [ ] PDF → PDF with a small target rasterizes and warns about text.
- [ ] PDF → JPG produces one file per page.
- [ ] PDF → PNG and WebP produce one file per page.
- [ ] Password-protected PDF shows the unlock message.
- [ ] A PDF over 150 pages is refused with the split message.
- [ ] Image → PDF stays under the target when possible.

### UI and privacy

- [ ] Changing the target clears stale results.
- [ ] Changing formats or quality mode clears stale results.
- [ ] Download all produces a ZIP containing every output.
- [ ] Removing a file revokes its preview (no broken image later).
- [ ] Mobile layout at 360-500 px has no horizontal scroll.
- [ ] Keyboard-only operation works; icon buttons have labels.
- [ ] DevTools → Network shows no request carrying file data.
- [ ] Offline reload (production build) serves the app shell.

### Browsers

Test at least Chrome or Edge. Ideally also:

- Firefox (WebP encoding support and canvas behaviour)
- Safari desktop and iOS (HEIC decode, memory pressure, PWA install)

---

## 14. Troubleshooting

| Problem | Cause | Fix |
|---|---|---|
| `npm ci` fails with `EUSAGE` | Lockfile out of sync | Run `npm install`, commit the updated lockfile, retry `npm ci` |
| Vite fails with `crypto.hash is not a function` | Old Node version | Use Node 20+, preferably 22 |
| Port 3000 already in use | Another dev server | Stop it, or change `server.port` in `vite.config.js` |
| Blank page in dev | A runtime error before render | Check the browser console and terminal |
| Blank page in preview | Asset paths broken by a custom base | Rebuild with the correct `--base` |
| PDF actions fail immediately | PDF engine chunk did not load | Reload; check the Network tab for the chunk and worker |
| `pdf.worker` 404 after deployment | `dist/` was copied or edited by hand | Rebuild and redeploy the whole output |
| "Could not create WebP" | Browser lacks a WebP encoder | Use JPG/JPEG/PNG, or a current browser |
| HEIC/TIFF will not open | Browser decoder missing | Convert to JPG/PNG/WebP first; try Safari for HEIC |
| Compression freezes the tab | Very large file, main-thread work | Wait, close other tabs, split the PDF, try a smaller file |
| Result is larger than the original | Multiple formats selected | Each file meets the target; the combined output can exceed the input |
| "Best effort" badge | Target too small or keep-quality floor | Raise the target or switch to Fit size limit |
| Old UI after deploy | Service worker cache | Reload twice, or unregister the worker in DevTools |
| Vercel build cannot find `index.html` | Wrong root directory | Set root to `./` |
| Vercel build fails on `tsc` not found | Dev dependencies skipped | Ensure Vercel installs dev dependencies (default) |
| Git shows whole files changed | Line endings converted | Keep `.gitattributes`; use `git add --renormalize .` once if needed |

### Resetting a stubborn service worker

DevTools → Application → Service Workers → **Unregister**, then
Application → Storage → **Clear site data**, then reload.

---

## 15. Repository hygiene

Never commit:

- `node_modules/`, `dist/`, `release/`
- `.vercel/` (contains project and org IDs)
- `.env` files, API keys, signing keys
- Private or personal sample files
- The internal `prompt.txt` from the original working folder

Before the first push:

```bash
git status --short
git ls-files | Select-String -Pattern "node_modules|dist/|\.vercel|\.env|prompt\.txt"
```

Both commands should show nothing sensitive. If a secret was committed, rotate
it first; history rewriting alone is not enough.

Also check for a UTF-8 BOM (it breaks some tooling):

```powershell
$files = git ls-files
foreach ($f in $files) {
  if (Test-Path $f -PathType Leaf) {
    $bytes = [System.IO.File]::ReadAllBytes($f)
    if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) {
      "BOM: $f"
    }
  }
}
```

---

## 16. Performance tuning

If first load matters more than source-art fidelity:

1. Resize `src/assets/logo.png` and `logo_bg.png` to the displayed sizes
   (roughly 256 px and 128 px). This is the single largest win (about 2.6 MB).
2. Replace the favicon with a small dedicated `.ico`/`.png`.
3. Add real PWA icons at 192 and 512 px.
4. Consider `loading="lazy"` only if more images are added; the header image
   should stay eager.
5. Keep the PDF engine lazy. Do not import it from `App.tsx` at module scope.

If compression speed matters more than bundle size:

1. Move image encoding into a Web Worker (biggest responsiveness win).
2. Reuse a single canvas per task instead of allocating per candidate.
3. Lower search iterations for very large PDFs (quality/scale are already
   reduced above 20 pages).
4. Keep the `totalPixels * 0.005` heuristic; it avoids expensive useless
   searches.

Measure with `npm run build && npm run preview`, not the dev server.

---

## 17. Updating dependencies

```bash
npm outdated
npm update <package>
npm ci
npm run typecheck
npm run build
```

Guidelines:

- Keep `pdfjs-dist` and its worker in lockstep; the worker URL is imported from
  the same package.
- Treat React major upgrades as a project, not a patch.
- Re-run the manual PDF matrix after changing `pdf-lib` or `pdfjs-dist`.
- Commit `package-lock.json` with every dependency change.
- Check the licenses in `THIRD_PARTY_NOTICES.md` if you add a dependency.

---

## 18. Related documents

- [ARCHITECTURE.md](ARCHITECTURE.md) - how the app works
- [FILE_STRUCTURE.md](FILE_STRUCTURE.md) - file reference
- [UML.md](UML.md) - diagrams
- [COMPARISON.md](COMPARISON.md) - feature comparison
- [../CONTRIBUTING.md](../CONTRIBUTING.md) - contribution rules
- [../SECURITY.md](../SECURITY.md) - security policy
