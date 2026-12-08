FIELDNOTES
Product Requirements Document
Versi 2.1 — Vision & Product Spec · Grounded in Anthropological Epistemology
> **Catatan Status Implementasi Saat Ini (Prototipe Browser Lokal):**
> Dokumen PRD ini mendefinisikan visi produk penuh Fieldnotes (termasuk target jangka panjang PWA *offline cold-start*, Supabase Auth + RLS, dan sinkronisasi cloud antar-perangkat). Implementasi kode yang tersedia saat ini adalah **prototipe ruang kerja lokal di browser (IndexedDB + BroadcastChannel antar-tab)** — bukan PWA dan belum terhubung ke backend cloud. Lihat `README.md` dan `docs/architecture/OVERVIEW.md` untuk detail arsitektur yang benar-benar terimplementasi saat ini.

Changelog dari v2.0:
• Graph View naik ke Should Have dengan dua mode: Personal Graph + Workspace Graph
• Team Digest dikembalikan — ringkasan faktual catatan tim, bukan interpretasi
• 'Area belum tercakup' dihapus dari Team Digest — murni siapa catat apa
• Semua nama fitur diupdate ke bahasa yang lebih natural dan engaging
• Graph View demo scope diperjelas: minimal tapi fungsional


1. Executive Summary
Fieldnotes adalah Progressive Web App (PWA) yang berfungsi sebagai asisten metodologis untuk peneliti etnografi — bukan aplikasi produktivitas AI generik. Dirancang offline-first untuk kondisi lapangan Indonesia, aplikasi ini mengurangi beban mekanis fieldwork tanpa menggantikan proses interpretasi yang menjadi jantung dari tradisi riset kualitatif.

Mantra Desain:
"AI mengurangi beban mekanis. Manusia tetap memegang kendali interpretasi."
Setiap fitur harus membebaskan waktu untuk berpikir — bukan menggantikan berpikir.

2. Problem Statement
Problem Individual Peneliti
	•	Catatan tersebar di buku fisik, voice memo, galeri foto — tidak ada koneksi semantik antar fragmen data
	•	Transkripsi manual: 1 jam rekaman = 3–4 jam transkripsi, menguras energi analitis sebelum bisa mulai berpikir
	•	Proses memberi label tema pada teks dilakukan manual, rentan inkonsistensi dan tidak ada jejak epistemologisnya
	•	Tidak ada tools yang memahami konteks multilingual Indonesia: campuran Bahasa Indonesia, Jawa ngoko, Jawa krama, dan dialek lokal

Problem Kolektif Tim Fieldwork
	•	Asimetri informasi antar anggota: Bayu tau A tapi tidak tau B yang dicatat Andi — dan sebaliknya
	•	Tumpang tindih observasi tanpa koordinasi — dua anggota catat hal yang sama tanpa sadar
	•	Positionality kolektif tidak pernah dieksplisitkan — anggota tim membawa theoretical lens berbeda tanpa disadari satu sama lain
	•	Rekap pasca-lapangan memakan 2–3 jam hanya untuk konsolidasi data mentah sebelum bisa mulai analisis

3. Core Philosophy
Prinsip
Artinya dalam Praktik
AI sebagai reflective co-thinker
AI tidak pernah mengklaim kebenaran interpretatif — selalu dalam posisi mengajukan, bukan memutuskan
Preservasi ambiguitas
Kontradiksi dan ketidakjelasan dalam data bukan bug — melainkan sumber wawasan etnografis yang berharga
Peneliti sebagai otoritas final
Setiap output AI adalah draft yang wajib diverifikasi, bukan kesimpulan yang bisa langsung diterima
Traceability
Selalu ada jejak yang bisa dilacak antara data mentah dan output AI — tidak ada black box
Slow thinking by design
UX yang mendorong refleksi di titik-titik kritis, bukan kecepatan klik di semua titik
Positionality visible
Sistem membantu peneliti dan tim menyadari lens teoritis yang mereka bawa ke lapangan
Epistemologi lokal
Sistem memahami kompleksitas linguistik dan kultural Indonesia — bukan sekadar terjemahan tools barat

4. User Personas
Persona 1 — Bayu (Mahasiswa Antropologi S1/S2)
	•	Turlap bersama tim 3–5 orang, lokasi dengan koneksi internet tidak stabil
	•	Pulang lapangan: langsung summary apa yang didapat, simpan data, langsung pakai untuk tugas
	•	Pain point: energi habis untuk administrasi data sebelum sempat berpikir analitis
	•	First win: pulang lapangan, buka app — langsung tau apa yang sudah dimiliki tim, langsung bisa mulai nulis

Persona 2 — Peneliti Lembaga (Profesional)
	•	Riset komprehensif multi-lokasi, tim besar dengan latar teoritis yang berbeda-beda
	•	Pain point: perbedaan lens antar anggota tidak pernah dikelola secara eksplisit — muncul sebagai konflik di akhir
	•	Kebutuhan: tools yang membantu tim menyadari dan mendialogkan perbedaan sudut pandang sejak awal
	•	First win: laporan akhir yang mencerminkan kekayaan perspektif tim, bukan dominasi satu suara

5. Feature Naming Convention
Semua nama fitur menggunakan bahasa yang engaging dan worth-it untuk diklik — bukan jargon metodologis yang terasa seperti homework.

Nama Lama (Dihindari)
Nama Baru (Dipakai)
Alasan
Memo Analitik Terbimbing
Field Insight
Terasa seperti reward, bukan tugas
Thematic Coding Assistant
Theme Detector
Aktif, langsung ke fungsi
Collaborative Disagreement Space
Tension Log
Singkat, memorable, tidak judgmental
Team Coverage Overview
Team Digest
Familiar — seperti morning briefing
Reflexivity Journal
Field Mirror
Metafor yang kuat: cermin diri di lapangan
Contradiction Tracker
Fault Lines
Imagery geologis — ketegangan yang bermakna
Positionality Map
My Lens
Personal, jelas, tidak intimidating
Perspective Drift
Perspective Drift
Sudah kuat — dipertahankan
Memo Analitik
Field Insight
Konsisten dengan naming convention baru

6. Feature Requirements (MoSCoW)
Must Have
Fitur
Nama di UI
Deskripsi
Acceptance Criteria
Offline-first note editor
Notes
Catat observasi, wawancara, artefak, memo tanpa internet
Note tersimpan dan terbaca saat airplane mode aktif
Project management
Projects
Satu project = satu situs turlap
Buat, buka, arsipkan project dalam < 30 detik
Supabase Auth + RLS
—
Login email/password, data terisolasi per user
User lain tidak bisa akses data
Audio recording + verified transcription
Voice Notes
Rekam audio, transkripsi AI sebagai DRAFT wajib diverifikasi
Confidence score per segmen ditampilkan, status 'Belum Diverifikasi' jelas terlihat
Field Insight
Field Insight
Pertanyaan reflektif setelah sesi fieldwork — peneliti menulis insight sendiri
3 pertanyaan reflektif muncul setelah simpan note, opsional tapi dianjurkan
Team Digest
Team Digest
Ringkasan faktual catatan anggota tim — siapa mencatat apa, bukan interpretasi
Digest menampilkan topik per anggota tanpa rekomendasi 'area yang kurang'

Should Have
Fitur
Nama di UI
Deskripsi
Acceptance Criteria
Theme Detector
Theme Detector
AI sarankan tema disertai alasan — Terima/Tolak/Tandai Ambigu
Opsi 'Ambigu' tersedia setara dengan Terima/Tolak, saran tidak langsung menimpa teks
Graph View — dua mode
Graph
Personal Graph (notes pribadi) + Workspace Graph (notes tim)
Dua mode bisa diswitch, klik node menampilkan preview note
Perspective Drift
Perspective Drift
Deteksi lens teoritis per anggota + temporal drift mingguan
Deteksi aktif setelah minimal 5 note per anggota, label AI bisa ditolak peneliti
Tension Log
Tension Log
Ruang eksplisit untuk perbedaan interpretasi antar anggota tim
Status 'Intentionally Unresolved' tersedia setara dengan Resolved
Field Mirror
Field Mirror
Jurnal refleksivitas harian — tidak dianalisis AI, ruang pribadi peneliti
Tidak ada tombol share/export, tidak ada AI processing di ruang ini
Fault Lines
Fault Lines
Tandai dan kelola kontradiksi dalam data tanpa harus menyelesaikannya
Kontradiksi bisa dibiarkan unresolved tanpa warning dari sistem

Could Have
Fitur
Nama di UI
Deskripsi
Fieldwork Timeline
Timeline
Kronologi observasi berdasarkan observed_at — bukan created_at
Blind Spot Prompt
Weekly Nudge
Analisis pattern pencatatan mingguan + pertanyaan reflektif
Interview Echo
Echo
Frekuensi kata informan — cermin linguistik tanpa interpretasi AI
Theory Bridge
Concept Finder
AI identifikasi konsep teoritis — peneliti cari literatur sendiri
My Lens
My Lens
Positionality map yang dibuat manual di awal fieldwork

Won't Have — Demo Phase
	•	Monetisasi & paywall — ditunda hingga post-launch validation
	•	AI Auto-Summary individual note — dihapus permanen, diganti Field Insight
	•	One-click Auto-code — dihapus permanen
	•	Auto-merge duplicate notes — dihapus permanen, perbedaan perspektif adalah data
	•	AI-generated field descriptions — dihapus permanen
	•	Export PDF/CSV — ditambahkan di fase produksi

7. Graph View — Deep Dive
Graph View adalah core feature untuk analisis dan knowledge sharing — bukan bonus visual.
Inspired by Obsidian — tapi dengan dua mode yang tidak ada di Obsidian.

7.1 Dua Mode
Personal Graph
	•	Menampilkan semua notes pribadi peneliti lintas project
	•	Untuk reflektivitas: melihat koneksi ide personal yang berkembang dari waktu ke waktu
	•	Stimulasi untuk membuka notes lama yang mungkin relevan dengan notes baru
	•	Hanya visible ke peneliti sendiri

Workspace Graph
	•	Menampilkan semua notes seluruh anggota tim dalam satu project
	•	Untuk melihat keselarasan dan keutuhan kolektif data tim
	•	Membantu mengatasi asimetri informasi: Bayu bisa lihat node milik Andi dan klik untuk baca
	•	Visible ke semua member dengan role collaborator dan owner

7.2 Tipe Node
Tipe Node
Simbol
Deskripsi
Observasi
● Hijau teal
Apa yang peneliti lihat langsung di lapangan
Wawancara
● Biru
Apa yang informan katakan — data emik
Artefak
● Oranye
Objek fisik yang diamati dan didokumentasikan
Field Insight
● Kuning
Refleksi dan interpretasi awal peneliti
Fault Lines
● Merah
Node khusus untuk kontradiksi dan ketegangan data

7.3 Tipe Link
Tipe Link
Visual
Dibuat Oleh
Manual link
Garis solid — label ditulis peneliti
Peneliti — eksplisit dan disengaja
AI suggested link
Garis dashed — perlu konfirmasi
AI deteksi kemiripan semantik — Terima/Tolak
Shared theme link
Garis tipis di background
Otomatis berdasarkan shared tag tema

7.4 Label Link yang Tersedia
	•	Menjelaskan — note ini memberikan konteks untuk note itu
	•	Berkontradiksi — note ini bertentangan dengan note itu
	•	Memperkuat — note ini mengkonfirmasi note itu
	•	Perlu diklarifikasi — koneksi ini masih belum jelas
	•	Custom — peneliti tulis label sendiri

7.5 Demo Scope (Minimal tapi Fungsional)
// Yang dibangun untuk demo:
✅ Render nodes + edges via react-force-graph
✅ Dua mode: Personal Graph / Workspace Graph
✅ Warna berbeda per tipe note
✅ Klik node → preview note muncul
✅ Manual linking antar notes
✅ AI suggested link (dashed, perlu konfirmasi)

// Skip untuk demo, dibangun post-validation:
❌ Physics simulation yang complex
❌ Filter & search dalam graph
❌ Edge label rendering
❌ Timeline mode dalam graph
❌ Cluster view

8. Perspective Drift — Deep Dive
Fitur orisinal Fieldnotes untuk collective ethnography.
Tidak ada tools fieldwork manapun yang mengimplementasikan collective positionality detection.

8.1 Dua Dimensi Deteksi
Cross-member Drift
AI menganalisis pattern tema dari catatan setiap anggota secara individual, lalu membandingkan. Output: Peta Positionality Kolektif yang memperlihatkan lens dominan per anggota tanpa menghakimi siapa yang 'benar'.

Contoh output Cross-member Drift:

Bayu      → dominan: ekonomi informal, transaksi, kepercayaan
Andi      → dominan: ritual, tata ruang, simbolisme
Citra     → dominan: konflik sosial, hierarki, kekuasaan

Narasi sistem: "Tim ini mendekati situs melalui tiga lensa berbeda.
Ini kekayaan — bukan masalah koordinasi."

Temporal Drift
Deteksi pergeseran lens seorang peneliti dari minggu ke minggu — tanda bahwa proses etnografis sedang berjalan dan pemahaman berkembang.

Contoh output Temporal Drift:

Bayu — Minggu 1: dominan ekonomi informal (78% catatan)
Bayu — Minggu 2: tema ritual mulai signifikan (41% catatan)

Prompt reflektif: "Lens kamu bergeser minggu ini.
Ada yang mengubah cara pandangmu di lapangan?"

8.2 Prinsip Desain Kritis
	•	Sistem tidak pernah menyarankan lens mana yang 'lebih baik' atau 'lebih benar'
	•	Perbedaan perspektif ditampilkan sebagai kekayaan data, bukan problem koordinasi
	•	Peneliti bisa menolak label lens yang diberikan AI dan mendeskripsikan ulang sendiri
	•	Output selalu diframing sebagai pertanyaan terbuka, bukan pernyataan
	•	Label AI selalu eksplisit: 'Terdeteksi AI — perlu konfirmasi peneliti'

9. Team Digest — Klarifikasi Scope
Team Digest BUKAN AI Summary yang menggantikan interpretasi.
Team Digest adalah operational briefing: siapa sudah catat apa.
Fungsi: mengatasi asimetri informasi antar anggota tim, bukan menggantikan membaca data.

Yang Ada di Team Digest
	•	Per anggota: topik-topik yang sudah dicatat hari ini (label tema, bukan isi)
	•	Per anggota: jumlah note, tipe note (observasi/wawancara/artefak)
	•	Koneksi yang sudah dibuat manual antar notes
	•	Notes yang belum diproses AI (pending sync)

Yang Tidak Ada di Team Digest
	•	Rekomendasi 'area yang belum dicatat' — ini intervensi terhadap proses riset yang organik
	•	Ringkasan isi note — peneliti harus buka note individual untuk membaca isi
	•	Interpretasi atau analisis apapun
	•	Perbandingan kuantitas catatan antar anggota — menghindari kompetisi yang tidak sehat

10. Technical Requirements
Tech Stack
Layer
Teknologi
Fungsi
Frontend
React + Vite (PWA)
Mobile-first, installable, offline-capable
Offline Storage
Dexie.js (IndexedDB)
Simpan notes, audio blob, dan draft AI lokal
Graph
react-force-graph
Graph View — minimal implementation untuk demo
Audio
MediaRecorder API
Rekam audio native di browser
Backend
Supabase (PostgreSQL)
Database, Auth, Storage, Realtime
Security
Row Level Security (RLS)
Isolasi data per user di level database
Serverless
Supabase Edge Functions
Proxy Gemini & OpenAlex — API key tidak di frontend
Sync
Background Sync API
Sync otomatis saat koneksi pulih tanpa buka app
AI Engine
Google Gemini API
Transkripsi audio, Theme Detector, Perspective Drift
Literature
OpenAlex API
Basis data literatur akademik gratis untuk Concept Finder

Arsitektur Offline-First
// Di Lapangan — Offline
Ketik / Rekam → IndexedDB (Dexie) → sync_status: local_only

// Kembali — Ada Koneksi
Background Sync → Upload ke Supabase
→ Edge Function → Gemini API
   (transkripsi + Theme Detector + Perspective Drift analysis)
→ Edge Function → OpenAlex API (Concept Finder)
→ Hasil disimpan ke PostgreSQL
→ Sync balik ke device → sync_status: synced

// Critical Security Constraint
API key Gemini & OpenAlex HANYA di Edge Functions
Tidak pernah ada di kode React frontend

11. Database Schema
Tabel
Field Kunci
Catatan
profiles
id, display_name, institution
Extend Supabase Auth
projects
id, user_id, title, location, fieldwork_start, fieldwork_end, is_archived
1 project = 1 situs turlap
project_members
id, project_id, user_id, role (owner|collaborator|viewer)
Role-based access
notes
id, project_id, note_type, title, content, observed_at, location_name, location_lat, location_lng, sync_status, local_id
observed_at ≠ created_at; sync_status: local_only|pending_sync|synced
themes
id, project_id, name, color_hex, is_ai_suggested, confirmed_at
confirmed_at null = masih saran AI
note_tags
id, note_id, theme_id, tagged_by (manual|ai), confidence_score
confidence_score: 0.000–1.000
ai_codings
id, note_id, theme_id, quote_text, char_start, char_end, ai_model, confidence_score, is_confirmed
char_start/end untuk posisi highlight di teks
note_links
id, source_note_id, target_note_id, link_type (manual|ai_suggested|shared_theme), link_label, strength
link_label: menjelaskan|berkontradiksi|memperkuat|perlu_diklarifikasi|custom
audio_attachments
id, note_id, storage_path, duration_seconds, transcription, transcription_status, verification_status
verification_status: unverified|in_review|verified
field_insights
id, note_id, user_id, prompt_question, researcher_response, created_at
Field Insight — tidak dianalisis AI
field_mirrors
id, project_id, user_id, prompt_question, researcher_response, created_at
Field Mirror — ruang privat, tidak ada share/export
fault_lines
id, project_id, note_ids[], description, status (ongoing|resolved|intentionally_unresolved)
Status intentionally_unresolved adalah valid
tension_logs
id, project_id, member_a_id, member_b_id, topic, member_a_position, member_b_position, status, discussion_thread (jsonb)
Tension Log — Collaborative Disagreement Space
perspective_snapshots
id, project_id, user_id, week_number, dominant_themes (jsonb), lens_description, ai_detected, researcher_confirmed
Data mingguan untuk Perspective Drift
my_lens
id, project_id, user_id, theoretical_lens, assumptions, updated_at
Dibuat manual di awal fieldwork
team_digests
id, project_id, generated_at, member_summaries (jsonb), triggered_by
Topik per anggota — bukan isi note
data_integrity_logs
id, note_id, user_id, action, previous_value, new_value, timestamp
Jejak epistemologis setiap perubahan data

12. User Flows Utama
Flow 1 — Pencatatan Individual (Offline)
	•	Buka project → tap '+ Note baru' → pilih tipe
	•	Isi observed_at (waktu observasi) dan lokasi
	•	Ketik catatan ATAU rekam audio → simpan ke IndexedDB
	•	Setelah simpan: Field Insight muncul — 3 pertanyaan reflektif (opsional tapi dianjurkan)
	•	Tag tema manual jika ada — atau biarkan untuk Theme Detector saat online

Flow 2 — Pulang Lapangan (Transition Online)
	•	Koneksi WiFi tersedia → Background Sync terpicu otomatis
	•	Buka Team Digest: lihat topik yang sudah dicatat masing-masing anggota hari ini
	•	Buka notes anggota lain yang relevan langsung dari Team Digest → baca isi lengkapnya
	•	Transkripsi audio masuk dengan confidence score → verifikasi segmen per segmen
	•	Theme Detector muncul: saran tema + alasan → Terima/Tolak/Ambigu
	•	Buka Personal Graph → lihat apakah ada notes lama yang nyambung dengan temuan baru

Flow 3 — Analisis Graph View
	•	Toggle ke Personal Graph → lihat semua notes pribadi sebagai node
	•	Buat manual link antar notes: pilih tipe link + tulis label
	•	Review AI suggested links (dashed) → Terima atau Tolak
	•	Toggle ke Workspace Graph → lihat notes seluruh tim
	•	Klik node milik anggota lain → baca note lengkapnya
	•	Identifikasi cluster dan benang merah yang tidak kelihatan dari list view

Flow 4 — Perspective Drift (Tim)
	•	Setelah semua anggota punya minimal 5 note → AI analisis pattern
	•	Peta Positionality Kolektif muncul di dashboard tim
	•	Sistem tampilkan narasi: 'Tim ini mendekati situs melalui lensa berbeda'
	•	Anggota bisa tolak label AI dan deskripsikan lens sendiri
	•	Tim diskusi: apakah perbedaan disengaja atau tidak disadari?
	•	Hasil dicatat di Tension Log → status: Ongoing / Resolved / Intentionally Unresolved

13. UX Principles
Prinsip
Implementasi
Friction by design
Aksi interpretasi kritis butuh satu langkah ekstra — jeda sebelum keputusan penting
AI speaks last
Saran AI muncul setelah peneliti berinteraksi dengan data mentah terlebih dahulu
Human writes first
Kolom input peneliti harus diisi sebelum AI bisa memberikan saran di fitur kritis
Uncertainty visible
Confidence score selalu ditampilkan — AI tidak pernah menyembunyikan ketidakpastian
Reject is easy
Menolak saran AI semudah menerimanya — tidak ada friction asimetris
Ambiguity is valid
'Tandai Ambigu' dan 'Intentionally Unresolved' tersedia setara dengan kategorisasi
Slow mode
Toggle 'Mode Fokus' menonaktifkan semua AI assist — untuk sesi analisis mandiri
No hidden AI
Setiap output AI dilabeli eksplisit: model, waktu, confidence score
Graph as memory
Graph View dirancang untuk stimulasi membuka notes lama — bukan sekadar visualisasi

14. Security & Privacy
	•	Row Level Security (RLS) aktif di semua tabel — user hanya akses data miliknya
	•	API key Gemini & OpenAlex hanya di Supabase Edge Functions — tidak pernah di React frontend
	•	Audio informan diproses transient — tidak tersimpan permanen di server Google
	•	Anonymize feature: satu klik ganti nama informan dengan kode (Informan A, B, dst)
	•	Data Integrity Log: jejak audit setiap perubahan data — penting untuk validitas riset
	•	Field Mirror tidak dianalisis AI — ruang privat peneliti yang dijaga sistem

15. Release Plan
Fase
Nama
Deliverable
Fase 1
Core Loop
Note editor offline + Dexie + project management + Field Insight
Fase 2
Cloud
Supabase auth + RLS + sync + Data Integrity Log + Team Digest
Fase 3
AI Individual
Verified transcription + Theme Detector + Field Mirror + Fault Lines
Fase 4
Graph
Personal Graph + Workspace Graph via react-force-graph (demo scope)
Fase 5
Collective
Perspective Drift + Tension Log + My Lens
Post-Demo
Produksi
Monetisasi, export, consent features, extended graph, PWA publish

16. Open Questions & Assumptions
Asumsi
	•	Target demo: dosen pembimbing dan sesama peneliti — bukan publik umum
	•	Audio dominan: campuran Bahasa Indonesia + Jawa ngoko/krama
	•	Tim fieldwork: 3–5 orang, mahasiswa S1/S2
	•	Koneksi internet: tersedia minimal saat kembali ke kos/kampus
	•	Demo akan menggunakan dummy data untuk fitur yang butuh volume data (Perspective Drift)

Open Questions
	•	Berapa minimal note per anggota agar Perspective Drift akurat mendeteksi pattern?
	•	Bagaimana UI Perspective Drift yang tidak terasa menghakimi anggota tertentu?
	•	Apakah Gemini API bisa dilatih memahami kosakata etnografi spesifik Indonesia?
	•	Bagaimana conflict resolution jika dua anggota edit note yang sama secara bersamaan?

17. Glossary
Istilah
Definisi
Emik
Sudut pandang dari dalam — perspektif subjek/informan yang diteliti
Etik
Sudut pandang dari luar — perspektif analitis peneliti
Positionality
Kesadaran peneliti tentang posisi sosial, teoritis, dan personalnya dalam relasi dengan objek riset
Thick description
Narasi etnografis yang kaya konteks dan makna — konsep Clifford Geertz (1973)
Reflexivity
Kemampuan peneliti untuk merefleksikan pengaruh posisinya terhadap proses riset secara kritis
Perspective Drift
Pergeseran lens teoritis peneliti dari waktu ke waktu — detectable via pattern analysis
Collective positionality
Kesadaran bersama tentang bagaimana tim memposisikan diri terhadap situs riset
Fault Lines
Kontradiksi bermakna dalam data yang tidak harus diselesaikan — sumber wawasan analitis
Tension Log
Ruang dokumentasi perbedaan interpretasi antar anggota — bukan untuk diseragamkan
Team Digest
Briefing faktual catatan tim: siapa catat apa — bukan ringkasan interpretasi
Field Mirror
Jurnal refleksivitas pribadi peneliti — tidak dianalisis AI
Field Insight
Refleksi singkat peneliti dipandu pertanyaan terbuka setelah sesi fieldwork
Intentionally Unresolved
Status valid untuk disagreement yang sengaja tidak diselesaikan
Turlap
Turun lapangan — proses pengumpulan data di lokasi riset
PWA
Progressive Web App — aplikasi web yang bisa diinstall dan berjalan offline
RLS
Row Level Security — fitur PostgreSQL untuk membatasi akses data per user
observed_at
Timestamp waktu observasi — berbeda dari created_at (kapan note dibuat di app)
local_id
UUID sementara di device saat offline sebelum mendapat ID dari Supabase
Confidence score
Tingkat keyakinan AI terhadap outputnya — selalu ditampilkan, tidak pernah disembunyikan
Background Sync
Sinkronisasi data otomatis di background saat koneksi internet tersedia


Fieldnotes PRD v2.1 — Final · Live Demo Phase · Grounded in Anthropological Epistemology
