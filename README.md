# Fieldnotes

**Prototipe ruang kerja catatan lapangan etnografi berbasis browser (*local-first*)** yang berakar pada epistemologi antropologi (pemisahan Emik/Etik, refleksivitas, dan preservasi ambiguitas).

> **Catatan Ruang Lingkup & Batasan Prototipe:**
> - **Penyimpanan Lokal Browser (IndexedDB):** Seluruh proyek, catatan, lampiran, dan profil tersimpan secara lokal di browser ini melalui Dexie.js (IndexedDB). Tidak ada server backend atau sinkronisasi cloud antar-perangkat pada versi prototipe ini.
> - **Kemampuan Offline Pasca-Muat (Bukan PWA):** Setelah halaman termuat, pencatatan, editor Emik/Etik, graph lokal, impor `.docx`/`.md`/`.txt`, dan ekspor `.md`/`.csv`/`.bib`/`.json` tetap berjalan tanpa koneksi internet. Namun aplikasi ini **bukan PWA** (tidak memiliki Service Worker atau `manifest.webmanifest`) sehingga **tidak mendukung *offline cold-start*** jika halaman dimuat ulang tanpa koneksi.
> - **Sinkronisasi Antar-Tab (Satu Browser):** Fitur **Vault Tim / Lobby** menggunakan `BroadcastChannel` untuk sinkronisasi instan antar-tab di profil browser yang sama — **belum** mendukung kolaborasi lintas perangkat.
> - **Akses Lokal (Bukan Cloud Auth):** Gerbang masuk menggunakan hash PBKDF2-SHA256 lokal di IndexedDB (bukan autentikasi cloud dan tidak mengenkripsi IndexedDB terhadap akses langsung ke perangkat). **Jangan gunakan kata sandi pribadi/institusional asli.**

## Arsitektur & Fitur Utama

- **Vault Terpisah (Zotero & Obsidian Style):** Pemisahan antara **Vault Pribadi** dan **Vault Tim** melalui sidebar kiri, pohon koleksi, penyaring `#tag`, dan sinkronisasi URL (History API) yang mendukung *Refresh* serta tombol *Back/Forward* browser.
- **Pemisahan Emik / Etik & Editor Modular:**
  - **Observasi (Emik):** Sel modular (`Teks`, `Wawancara` dengan rekaman/unggah audio lokal & opsi *SpeechRecognition* browser *opt-in* yang terpisah dari kutipan verbatim, dan `Ruang` untuk gambar/sketsa).
  - **Interpretasi Peneliti (Etik)**, **Tindak Lanjut Lapangan (Follow-up)**, dan **Field Insight (Refleksi Kritis & Posisionalitas)** tersimpan secara terpisah dan simetris pada autosave, draf darurat, serta ekspor.
- **Graph View (HTML5 Canvas):** Pemetaan relasi antar catatan di dalam folder maupun lintas folder pribadi, dengan tinjauan eksplisit (`Terima / Ambigu / Tolak`) atas saran tautan AI.
- **Draf Abstrak & Pustaka OpenAlex:**
  - Persetujuan eksplisit (*opt-in*) sebelum mengirim teks catatan ke layanan eksternal, dengan **anonimisasi ketat** atas nama informan yang disamarkan (`is_anonymized`).
  - Pencarian literatur ilmiah melalui **OpenAlex API** (dukungan kueri bilingual Indonesia & Inggris) dengan format sitasi **APA 7th**, **Chicago**, **ASA**, dan ekspor **`.bib` (Zotero)**.
  - Kunci API Gemini (opsional, *Bring Your Own Key*) disimpan di `sessionStorage` dan dibersihkan saat keluar/reset.
- **Impor, Ekspor & Cadangan JSON:**
  - Impor dokumen `.docx`, `.md`, dan `.txt` (dengan batas ukuran & proteksi dekompresi aman).
  - Ekspor ke Markdown Obsidian (`.md`), `.csv` (dengan sanitasi formula & UTF-8 BOM), `.bib`, serta **Cadangan & Pulihkan JSON** per peneliti secara atomik.

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS v4
- **Penyimpanan Lokal:** Dexie.js (IndexedDB), `sessionStorage` (BYOK key & consent), `localStorage` (draf darurat teks & sesi lokal), `BroadcastChannel` (antar-tab satu browser)
- **Visualisasi Graph:** HTML5 Canvas Force-Directed Graph (dengan auto-settle *requestAnimationFrame* & `ResizeObserver`)
- **Literatur & AI Eksternal (Opsional):** OpenAlex REST API + Google Gemini API (`gemini-2.0-flash`, BYOK)
- **Pengujian & Kualitas:** ESLint, TypeScript (`tsc --noEmit`), Vitest + `fake-indexeddb`

## Pengembangan Lokal & Verifikasi

```bash
npm install
npm run dev
```

Perintah kualitas kode & build:

```bash
npm run lint      # ESLint
npx tsc --noEmit  # TypeScript type-check
npm test          # Vitest regression test suite
npm run build     # Production build
```

## Akun Demo Lokal

Seluruh data demo berjalan secara lokal di IndexedDB browser masing-masing pengguna:

- **Email demo:** `bayu@fieldnotes.id`, `andi@fieldnotes.id`, atau `citra@fieldnotes.id`
- **Akses cepat demo:** Tersedia langsung dari layar masuk lokal (atau buat profil lokal baru dengan kata sandi acak khusus demo).
- **Kode Lobby Tim (Lokal Browser):** `KRGK-26` dan `PASR-09`

## Deployment (Vercel)

Repositori ini dilengkapi `vercel.json` (SPA rewrite + header keamanan `CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) dan tidak memerlukan *environment variable* backend untuk mode prototipe lokal.

## Roadmap Masa Depan (Belum Diimplementasikan)

- Sinkronisasi cloud lintas perangkat & autentikasi multi-pengguna berbasis backend (mis. Supabase Auth + PostgreSQL RLS + Storage terenkripsi).
- Proxy backend / Edge Functions untuk kunci AI agar tidak pernah menyentuh browser.
- Service Worker & PWA Manifest untuk dukungan *offline cold-start* penuh di lapangan.
