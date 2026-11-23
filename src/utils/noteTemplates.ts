import type { EditorLayoutMode, NoteType } from '../types/fieldnotes';

export interface EthnographicTemplate {
  id: string;
  name: string;
  shortLabel: string;
  badge: string;
  scholarSource: string;
  description: string;
  noteType: NoteType;
  editorMode: EditorLayoutMode;
  defaultTags: string[];
  titlePrefix: string;
  placeholder: string;
  observationScaffold: string;
  interpretationScaffold: string;
  followupScaffold: string;
}

export const ETHNOGRAPHIC_TEMPLATES: EthnographicTemplate[] = [
  {
    id: 'blank',
    name: 'Kanvas Kosong',
    shortLabel: 'Kosong',
    badge: 'Bebas',
    scholarSource: 'Freeform',
    description: 'Halaman bersih tanpa sekat',
    noteType: 'observasi',
    editorMode: 'single_canvas',
    defaultTags: [],
    titlePrefix: 'Catatan',
    placeholder: 'Tulis catatan...',
    observationScaffold: '',
    interpretationScaffold: '',
    followupScaffold: '',
  },
  {
    id: 'buku_monyet',
    name: 'Buku Monyet (Jottings)',
    shortLabel: 'Buku Monyet',
    badge: 'Jottings',
    scholarSource: 'Emerson et al.',
    description: 'Poin cepat & kutipan singkat di lokasi',
    noteType: 'observasi',
    editorMode: 'single_canvas',
    defaultTags: ['jottings'],
    titlePrefix: 'Jottings',
    placeholder: 'Tulis catatan...',
    observationScaffold: `• Suasana & Pengamatan:
- 

• Kronologi Singkat:
- 

• Kutipan / Istilah Lokal ("..."):
- 

• Pertanyaan Lanjutan:
- `,
    interpretationScaffold: '',
    followupScaffold: '',
  },
  {
    id: 'emik_etik',
    name: 'Emik & Etik Terpisah',
    shortLabel: 'Emik & Etik',
    badge: 'Dual-Entry',
    scholarSource: 'Dual-Entry',
    description: 'Kolom observasi & interpretasi terpisah',
    noteType: 'observasi',
    editorMode: 'structured_split',
    defaultTags: [],
    titlePrefix: 'Catatan',
    placeholder: 'Catatan pengamatan & kutipan...',
    observationScaffold: '',
    interpretationScaffold: '',
    followupScaffold: '',
  },
  {
    id: 'spradley_9',
    name: 'Matriks 9 Dimensi Spradley',
    shortLabel: '9 Dimensi Spradley',
    badge: 'Spradley',
    scholarSource: 'Spradley',
    description: 'Ruang, pelaku, aktivitas, objek, waktu, emosi',
    noteType: 'observasi',
    editorMode: 'single_canvas',
    defaultTags: ['spradley'],
    titlePrefix: 'Observasi',
    placeholder: 'Tulis catatan...',
    observationScaffold: `1. Ruang (Space):
- 

2. Pelaku (Actor):
- 

3. Aktivitas (Activity):
- 

4. Objek / Artefak (Object):
- 

5. Tindakan (Act):
- 

6. Peristiwa (Event):
- 

7. Waktu (Time):
- 

8. Tujuan (Goal):
- 

9. Perasaan / Emosi (Feeling):
- `,
    interpretationScaffold: '',
    followupScaffold: '',
  },
  {
    id: 'wawancara_verbatim',
    name: 'Log Wawancara',
    shortLabel: 'Wawancara',
    badge: 'Wawancara',
    scholarSource: 'Interview Log',
    description: 'Konteks, kutipan verbatim, & indeks waktu',
    noteType: 'wawancara',
    editorMode: 'single_canvas',
    defaultTags: ['wawancara'],
    titlePrefix: 'Wawancara',
    placeholder: 'Tulis catatan...',
    observationScaffold: `• Konteks & Gestur Informan:
- 

• Kutipan Verbatim:
- [00:00] ""

• Poin Kunci:
- 

• Tindak Lanjut:
- `,
    interpretationScaffold: '',
    followupScaffold: '',
  },
  {
    id: 'memo_posko',
    name: 'Memo Harian Posko',
    shortLabel: 'Memo Posko',
    badge: 'Memo',
    scholarSource: 'Field Journal',
    description: 'Ringkasan harian, refleksi, & rencana esok',
    noteType: 'field_insight',
    editorMode: 'single_canvas',
    defaultTags: ['memo'],
    titlePrefix: 'Memo',
    placeholder: 'Tulis catatan...',
    observationScaffold: `• Ringkasan Hari Ini:
- 

• Refleksi Posisionalitas:
- 

• Pola / Temuan Kunci:
- 

• Rencana Besok:
- `,
    interpretationScaffold: '',
    followupScaffold: '',
  },
];

export function getTemplateById(id?: string): EthnographicTemplate {
  return (
    ETHNOGRAPHIC_TEMPLATES.find((t) => t.id === id) || ETHNOGRAPHIC_TEMPLATES[0]
  );
}
