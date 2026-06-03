# Architecture Overview

## High-Level Flow

```
┌──────────────────────────────────────────────┐
│               Browser (PWA)                   │
│  ┌──────────┐   ┌────────┐   ┌──────────┐   │
│  │  React   │   │ Dexie  │   │ Media    │   │
│  │  + Vite  │◄──► (Index │   │ Recorder │   │
│  │          │   │  edDB) │   │  API     │   │
│  └────┬─────┘   └────────┘   └──────────┘   │
│       │                                       │
└───────┼───────────────────────────────────────┘
        │
        │ Background Sync (online)
        ▼
┌───────────────────────────────────────────────┐
│              Supabase                         │
│  ┌──────────┐  ┌──────────┐  ┌────────────┐  │
│  │PostgreSQL│  │   Auth   │  │   Storage  │  │
│  │  (RLS)   │  │(email/pw)│  │   (audio)  │  │
│  └────┬─────┘  └──────────┘  └────────────┘  │
│       │                                        │
│  ┌────▼──────────────────┐                    │
│  │   Edge Functions      │                    │
│  │  ┌────────┐ ┌───────┐ │                    │
│  │  │ Gemini │ │OpenAI │ │                    │
│  │  │ Proxy  │ │(Open  │ │                    │
│  │  │        │ │ Alex) │ │                    │
│  │  └────────┘ └───────┘ │                    │
│  └───────────────────────┘                    │
└───────────────────────────────────────────────┘
```

## Key Design Decisions

### Offline-First
- All writes go to IndexedDB (Dexie.js) first
- Background Sync API handles upload when online
- Conflict resolution: last-write-wins dengan version vector (fase 1)
- Audio blobs disimpan di IndexedDB, upload ke Supabase Storage saat sync

### API Key Security
- Gemini & OpenAlex API keys **hanya di Edge Functions**
- Frontend never sees the keys — calls Edge Functions instead
- Edge Functions = thin proxy + response transformation

### RLS Strategy
- `user_id` from `auth.uid()` on every table
- `project_members` table determines read access for workspace features
- Owner can delete; collaborator can CRUD notes; viewer read-only

### Graph View
- react-force-graph with two data sources: personal vs workspace
- Edges: manual (solid), AI-suggested (dashed), shared-theme (thin background)
- Demo: render ~200 nodes without physics simulation complexity

## Open Architecture Questions
1. CRDT or last-write-wins for concurrent offline edits?
2. Gemini model selection: Gemini 1.5 Flash (speed) vs Pro (accuracy)?
3. Audio transcription: streaming or batch via Edge Function?
4. PWA Cache API vs IndexedDB untuk audio blobs besar?
