import type {
  BibliographyEntry,
  FieldNote,
  FolderSummaryResult,
  NoteLink,
  ProjectFolder,
  RelationLabel,
} from '../types/fieldnotes';

const GEMINI_KEY_STORAGE = 'fieldnotes_gemini_api_key';
const EXTERNAL_AI_CONSENT_STORAGE = 'fieldnotes_external_ai_consent';
const DEFAULT_FETCH_TIMEOUT_MS = 15000;

// ============================================================================
// BYOK Gemini Key Management (sessionStorage by default; legacy localStorage purged)
// ============================================================================
export function getSavedGeminiKey(): string {
  try {
    // Purge any legacy key previously stored in localStorage
    if (localStorage.getItem(GEMINI_KEY_STORAGE)) {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
    }
    return sessionStorage.getItem(GEMINI_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function saveGeminiKey(key: string): void {
  const trimmed = key.trim();
  try {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
    if (!trimmed) {
      sessionStorage.removeItem(GEMINI_KEY_STORAGE);
    } else {
      sessionStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function clearGeminiKey(): void {
  try {
    sessionStorage.removeItem(GEMINI_KEY_STORAGE);
    localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    // Ignore
  }
}

// ============================================================================
// Explicit Opt-In Consent for External AI (Gemini) & OpenAlex Requests (FN-02)
// ============================================================================
export function hasExternalAiConsent(): boolean {
  try {
    return sessionStorage.getItem(EXTERNAL_AI_CONSENT_STORAGE) === 'granted';
  } catch {
    return false;
  }
}

export function setExternalAiConsent(granted: boolean): void {
  try {
    if (granted) {
      sessionStorage.setItem(EXTERNAL_AI_CONSENT_STORAGE, 'granted');
    } else {
      sessionStorage.removeItem(EXTERNAL_AI_CONSENT_STORAGE);
    }
  } catch {
    // Ignore
  }
}

export function clearExternalAiConsent(): void {
  setExternalAiConsent(false);
}

// ============================================================================
// Safe Fetch with AbortController Timeout & Sanitized Error Messages (FN-13)
// ============================================================================
async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

function formatSafeApiError(serviceName: string, err: unknown, status?: number): string {
  if (status === 401 || status === 403) {
    return `${serviceName}: Autentikasi ditolak (HTTP ${status}). Periksa kembali API Key Anda di Pengaturan → AI.`;
  }
  if (status === 429) {
    return `${serviceName}: Batas permintaan (rate limit HTTP 429) tercapai. Coba lagi beberapa saat.`;
  }
  if (status && status >= 400) {
    return `${serviceName}: Permintaan gagal (HTTP ${status}).`;
  }
  if (err instanceof DOMException && err.name === 'AbortError') {
    return `${serviceName}: Waktu tunggu koneksi habis (${Math.round(DEFAULT_FETCH_TIMEOUT_MS / 1000)} detik).`;
  }
  return `${serviceName}: Gagal terhubung ke layanan eksternal. Periksa koneksi internet Anda.`;
}

function sanitizeHttpsUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

// ============================================================================
// Strict Anonymization Helpers Before ANY External Transmission (FN-02)
// ============================================================================
function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function redactIdentifierInText(
  text: string,
  realName: string | undefined,
  placeholder: string
): string {
  if (!text || !realName || !realName.trim()) return text;
  const trimmed = realName.trim();
  if (trimmed.length < 2) return text;
  try {
    const regex = new RegExp(escapeRegExp(trimmed), 'gi');
    return text.replace(regex, placeholder);
  } catch {
    return text;
  }
}

export function getSafeInformantLabel(note: FieldNote): string {
  if (note.is_anonymized) {
    return note.informant_code?.trim() || 'Informan Anonim';
  }
  return note.informant_name || '';
}

function sanitizeTextForNote(note: FieldNote, text: string): string {
  let result = text || '';
  if (note.is_anonymized) {
    const placeholder = note.informant_code?.trim() || '[Informan Anonim]';
    result = redactIdentifierInText(result, note.informant_name, placeholder);
  }
  if (note.cells && note.cells.length > 0) {
    for (const c of note.cells) {
      if (c.is_anonymized && c.informant_name) {
        result = redactIdentifierInText(result, c.informant_name, '[Informan Anonim]');
      }
    }
  }
  return result;
}

// Helper to flatten all modular cells (Teks, Wwc, Ruang) + Etik + Follow-up + footnotes safely
function extractNoteFullText(note: FieldNote): string {
  const parts: string[] = [sanitizeTextForNote(note, note.title)];
  if (note.cells && note.cells.length > 0) {
    for (const c of note.cells) {
      if (c.type === 'wawancara') {
        const isAnon = Boolean(note.is_anonymized || c.is_anonymized);
        const inf = isAnon
          ? note.informant_code?.trim() || 'Informan Anonim'
          : c.informant_name || '';
        const body = sanitizeTextForNote(note, c.content);
        parts.push(`[Wawancara ${inf} ${c.informant_role || ''}]: ${body}`);
      } else if (c.type === 'ruang') {
        parts.push(
          `[Ruang ${c.space_label || ''}]: ${sanitizeTextForNote(note, c.content)}`
        );
      } else {
        parts.push(sanitizeTextForNote(note, c.content));
      }
    }
  } else if (note.observation_text) {
    parts.push(sanitizeTextForNote(note, note.observation_text));
  }

  if (note.interpretation_text?.trim()) {
    parts.push(
      `[Interpretasi Etik]: ${sanitizeTextForNote(note, note.interpretation_text)}`
    );
  }
  if (note.followup_text?.trim()) {
    parts.push(`[Tindak Lanjut]: ${sanitizeTextForNote(note, note.followup_text)}`);
  }
  if (note.footnotes_theory?.trim()) {
    parts.push(
      `[Catatan Kaki/Teori]: ${sanitizeTextForNote(note, note.footnotes_theory)}`
    );
  }
  return parts.filter(Boolean).join('\n');
}

const VALID_RELATIONS = new Set<RelationLabel>([
  'memperkuat',
  'berkontradiksi',
  'menjelaskan',
  'perlu_diklarifikasi',
  'ambigu',
]);

// ============================================================================
// 1. On-Demand AI Workspace Link Matchmaker
// ============================================================================
export async function discoverTeamNoteLinks(
  projectId: string,
  notes: FieldNote[],
  existingLinks: NoteLink[]
): Promise<{
  links: NoteLink[];
  usedLiveApi: boolean;
  errorMessage?: string;
}> {
  if (notes.length < 2) {
    return { links: [], usedLiveApi: false };
  }

  const existingPairs = new Set<string>();
  existingLinks.forEach((l) => {
    existingPairs.add(`${l.source_note_id}__${l.target_note_id}`);
    existingPairs.add(`${l.target_note_id}__${l.source_note_id}`);
  });

  const apiKey = getSavedGeminiKey();
  const consentGranted = hasExternalAiConsent();
  let apiErrorMessage: string | undefined;

  // Attempt Live Gemini API Call ONLY if BYOK key is set, user gave explicit consent, and online
  if (apiKey && consentGranted && navigator.onLine) {
    try {
      const notesPayload = notes.map((n) => ({
        id: n.id,
        author: n.author_name,
        type: n.note_type,
        title: sanitizeTextForNote(n, n.title),
        informant: getSafeInformantLabel(n),
        observation: sanitizeTextForNote(n, n.observation_text).slice(0, 600),
        interpretation: sanitizeTextForNote(n, n.interpretation_text).slice(0, 450),
        tags: n.tags,
      }));

      const prompt = `Anda adalah asisten metodologis etnografi kolaboratif.
Tugas Anda adalah menghubungkan catatan lapangan dari anggota tim yang BERBEDA agar tidak ada perspektif peneliti yang tenggelam.
Jangan pernah menghakimi siapa yang benar; kontradiksi adalah data berharga (Fault Lines).

Daftar Catatan Lapangan Tim (identitas informan sensitif telah disamarkan bila ditandai anonim):
${JSON.stringify(notesPayload, null, 2)}

Temukan 2 hingga 4 pasangan catatan (utamakan antar penulis yang berbeda) yang memiliki keterkaitan semantik atau ketegangan data.
Kembalikan HANYA JSON array murni tanpa markdown block dengan skema:
[
  {
    "source_note_id": "id_catatan_1",
    "target_note_id": "id_catatan_2",
    "relation_label": "memperkuat" | "berkontradiksi" | "menjelaskan" | "perlu_diklarifikasi" | "ambigu",
    "rationale": "Penjelasan 1-2 kalimat mengapa kedua catatan ini berhubungan secara etnografis"
  }
]`;

      const response = await fetchWithTimeout(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.3,
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      if (!response.ok) {
        apiErrorMessage = formatSafeApiError('Gemini API', null, response.status);
      } else {
        const data = await response.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
        const parsed = JSON.parse(rawText);
        if (Array.isArray(parsed)) {
          const validIds = new Set(notes.map((n) => n.id));
          const createdLinks: NoteLink[] = [];
          for (const item of parsed) {
            if (
              validIds.has(item.source_note_id) &&
              validIds.has(item.target_note_id) &&
              item.source_note_id !== item.target_note_id
            ) {
              const pairKey = `${item.source_note_id}__${item.target_note_id}`;
              if (!existingPairs.has(pairKey)) {
                existingPairs.add(pairKey);
                const rel: RelationLabel = VALID_RELATIONS.has(item.relation_label)
                  ? item.relation_label
                  : 'perlu_diklarifikasi';
                createdLinks.push({
                  id: `lnk_ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                  project_id: projectId,
                  source_note_id: item.source_note_id,
                  target_note_id: item.target_note_id,
                  link_type: 'ai_suggested',
                  relation_label: rel,
                  rationale:
                    item.rationale ||
                    'Saran keterkaitan oleh Gemini API (perlu verifikasi peneliti).',
                  status: 'pending',
                  created_by_id: 'ai_gemini',
                  created_by_name: 'Gemini API (Draf AI)',
                  created_at: new Date().toISOString(),
                });
              }
            }
          }
          return { links: createdLinks, usedLiveApi: true };
        }
      }
    } catch (err) {
      apiErrorMessage = formatSafeApiError('Gemini API', err);
    }
  } else if (apiKey && !consentGranted) {
    apiErrorMessage =
      'Persetujuan privasi AI eksternal belum diaktifkan. Menggunakan pencocokan tag lokal tanpa mengirim data keluar browser.';
  } else if (apiKey && !navigator.onLine) {
    apiErrorMessage =
      'Perangkat sedang offline. Menggunakan pencocokan tag lokal tanpa menghubungi Gemini API.';
  }

  // Deterministic Local Fallback (NO fabricated anthropological conclusions, NO fake confidence scores)
  const candidates: { overlapScore: number; link: NoteLink }[] = [];

  for (let i = 0; i < notes.length; i++) {
    for (let j = i + 1; j < notes.length; j++) {
      const a = notes[i];
      const b = notes[j];
      const pairKey = `${a.id}__${b.id}`;
      if (existingPairs.has(pairKey)) continue;

      const tagsA = new Set(a.tags.map((t) => t.toLowerCase()));
      const sharedTags = b.tags.filter((t) => tagsA.has(t.toLowerCase()));
      const differentAuthors = a.author_id !== b.author_id;

      // Only propose a deterministic link when there is genuine shared tag overlap or cross-author review prompt
      if (sharedTags.length === 0 && !differentAuthors) continue;

      const relation: RelationLabel = 'perlu_diklarifikasi';
      const rationale =
        sharedTags.length > 0
          ? `[Heuristik Lokal — Bukan AI] Catatan "${a.title.slice(0, 42)}" dan "${b.title.slice(0, 42)}" berbagi tag: ${sharedTags.map((t) => `#${t}`).join(', ')}. Tinjau secara manual apakah keduanya saling memperkuat, berkontradiksi, atau ambigu.`
          : `[Heuristik Lokal — Bukan AI] Catatan dari peneliti berbeda (${a.author_name} & ${b.author_name}) dalam folder yang sama. Periksa secara manual apakah terdapat keterkaitan atau ketegangan temuan.`;

      candidates.push({
        overlapScore: sharedTags.length * 2 + (differentAuthors ? 1 : 0),
        link: {
          id: `lnk_loc_${Date.now()}_${i}_${j}`,
          project_id: projectId,
          source_note_id: a.id,
          target_note_id: b.id,
          link_type: 'shared_theme',
          relation_label: relation,
          rationale,
          status: 'pending',
          created_by_id: 'local_heuristic',
          created_by_name: 'Heuristik Lokal (Tag/Penulis)',
          created_at: new Date().toISOString(),
        },
      });
    }
  }

  candidates.sort((x, y) => y.overlapScore - x.overlapScore);
  return {
    links: candidates.slice(0, 3).map((c) => c.link),
    usedLiveApi: false,
    errorMessage: apiErrorMessage,
  };
}

// ============================================================================
// 2. Folder-Level AI Summary (Strict Anonymization + Consent + Honest Extractive Fallback)
// ============================================================================
export async function generateFolderSummary(
  project: ProjectFolder,
  notes: FieldNote[]
): Promise<FolderSummaryResult> {
  const now = new Date().toISOString();
  if (notes.length === 0) {
    return {
      folder_title: project.title,
      generated_at: now,
      used_live_api: false,
      is_extractive_fallback: true,
      executive_synthesis:
        'Belum ada catatan lapangan di dalam folder ini untuk dirangkum.',
      dominant_themes: [],
      key_informants: [],
      tensions_or_gaps: [],
      researcher_perspectives: [],
    };
  }

  const apiKey = getSavedGeminiKey();
  const consentGranted = hasExternalAiConsent();
  let apiErrorMessage: string | undefined;

  const payload = notes.map((n) => ({
    title: sanitizeTextForNote(n, n.title),
    author: n.author_name,
    location: n.location_detail,
    informant: getSafeInformantLabel(n),
    tags: n.tags,
    text: extractNoteFullText(n).slice(0, 1200),
  }));

  if (apiKey && consentGranted && navigator.onLine) {
    try {
      const prompt = `Anda adalah asisten penyuntingan draf etnografi.
Susun sebuah DRAF ABSTRAK AWAL dalam bahasa Indonesia baku berdasarkan catatan lapangan di folder "${project.title}" (${project.location}).

Aturan ketat:
- Tulis 1 hingga 2 paragraf ringkas (150–250 kata) yang strictly berpijak pada data catatan yang diberikan — DILARANG mengarang temuan atau klaim di luar data.
- Sebutkan secara implisit atau eksplisit judul catatan rujukan bila relevan, dan tandai bila terdapat ketegangan/perbedaan sudut pandang antar catatan.
- Jangan menyebutkan identitas asli informan yang sudah disamarkan.

Data Catatan Folder:
${JSON.stringify(payload, null, 2)}

Kembalikan HANYA JSON objek murni tanpa markdown dengan skema:
{
  "abstract_text": "Teks draf abstrak awal...",
  "keywords": ["kata kunci 1", "kata kunci 2", "kata kunci 3", "kata kunci 4"]
}`;

      const response = await fetchWithTimeout(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.3,
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      if (!response.ok) {
        apiErrorMessage = formatSafeApiError('Gemini API', null, response.status);
      } else {
        const data = await response.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const parsed = JSON.parse(rawText);
        if (parsed.abstract_text || parsed.executive_synthesis) {
          const keywords = Array.isArray(parsed.keywords)
            ? parsed.keywords.map((k: string) => String(k).trim()).filter(Boolean)
            : [];
          return {
            folder_title: project.title,
            generated_at: now,
            used_live_api: true,
            is_extractive_fallback: false,
            executive_synthesis: parsed.abstract_text || parsed.executive_synthesis,
            keywords,
            dominant_themes: keywords,
            key_informants: [],
            tensions_or_gaps: [],
            researcher_perspectives: [],
          };
        }
        apiErrorMessage = 'Gemini API mengembalikan respons kosong atau tidak valid.';
      }
    } catch (err) {
      apiErrorMessage = formatSafeApiError('Gemini API', err);
    }
  } else if (apiKey && !consentGranted) {
    apiErrorMessage =
      'Persetujuan privasi AI eksternal belum diaktifkan. Menampilkan ringkasan ekstraktif lokal (tanpa mengirim data keluar browser).';
  } else if (apiKey && !navigator.onLine) {
    apiErrorMessage =
      'Perangkat sedang offline. Menampilkan ringkasan ekstraktif lokal.';
  }

  // Honest Deterministic Extractive Fallback (NO fabricated anthropological conclusions)
  const excerpts: string[] = [];
  const footnoteConcepts: string[] = [];
  const cleanKeywordsSet = new Set<string>();

  for (const n of notes) {
    n.tags.forEach((t) => {
      const readable = t.replace(/[-_]+/g, ' ').trim();
      if (readable.length > 2) cleanKeywordsSet.add(readable);
    });
    if (n.footnotes_theory?.trim()) {
      footnoteConcepts.push(n.footnotes_theory.trim());
    }

    const rawBody = sanitizeTextForNote(n, n.observation_text || extractNoteFullText(n))
      .replace(/\[[^\]]+\]:?\s*/g, '')
      .replace(/^[-•]\s*/gm, '');
    const firstSentence = rawBody
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .find((s) => s.length >= 30 && s.length <= 240 && !s.includes('http'));

    if (firstSentence) {
      excerpts.push(`• "${n.title}": ${firstSentence}`);
    } else {
      excerpts.push(`• "${n.title}" (${n.note_type}, ${n.observed_at.slice(0, 10)})`);
    }
  }

  const contextLead = project.description?.trim()
    ? `Ringkasan ekstraktif lokal untuk folder "${project.title}" (${project.location}): ${project.description.trim()}`
    : `Ringkasan ekstraktif lokal untuk folder "${project.title}" (${project.location}).`;

  const empiricalBody =
    excerpts.length > 0
      ? `Cuplikan langsung dari catatan di folder ini:\n${excerpts.slice(0, 5).join('\n')}`
      : '';

  const theoryClause =
    footnoteConcepts.length > 0
      ? `Rujukan/catatan kaki yang tercatat peneliti: ${footnoteConcepts.slice(0, 3).join('; ')}.`
      : '';

  const disclaimer =
    'Catatan: Ringkasan ini disusun secara ekstraktif di browser lokal tanpa pemrosesan AI generatif. Untuk sintesis analitis penuh, peneliti tetap memegang kendali interpretasi.';

  const abstractProse = [contextLead, empiricalBody, theoryClause, disclaimer]
    .filter(Boolean)
    .join('\n\n');

  const keywords = Array.from(cleanKeywordsSet).slice(0, 6);

  return {
    folder_title: project.title,
    generated_at: now,
    used_live_api: false,
    is_extractive_fallback: true,
    error_message: apiErrorMessage,
    executive_synthesis: abstractProse,
    keywords,
    dominant_themes: keywords,
    key_informants: [],
    tensions_or_gaps: [],
    researcher_perspectives: [],
  };
}

// Curated scholarly Anthropology & Sociology Bibliography Catalog (Zotero CSL-ready)
interface LocalBibSeed {
  keywords: string[];
  entry: Omit<BibliographyEntry, 'id' | 'matched_notes'>;
}

const ETHNOGRAPHIC_BIBLIOGRAPHY_CATALOG: LocalBibSeed[] = [
  {
    keywords: ['wutich', 'air', 'hierarki', 'ember', 'gayung', 'sembako', 'kekeringan', 'sumur'],
    entry: {
      authors: 'Wutich, A., & Ragsdale, K.',
      year: '2008',
      title: 'Water insecurity and emotional distress: Coping with supply, access, and seasonal variability of water in a Bolivian squatter settlement',
      source: 'Social Science & Medicine, 67(12), 2116–2125',
      relevance_note: 'Relevan dengan hierarki air domestik, beban penghematan rumah tangga, dan tekanan emosional akibat kelangkaan air.',
      formatted_apa: 'Wutich, A., & Ragsdale, K. (2008). Water insecurity and emotional distress: Coping with supply, access, and seasonal variability of water in a Bolivian squatter settlement. Social Science & Medicine, 67(12), 2116–2125.',
      formatted_chicago: 'Wutich, Amber, and Kathleen Ragsdale. 2008. "Water Insecurity and Emotional Distress: Coping with Supply, Access, and Seasonal Variability of Water in a Bolivian Squatter Settlement." Social Science & Medicine 67 (12): 2116–25.',
      formatted_asa: 'Wutich, Amber, and Kathleen Ragsdale. 2008. "Water Insecurity and Emotional Distress: Coping with Supply, Access, and Seasonal Variability of Water in a Bolivian Squatter Settlement." Social Science & Medicine 67(12):2116–25.',
      bibtex: `@article{wutich2008water,\n  author = {Wutich, Amber and Ragsdale, Kathleen},\n  title = {Water insecurity and emotional distress: Coping with supply, access, and seasonal variability of water in a Bolivian squatter settlement},\n  journal = {Social Science \\& Medicine},\n  year = {2008},\n  volume = {67},\n  number = {12},\n  pages = {2116--2125}\n}`,
    },
  },
  {
    keywords: ['sultana', 'malu', 'sungkan', 'tandon', 'rebutan', 'keran', 'martabat', 'perempuan'],
    entry: {
      authors: 'Sultana, F.',
      year: '2011',
      title: 'Suffering for water, suffering from water: Emotional geographies of resource access, control and conflict',
      source: 'Geoforum, 42(2), 163–172',
      relevance_note: 'Menjelaskan politik emosional, rasa malu (shame), dan mikropolitik perebutan akses air komunal.',
      formatted_apa: 'Sultana, F. (2011). Suffering for water, suffering from water: Emotional geographies of resource access, control and conflict. Geoforum, 42(2), 163–172.',
      formatted_chicago: 'Sultana, Farhana. 2011. "Suffering for Water, Suffering from Water: Emotional Geographies of Resource Access, Control and Conflict." Geoforum 42 (2): 163–72.',
      formatted_asa: 'Sultana, Farhana. 2011. "Suffering for Water, Suffering from Water: Emotional Geographies of Resource Access, Control and Conflict." Geoforum 42(2):163–72.',
      bibtex: `@article{sultana2011suffering,\n  author = {Sultana, Farhana},\n  title = {Suffering for water, suffering from water: Emotional geographies of resource access, control and conflict},\n  journal = {Geoforum},\n  year = {2011},\n  volume = {42},\n  number = {2},\n  pages = {163--172}\n}`,
    },
  },
  {
    keywords: ['albrecht', 'solastalgia', 'tanaman', 'pekarangan', 'debu', 'lanskap', 'layu'],
    entry: {
      authors: 'Albrecht, G., Sartore, G.-M., Connor, L., Higginbotham, N., Freeman, S., Kelly, B., Stain, H., Tonna, A., & Pollard, G.',
      year: '2007',
      title: 'Solastalgia: The distress caused by environmental change',
      source: 'Australasian Psychiatry, 15(sup1), S95–S98',
      relevance_note: 'Kerangka konsep Solastalgia: rasa kehilangan psikologis ketika lingkungan rumah sendiri berubah gersang/rusak.',
      formatted_apa: 'Albrecht, G., Sartore, G.-M., Connor, L., Higginbotham, N., Freeman, S., Kelly, B., Stain, H., Tonna, A., & Pollard, G. (2007). Solastalgia: The distress caused by environmental change. Australasian Psychiatry, 15(sup1), S95–S98.',
      formatted_chicago: 'Albrecht, Glenn, Gina-Maree Sartore, Linda Connor, Nick Higginbotham, Sonia Freeman, Brian Kelly, Helen Stain, Anne Tonna, and Georgia Pollard. 2007. "Solastalgia: The Distress Caused by Environmental Change." Australasian Psychiatry 15 (sup1): S95–98.',
      formatted_asa: 'Albrecht, Glenn, et al. 2007. "Solastalgia: The Distress Caused by Environmental Change." Australasian Psychiatry 15(sup1):S95–98.',
      bibtex: `@article{albrecht2007solastalgia,\n  author = {Albrecht, Glenn and Sartore, Gina-Maree and Connor, Linda and Higginbotham, Nick and Freeman, Sonia and Kelly, Brian and Stain, Helen and Tonna, Anne and Pollard, Georgia},\n  title = {Solastalgia: The distress caused by environmental change},\n  journal = {Australasian Psychiatry},\n  year = {2007},\n  volume = {15},\n  pages = {S95--S98}\n}`,
    },
  },
  {
    keywords: ['ingold', 'sensorik', 'suara', 'debu', 'lanskap', 'material', 'sketsa', 'ruang'],
    entry: {
      authors: 'Ingold, T.',
      year: '2011',
      title: 'Being Alive: Essays on Movement, Knowledge and Description',
      source: 'Routledge',
      relevance_note: 'Pendekatan antropologi sensorik dan relasi manusia dengan materialitas ruang hidup serta lanskap cuaca.',
      formatted_apa: 'Ingold, T. (2011). Being alive: Essays on movement, knowledge and description. Routledge.',
      formatted_chicago: 'Ingold, Tim. 2011. Being Alive: Essays on Movement, Knowledge and Description. London: Routledge.',
      formatted_asa: 'Ingold, Tim. 2011. Being Alive: Essays on Movement, Knowledge and Description. London: Routledge.',
      bibtex: `@book{ingold2011being,\n  author = {Ingold, Tim},\n  title = {Being Alive: Essays on Movement, Knowledge and Description},\n  publisher = {Routledge},\n  year = {2011}\n}`,
    },
  },
  {
    keywords: ['pasar', 'ekonomi-moral', 'ekonomi moral', 'timbangan', 'nyaur', 'tengkulak', 'utang', 'imbuh', 'beras'],
    entry: {
      authors: 'Scott, J. C.',
      year: '1976',
      title: 'The Moral Economy of the Peasant: Rebellion and Subsistence in Southeast Asia',
      source: 'Yale University Press',
      relevance_note: 'Konsep Ekonomi Moral: etika subsisten, resiprositas, dan kepercayaan transaksional warga di Asia Tenggara.',
      formatted_apa: 'Scott, J. C. (1976). The moral economy of the peasant: Rebellion and subsistence in Southeast Asia. Yale University Press.',
      formatted_chicago: 'Scott, James C. 1976. The Moral Economy of the Peasant: Rebellion and Subsistence in Southeast Asia. New Haven, CT: Yale University Press.',
      formatted_asa: 'Scott, James C. 1976. The Moral Economy of the Peasant: Rebellion and Subsistence in Southeast Asia. New Haven, CT: Yale University Press.',
      bibtex: `@book{scott1976moral,\n  author = {Scott, James C.},\n  title = {The Moral Economy of the Peasant: Rebellion and Subsistence in Southeast Asia},\n  publisher = {Yale University Press},\n  year = {1976}\n}`,
    },
  },
  {
    keywords: ['pasar', 'pedagang', 'kepercayaan', 'tawar', 'kios', 'jawa', 'rukun', 'bersih-desa', 'rewang'],
    entry: {
      authors: 'Geertz, C.',
      year: '1963',
      title: 'Peddlers and Princes: Social Development and Economic Change in Two Indonesian Towns',
      source: 'University of Chicago Press',
      relevance_note: 'Kajian klasik etnografi ekonomi pasar (bazaar economy) dan jaringan sosial masyarakat Jawa.',
      formatted_apa: 'Geertz, C. (1963). Peddlers and princes: Social development and economic change in two Indonesian towns. University of Chicago Press.',
      formatted_chicago: 'Geertz, Clifford. 1963. Peddlers and Princes: Social Development and Economic Change in Two Indonesian Towns. Chicago: University of Chicago Press.',
      formatted_asa: 'Geertz, Clifford. 1963. Peddlers and Princes: Social Development and Economic Change in Two Indonesian Towns. Chicago: University of Chicago Press.',
      bibtex: `@book{geertz1963peddlers,\n  author = {Geertz, Clifford},\n  title = {Peddlers and Princes: Social Development and Economic Change in Two Indonesian Towns},\n  publisher = {University of Chicago Press},\n  year = {1963}\n}`,
    },
  },
  {
    keywords: ['kos', 'pekarangan', 'komodifikasi', 'ruang', 'srawung', 'beton', 'urban', 'desa'],
    entry: {
      authors: 'Lefebvre, H.',
      year: '1991',
      title: 'The Production of Space',
      source: 'Blackwell',
      relevance_note: 'Analisis produksi dan komodifikasi ruang hidup (alih fungsi pekarangan semi-publik menjadi ruang komersial).',
      formatted_apa: 'Lefebvre, H. (1991). The production of space (D. Nicholson-Smith, Trans.). Blackwell.',
      formatted_chicago: 'Lefebvre, Henri. 1991. The Production of Space. Translated by Donald Nicholson-Smith. Oxford: Blackwell.',
      formatted_asa: 'Lefebvre, Henri. 1991. The Production of Space. Translated by D. Nicholson-Smith. Oxford: Blackwell.',
      bibtex: `@book{lefebvre1991production,\n  author = {Lefebvre, Henri},\n  title = {The Production of Space},\n  publisher = {Blackwell},\n  year = {1991}\n}`,
    },
  },
  {
    keywords: ['rewang', 'selamatan', 'bersih-desa', 'ritual', 'iuran', 'gotong', 'hadiah'],
    entry: {
      authors: 'Mauss, M.',
      year: '1990',
      title: 'The Gift: The Form and Reason for Exchange in Archaic Societies',
      source: 'Routledge',
      relevance_note: 'Teori resiprositas dan pertukaran sosial dalam ritual komunal (kerja tubuh rewang vs monetisasi iuran).',
      formatted_apa: 'Mauss, M. (1990). The gift: The form and reason for exchange in archaic societies (W. D. Halls, Trans.). Routledge.',
      formatted_chicago: 'Mauss, Marcel. 1990. The Gift: The Form and Reason for Exchange in Archaic Societies. Translated by W. D. Halls. London: Routledge.',
      formatted_asa: 'Mauss, Marcel. 1990. The Gift: The Form and Reason for Exchange in Archaic Societies. Translated by W. D. Halls. London: Routledge.',
      bibtex: `@book{mauss1990gift,\n  author = {Mauss, Marcel},\n  title = {The Gift: The Form and Reason for Exchange in Archaic Societies},\n  publisher = {Routledge},\n  year = {1990}\n}`,
    },
  },
  {
    keywords: ['etnografi', 'observasi', 'wawancara', 'lapangan', 'emik', 'etik', 'jottings'],
    entry: {
      authors: 'Emerson, R. M., Fretz, R. I., & Shaw, L. L.',
      year: '2011',
      title: 'Writing Ethnographic Fieldnotes (2nd ed.)',
      source: 'University of Chicago Press',
      relevance_note: 'Rujukan metodologis utama penulisan catatan lapangan etnografi, jottings, dan coding kualitatif.',
      formatted_apa: 'Emerson, R. M., Fretz, R. I., & Shaw, L. L. (2011). Writing ethnographic fieldnotes (2nd ed.). University of Chicago Press.',
      formatted_chicago: 'Emerson, Robert M., Rachel I. Fretz, and Linda L. Shaw. 2011. Writing Ethnographic Fieldnotes. 2nd ed. Chicago: University of Chicago Press.',
      formatted_asa: 'Emerson, Robert M., Rachel I. Fretz, and Linda L. Shaw. 2011. Writing Ethnographic Fieldnotes. 2nd ed. Chicago: University of Chicago Press.',
      bibtex: `@book{emerson2011writing,\n  author = {Emerson, Robert M. and Fretz, Rachel I. and Shaw, Linda L.},\n  title = {Writing Ethnographic Fieldnotes},\n  edition = {2nd},\n  publisher = {University of Chicago Press},\n  year = {2011}\n}`,
    },
  },
  {
    keywords: ['spradley', 'wawancara', 'informan', 'ruang', 'partisipatoris', 'budaya'],
    entry: {
      authors: 'Spradley, J. P.',
      year: '1980',
      title: 'Participant Observation',
      source: 'Holt, Rinehart and Winston',
      relevance_note: 'Metodologi observasi partisipan dan analisis domain kultural dalam penelitian etnografi.',
      formatted_apa: 'Spradley, J. P. (1980). Participant observation. Holt, Rinehart and Winston.',
      formatted_chicago: 'Spradley, James P. 1980. Participant Observation. New York: Holt, Rinehart and Winston.',
      formatted_asa: 'Spradley, James P. 1980. Participant Observation. New York: Holt, Rinehart and Winston.',
      bibtex: `@book{spradley1980participant,\n  author = {Spradley, James P.},\n  title = {Participant Observation},\n  publisher = {Holt, Rinehart and Winston},\n  year = {1980}\n}`,
    },
  },
];

/**
 * Extracts a concise bilingual-aware academic search query from the folder's notes (FN-18).
 * Does NOT exclude Indonesian-language ethnographic scholarship.
 */
async function buildScholarlySearchQuery(
  project: ProjectFolder,
  notes: FieldNote[]
): Promise<string> {
  const combined = notes.map(extractNoteFullText).join(' ').toLowerCase();
  const apiKey = getSavedGeminiKey();
  const consentGranted = hasExternalAiConsent();

  if (apiKey && consentGranted && navigator.onLine) {
    try {
      const digest = notes.slice(0, 6).map((n) => ({
        title: sanitizeTextForNote(n, n.title),
        tags: n.tags,
        footnotes: sanitizeTextForNote(n, n.footnotes_theory || ''),
        excerpt: extractNoteFullText(n).slice(0, 350),
      }));
      const resp = await fetchWithTimeout(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `Extract ONE concise academic search query (4 to 7 words) suitable for OpenAlex to find anthropology/sociology literature matching these fieldnotes in "${project.title}". Support both Indonesian-language ethnographic scholarship and international literature (keep key Indonesian/local terms when they represent core concepts, do not force English-only exclusion): ${JSON.stringify(
                      digest
                    )}. Return ONLY the plain query string, no quotes or JSON.`,
                  },
                ],
              },
            ],
            generationConfig: { temperature: 0.1 },
          }),
        }
      );
      if (resp.ok) {
        const d = await resp.json();
        const q = (d?.candidates?.[0]?.content?.parts?.[0]?.text || '')
          .replace(/["`\n]/g, '')
          .trim();
        if (q.length >= 6 && q.length <= 90) return q;
      }
    } catch {
      // Fallback to local concept extraction
    }
  }

  // Local domain concept extraction preserving Indonesian & international ethnographic terms
  const tagWords = notes
    .flatMap((n) => n.tags)
    .map((t) => t.replace(/[-_]+/g, ' ').trim())
    .filter((w) => w.length > 3);

  if (tagWords.length > 0) {
    return `etnografi ${Array.from(new Set(tagWords)).slice(0, 4).join(' ')}`;
  }

  const concepts: string[] = [];
  if (combined.includes('air') || combined.includes('sumur') || combined.includes('tandon')) {
    concepts.push('etnografi air domestik');
  }
  if (combined.includes('pasar') || combined.includes('timbangan') || combined.includes('nyaur')) {
    concepts.push('ekonomi moral pasar tradisional');
  }
  if (combined.includes('pekarangan') || combined.includes('kos') || combined.includes('rewang')) {
    concepts.push('ruang desa pekarangan');
  }
  if (concepts.length > 0) {
    return concepts.slice(0, 2).join(' ');
  }

  return `etnografi ${project.title}`;
}

function formatAuthorShort(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return fullName;
  const last = parts[parts.length - 1];
  const initials = parts
    .slice(0, -1)
    .map((p) => `${p[0].toUpperCase()}.`)
    .join(' ');
  return `${last}, ${initials}`;
}

// ============================================================================
// 4. Folder-Level Academic Bibliography Search (OpenAlex API + Offline Catalog)
// ============================================================================
export async function generateFolderBibliography(
  project: ProjectFolder,
  notes: FieldNote[],
  customQuery?: string
): Promise<{
  entries: BibliographyEntry[];
  usedLiveApi: boolean;
  searchQuery: string;
  errorMessage?: string;
}> {
  if (notes.length === 0) {
    return { entries: [], usedLiveApi: false, searchQuery: '' };
  }

  const searchQuery =
    customQuery?.trim() || (await buildScholarlySearchQuery(project, notes));
  const consentGranted = hasExternalAiConsent();
  let apiErrorMessage: string | undefined;

  // 1. Live Academic Literature Search via OpenAlex API (requires explicit external consent)
  if (consentGranted && navigator.onLine) {
    try {
      const url = `https://api.openalex.org/works?search=${encodeURIComponent(
        searchQuery
      )}&per-page=6&sort=relevance_score:desc&select=id,doi,title,publication_year,authorships,primary_location,cited_by_count`;
      const response = await fetchWithTimeout(url);
      if (!response.ok) {
        apiErrorMessage = formatSafeApiError('OpenAlex API', null, response.status);
      } else {
        const data = await response.json();
        const results = Array.isArray(data?.results) ? data.results : [];
        if (results.length > 0) {
          const entries: BibliographyEntry[] = results
            .filter((w: any) => w.title)
            .map((w: any, idx: number) => {
              const rawAuthors: string[] = (w.authorships || [])
                .slice(0, 4)
                .map((a: any) => a?.author?.display_name)
                .filter(Boolean);
              const firstAuthor = rawAuthors[0] || 'Unknown';
              const apaAuthors =
                rawAuthors.length > 0
                  ? rawAuthors.map(formatAuthorShort).join(', ')
                  : 'Unknown Author';
              const chicagoAuthors =
                rawAuthors.length > 0 ? rawAuthors.join(', ') : 'Unknown Author';
              const year = String(w.publication_year || 'n.d.');
              const title = String(w.title).replace(/\s+/g, ' ').trim();
              const venue =
                w.primary_location?.source?.display_name ||
                'Academic Publication';
              // FN-15: Validate doi_url protocol strictly (https:// only)
              const doiUrl = sanitizeHttpsUrl(w.doi);
              const scholarUrl = `https://scholar.google.com/scholar?q=${encodeURIComponent(
                `${title} ${firstAuthor}`
              )}`;
              const bibKey = `${
                firstAuthor
                  .split(/\s+/)
                  .pop()
                  ?.toLowerCase()
                  .replace(/[^a-z]/g, '') || 'ref'
              }${year}_${idx + 1}`;

              return {
                id: `bib_oa_${idx}_${Date.now()}`,
                authors: apaAuthors,
                year,
                title,
                source: venue,
                relevance_note: `${
                  typeof w.cited_by_count === 'number'
                    ? `Dikutip ${w.cited_by_count} kali · `
                    : ''
                }Topik: ${searchQuery}`,
                matched_notes: [],
                scholar_url: scholarUrl,
                doi_url: doiUrl,
                cited_by_count: w.cited_by_count,
                formatted_apa: `${apaAuthors} (${year}). ${title}. ${venue}.${
                  doiUrl ? ` ${doiUrl}` : ''
                }`,
                formatted_chicago: `${chicagoAuthors}. ${year}. "${title}." ${venue}.${
                  doiUrl ? ` ${doiUrl}.` : ''
                }`,
                formatted_asa: `${chicagoAuthors}. ${year}. "${title}." ${venue}.`,
                bibtex: `@article{${bibKey},\n  author = {${rawAuthors.join(' and ') || 'Unknown'}},\n  title = {${title}},\n  journal = {${venue}},\n  year = {${year}}${doiUrl ? `,\n  doi = {${doiUrl.replace('https://doi.org/', '')}}` : ''}\n}`,
              };
            });

          if (entries.length > 0) {
            return { entries, usedLiveApi: true, searchQuery };
          }
        }
        apiErrorMessage = `OpenAlex API tidak menemukan hasil untuk kueri "${searchQuery}". Menampilkan katalog rujukan offline.`;
      }
    } catch (err) {
      apiErrorMessage = formatSafeApiError('OpenAlex API', err);
    }
  } else if (!consentGranted) {
    apiErrorMessage =
      'Persetujuan layanan eksternal belum diaktifkan. Menampilkan katalog rujukan offline lokal.';
  } else {
    apiErrorMessage =
      'Perangkat sedang offline. Menampilkan katalog rujukan offline lokal.';
  }

  // 2. Offline Curated Scholarly Bibliography Fallback
  const scored: Array<{ score: number; entry: BibliographyEntry }> = [];

  for (let idx = 0; idx < ETHNOGRAPHIC_BIBLIOGRAPHY_CATALOG.length; idx++) {
    const item = ETHNOGRAPHIC_BIBLIOGRAPHY_CATALOG[idx];
    let score = 0;
    const matchedNotes: string[] = [];

    for (const n of notes) {
      const noteText = `${extractNoteFullText(n)} ${n.tags.join(' ')}`.toLowerCase();
      let noteHits = 0;
      for (const kw of item.keywords) {
        if (noteText.includes(kw)) {
          noteHits += 1;
        }
      }
      if (noteHits > 0) {
        score += noteHits;
        matchedNotes.push(n.title);
      }
    }

    if (score > 0) {
      scored.push({
        score,
        entry: {
          ...item.entry,
          id: `bib_loc_${idx}`,
          scholar_url: `https://scholar.google.com/scholar?q=${encodeURIComponent(
            item.entry.title
          )}`,
          matched_notes: matchedNotes.slice(0, 3),
        },
      });
    }
  }

  if (scored.length === 0) {
    const defaults = ETHNOGRAPHIC_BIBLIOGRAPHY_CATALOG.slice(-2);
    return {
      entries: defaults.map((d, idx) => ({
        ...d.entry,
        id: `bib_def_${idx}`,
        scholar_url: `https://scholar.google.com/scholar?q=${encodeURIComponent(
          d.entry.title
        )}`,
        matched_notes: notes.slice(0, 2).map((n) => n.title),
      })),
      usedLiveApi: false,
      searchQuery,
      errorMessage: apiErrorMessage,
    };
  }

  scored.sort((a, b) => b.score - a.score);
  return {
    entries: scored.slice(0, 6).map((s) => s.entry),
    usedLiveApi: false,
    searchQuery,
    errorMessage: apiErrorMessage,
  };
}
