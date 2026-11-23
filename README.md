# Fieldnotes

Aplikasi catatan lapangan etnografi kolaboratif (*offline-first*) untuk riset individu dan tim.

## Arsitektur & Fitur Utama

- **Vault Terpisah (Zotero & Obsidian Style):** Pemisahan tegas antara **Vault Pribadi** dan **Vault Tim** melalui panel navigasi kiri, lengkap dengan pohon koleksi dan penyaring `#tag`.
- **Editor Sel Modular:** Penulisan berbasis sel dinamis (`Teks`, `Wawancara` dengan pemutar/perekam suara serta metadata informan di atas kanvas, dan `Ruang` untuk dokumentasi gambar/sketsa beserta konteks spasial).
- **Footer Catatan Akademik:** Kolom catatan kaki / rujukan teori, `#tag`, tautan catatan terkait (*backlinks*), serta status simpan otomatis (*auto-save* 300ms ke IndexedDB).
- **Graph View:** Pemetaan relasi antar catatan di dalam folder maupun lintas folder pribadi.
- **Abstrak & Pustaka Folder:** Penyusunan abstrak otomatis dari catatan dalam folder, serta pencarian pustaka akademik langsung melalui OpenAlex & Google Scholar dengan dukungan format **APA 7th**, **Chicago**, **ASA**, dan ekspor **`.bib` (Zotero)**.
- **Impor & Ekspor:** Impor catatan dari `.docx`, `.md`, dan `.txt`; ekspor ke Markdown (`.md`), `.csv`, dan `.bib`.

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS v4
- **Penyimpanan Lokal:** Dexie.js (IndexedDB) + *BroadcastChannel*
- **Visualisasi Graph:** HTML5 Canvas Force-Directed Graph
- **Literatur & AI:** OpenAlex API + Google Gemini API (opsional via *Bring Your Own Key* di Pengaturan → AI)

## Pengembangan Lokal

```bash
npm install
npm run dev
```

Untuk *build* produksi:

```bash
npm run build
```

## Akun Demo

Seluruh data demo berjalan secara lokal di IndexedDB browser masing-masing pengguna:

- **Email:** `bayu@fieldnotes.id`, `andi@fieldnotes.id`, atau `citra@fieldnotes.id`
- **Kata sandi:** `password123`
- **Kode Lobby Tim:** `KRGK-26` dan `PASR-09`

## Deployment (Vercel)

Repositori ini telah dilengkapi `vercel.json` dan tidak memerlukan *environment variable* tambahan untuk mode demo (API Key Gemini opsional dimasukkan langsung oleh masing-masing pengguna di menu `Pengaturan → AI`).
