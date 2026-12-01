# JGO ACARS

Minimalistic, site-first, open-source-ready flight tracking client for **JetsGo Portugal**, built with **Tauri v2 (Rust + React + TypeScript)**.

## Architecture
- **100% API-driven** via the pilot's `X-API-Key` against `/api/v1/acars/*`.
- **Site-first:** Dispatch, route/charter selection, rules administration, debrief charts, and Discord bot status boards live on the JGO website.
- **White-label ready:** Airline branding and default endpoints live in `brand.config.json`, and backend communication sits behind `BackendAdapter`.

## Development

### Prerequisites (Windows)
- Node.js 20+ (`npm`)
- Rust toolchain (`rustup` / `cargo`) + Windows WebView2 Runtime for native desktop builds

### Run Frontend Preview (Browser)
```powershell
npm install
npm run dev
```

### Run Full Tauri v2 Desktop App
```powershell
npm install
npm run tauri dev
```
