# AuthorityForge for Windows

Desktop app for [AuthorityForge](https://authorityforge.org): brand authority across Google Search,
Google Maps, AI Overviews, AI Mode and Gemini. React + TypeScript UI in a Tauri 2 (Rust) shell.
Talks only to the AuthorityForge API at `https://api.authorityforge.org`
([AuthorityForge-Desktop-API-Server](https://github.com/jordannpearce/AuthorityForge-Desktop-API-Server)).
No provider API keys live in the app; the session token is stored in Windows Credential Manager.

## Download a build
Every push to `main` builds the app on GitHub: **Actions → Build Windows app → latest run → Artifacts**.
- `AuthorityForge-Windows-installer` — `.exe` (NSIS) and `.msi` for direct install
- `AuthorityForge-Windows-microsoft-store` — Store variant with the offline WebView2 installer

Builds are unsigned until a code-signing certificate is added, so Windows SmartScreen shows a
warning (More info → Run anyway).

## Develop
```bash
npm install
echo VITE_API_URL=http://localhost:8080 > .env.local   # or leave unset for production API
npm run app:dev      # native window with hot reload (Windows: needs Rust + WebView2)
npm run dev          # UI only, in a browser at http://localhost:1420
```

## Build locally (Windows)
```powershell
npm install
npm run app:build          # .exe + .msi
npm run app:build:store    # Microsoft Store variant
```
Output: `src-tauri\target\release\bundle\`.

## Microsoft Store
See [docs/MICROSOFT_STORE.md](docs/MICROSOFT_STORE.md). Listing screenshots are in `docs/store-screenshots/`.

## Structure
```
src/            React app — pages, components, theme (dark/light), API client
src-tauri/      Rust shell — window, single instance, secure session storage, icons, configs
docs/           Store guide + screenshots
```
