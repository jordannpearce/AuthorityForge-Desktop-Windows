# Publishing AuthorityForge to the Microsoft Store

AuthorityForge for Windows is a Tauri app. Tauri produces **EXE (NSIS) and MSI installers**,
so the app is submitted to the Store as an **"EXE or MSI app"**: the Store listing links to
your installer, which you host at a stable HTTPS URL.

## 1. One-time setup

1. **Developer account.** Sign in at <https://partner.microsoft.com/dashboard> and enroll as a
   developer (individual or company). A company account lets the listing show "Pearce Studios".
2. **Reserve the name.** Apps and games → **New product** → **EXE or MSI app** → reserve
   `AuthorityForge`.
3. **Publisher name ≠ product name.** Already handled: `tauri.conf.json` sets
   `"publisher": "Pearce Studios"` and the product is `AuthorityForge`.
4. **Code-signing certificate.** Store EXE/MSI installers must be code-signed. Options:
   - **Azure Trusted Signing** (cheapest, works in CI). Add to `tauri.conf.json`:
     ```json
     "bundle": { "windows": { "signCommand": "trusted-signing-cli -e https://<region>.codesigning.azure.net -a <account> -c <profile> %1" } }
     ```
   - **OV/EV certificate** installed on the build machine:
     ```json
     "bundle": { "windows": { "certificateThumbprint": "<THUMBPRINT>", "digestAlgorithm": "sha256", "timestampUrl": "http://timestamp.digicert.com" } }
     ```

## 2. Build the Store installer

The Store requires the **offline WebView2 installer** (no downloads during install). That
setting lives in `src-tauri/tauri.microsoftstore.conf.json` and is applied with:

```powershell
cd AuthorityForge-Desktop-Windows
npm install
$env:VITE_API_URL = "https://api.authorityforge.org"
npm run app:build:store
```

Output: `src-tauri\target\release\bundle\nsis\AuthorityForge_1.0.0_x64-setup.exe`

Or run the **Desktop (Windows)** GitHub Action — it builds both the direct and Store variants
and uploads them as artifacts.

## 3. Host the installer

Upload the signed `.exe` to a **versioned, permanent HTTPS URL**, e.g.
`https://downloads.authorityforge.org/windows/1.0.0/AuthorityForge_1.0.0_x64-setup.exe`.
Don't overwrite a URL after submission — each new version gets a new URL.

## 4. Fill in the submission

| Field | Value |
| --- | --- |
| Package URL | your versioned installer URL |
| Architecture | x64 |
| Installer parameters | `/S` (NSIS silent install). For the MSI use `/quiet`. |
| App type | EXE |
| Category | Business |
| Privacy policy URL | `https://authorityforge.org/privacy` (required — the app signs users in) |
| Website | `https://authorityforge.org` |
| Support contact | your support email |

**Listing assets** (in `docs/store-screenshots/`, 1920×1080, rendered from the real app):
dashboard, brand report, AI visibility, brand footprint, light mode. The Store needs at least
one screenshot at 1366×768 or larger.

**Store logos:** `src-tauri/icons/` has `StoreLogo.png` and the Square logos.
Use `icon.png` (512 px) or `app-icon.png` (1024 px) for the 1:1 Store logo. To regenerate every
size from a new design: replace `app-icon.png` and run `npm run icons`.

**Description (suggested):**
> AuthorityForge shows how your brand appears everywhere people search — Google Search,
> Google Maps, AI Overviews, AI Mode and Gemini. Track social profiles, Web 2.0 properties,
> citations, backlinks and Google index status, get a single authority score per brand, and
> see exactly what to build next. Requires an AuthorityForge account (invite-only).

**Notes for certification** (important — accounts are invite-only, so testers need one):
> Create a reviewer login in Admin → Users (Growth plan) and paste the email and password here.

## 5. Updates

For EXE/MSI Store apps you ship updates by submitting a new version with a new installer URL.
Bump `version` in `apps/desktop/package.json`, `src-tauri/tauri.conf.json` and
`src-tauri/Cargo.toml`, build, sign, upload, and submit.

## Checklist

- [ ] Gateway deployed and `https://api.authorityforge.org/healthz` returns `{"ok":true}`
- [ ] `VITE_API_URL` set to the production gateway when building
- [ ] Installer built with `tauri.microsoftstore.conf.json` (offline WebView2)
- [ ] Installer code-signed
- [ ] Installer hosted at a versioned HTTPS URL
- [ ] Privacy policy live
- [ ] Reviewer account created and added to certification notes
