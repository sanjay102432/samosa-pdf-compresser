# Security Policy

SamosaFiles is a client-side web tool. It has no backend, no accounts and no
file storage, which removes most of the usual attack surface. Reports are still
welcome.

---

## Supported versions

| Version | Supported |
|---|---|
| **2.0.x** | ✅ Yes |
| Earlier private builds | ❌ No |

Only the deployed site at **https://samosafiles.vercel.app** and the latest
release are supported.

---

## Reporting a vulnerability

**Please do not open a public issue for a security problem.**

Use GitHub's private reporting:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability**.
3. Describe the issue, affected version and reproduction steps.

If private reporting is unavailable, contact the maintainer through the GitHub
profile linked on the repository and ask for a private channel.

### What to include

- Affected URL/version and browser.
- Impact: data exposure, code execution, denial of service, etc.
- Reproduction steps or a proof of concept.
- Whether it needs a malicious file, a malicious site, or a compromised
  dependency.
- A suggested fix, if you have one.

### What to expect

- Acknowledgement within a reasonable time.
- A fix in the next deployment for confirmed issues.
- Credit in the release notes if you want it.

Please allow time for a fix before public disclosure.

---

## Threat model

### Design properties

- Files are processed **in the browser** with Canvas, `createImageBitmap`,
  PDF.js and pdf-lib. There is no upload endpoint.
- No analytics, crash reporting, ad SDK, cookies or user accounts.
- The production site is static and served over HTTPS by Vercel.
- A service worker caches the app shell; it does not cache or transmit user
  files.

### In scope

- Cross-site scripting (XSS) through file names, metadata, PDF content or URL
  parameters.
- Service-worker cache poisoning or scope escalation.
- Prototype pollution or unsafe deserialization in the app or bundled
  libraries.
- Denial of service that is remotely triggerable without a local file (for
  example a crafted URL causing an infinite loop).
- Dependency vulnerabilities that are reachable in the shipped bundle.
- Privacy regressions: any code path that sends file data or derived content
  off-device.

### Out of scope

- Vulnerabilities in the user's browser, PDF.js, pdf-lib, React or Vite that are
  not reachable in this app — report those upstream first.
- A malicious file crashing the user's own tab (local denial of service) unless
  it is remotely triggerable or persistent.
- Password-protected PDFs failing to open; this is a documented limitation.
- Quality or size results that do not meet expectations.
- Issues that require a rooted device or physical access.
- Vercel platform vulnerabilities — report those to Vercel.

---

## Handling of user files

- The file picker and drag-and-drop API give the app read access only to the
  files the user selects.
- Files are held in memory as `File`/`Blob` objects and released when the page
  is closed or items are removed.
- Preview and result URLs are object URLs scoped to the page and revoked after
  use.
- Downloaded results are created locally with `<a download>`.
- No file names, sizes or contents are logged or transmitted.

---

## Dependency hygiene

- `package-lock.json` pins exact versions.
- CI runs `npm ci`, typechecks and builds on every push.
- Dependabot or manual review should be used for security updates.
- Keep the PDF.js worker version in sync with `pdfjs-dist`.

---

## Safe harbour

We will not pursue legal action against researchers who act in good faith,
avoid privacy violations and data destruction, and give us reasonable time to
fix an issue before disclosure.

Thank you for helping keep SamosaFiles users safe.
