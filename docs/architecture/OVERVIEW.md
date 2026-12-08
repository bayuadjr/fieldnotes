# Architecture Overview — Fieldnotes (Local-First Browser Prototype)

> **Status Arsitektur Saat Ini:** Implementasi aktual saat ini adalah **prototipe aplikasi web lokal di browser (*local-first browser workspace*)** tanpa server backend. Rencana integrasi backend cloud (Supabase Auth/RLS/Edge Functions) dan PWA (*Service Worker*) tercatat terpisah di bagian **Planned Future Cloud & PWA Roadmap** di bawah.

## Current Implemented Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│                   Browser Runtime (React 18 + Vite 6)                │
│                                                                      │
│  ErrorBoundary -> App.tsx (History API URL Sync + Dual Vault State)  │
│    ├── AuthGate.tsx (Local PBKDF2-SHA256 Access Gate, Non-Cloud)     │
│    ├── ZoteroSidebar.tsx (Personal / Team Vaults, Tree, Tags)        │
│    ├── FieldnoteEditor.tsx (Emik Cells, Etik, Follow-up, Insight)    │
│    ├── GraphWorkspaceView.tsx & PersonalGlobalGraph.tsx (Canvas)     │
│    ├── FolderAiPanel.tsx (Draft Abstract + OpenAlex Bibliography)    │
│    ├── TeamDigestView.tsx (Member Lenses & Fault Lines)              │
│    └── SettingsModal.tsx (Profile, Local Password, BYOK, JSON I/O)   │
│                                                                      │
│  Local Persistence Layer:                                            │
│    ├── IndexedDB (Dexie.js): researchers, projects, notes,           │
│    │     attachments, themes, links                                  │
│    ├── sessionStorage: optional BYOK Gemini key + external AI consent│
│    ├── localStorage: text-only emergency drafts (media stripped)     │
│    └── BroadcastChannel: same-browser multi-tab sync ONLY            │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ Explicit Opt-In Consent Required
                 ┌──────────────┴──────────────┐
                 ▼                             ▼
   Google Gemini API (BYOK)          OpenAlex REST API
   (Direct HTTPS fetch, 15s          (Direct HTTPS GET, 15s
    timeout, anonymized payload)      timeout, https:// DOI check)
```

## Explicit Capability Matrix (Current Prototype)

| Capability | Status | Exact Implementation |
| :--- | :--- | :--- |
| **Local Data Persistence** | **Implemented** | Dexie.js IndexedDB (`FieldnotesEthnographyDB_v2`) persists across page reloads. |
| **Post-Load Offline Usage** | **Partial** | After the page loads, note CRUD, Emik/Etik editing, local graph, `.docx`/`.md`/`.txt` import, `.md`/`.csv`/`.bib`/`.json` export, and local extractive drafts work offline. Gemini, OpenAlex, and browser cloud STT require connectivity. |
| **Offline Cold-Start** | **Not Implemented** | No Service Worker (`sw.js` / Workbox). Reloading while offline returns a browser network error. |
| **Installable PWA** | **Not Implemented** | No `manifest.webmanifest` or Service Worker. |
| **Cross-Tab Sync (Same Browser)** | **Implemented** | `BroadcastChannel('fieldnotes_lobby_realtime_v2')` reloads workspace state across tabs in the same browser profile. |
| **Cross-Device Cloud Sync** | **Not Implemented** | No backend server. Team Lobby codes exist only in the local browser's IndexedDB. |

## Key Security & Privacy Controls (Prototype)

1. **Informant Anonymization (`aiService.ts`):** When `note.is_anonymized === true`, real `informant_name` values are redacted across all external AI/OpenAlex payloads and scoped JSON backups.
2. **Explicit External AI Consent & BYOK Session Isolation:** External Gemini and OpenAlex requests require explicit session opt-in. BYOK Gemini keys are stored in `sessionStorage` (not `localStorage`) and cleared on logout/reset.
3. **Audio & ASR Separation (`FieldnoteEditor.tsx`):** Audio recordings stay local in IndexedDB. Browser `SpeechRecognition` is strictly opt-in (OFF by default) with cloud-streaming disclosure; raw ASR text is stored separately from researcher verbatim quotes.
4. **Local Access Gate (`localAuth.ts`):** Passwords use Web Crypto `PBKDF2-SHA256` (100,000 iterations + 16-byte random salt) for local profile separation, with clear UI notices that this is not cloud auth and does not encrypt IndexedDB at rest.
5. **Transport & Browser Headers (`vercel.json`):** Enforces `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.
6. **Safe Import/Export:** `.docx` import enforces file-size (10 MB) and decompressed XML (20 MB) limits; CSV export neutralizes spreadsheet formula injection (`=`, `+`, `-`, `@`); OpenAlex `doi_url` links allow `https://` only.

## Planned Future Cloud & PWA Roadmap (Not Yet Implemented)

1. **Backend & Cross-Device Sync:** Authenticated multi-user backend (e.g., Supabase Auth + PostgreSQL with Row-Level Security + encrypted object storage for audio/images).
2. **Server-Side AI Proxy:** Move Gemini API keys to backend Edge Functions so keys never reside in client browsers.
3. **True Offline-First PWA:** Add Service Worker caching (Workbox / `vite-plugin-pwa`) and `manifest.webmanifest` for offline cold-start in low-connectivity field sites.
4. **Conflict Resolution:** Version vectors / CRDT evaluation for concurrent offline edits across devices.
