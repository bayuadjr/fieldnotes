import type {
  BibliographyEntry,
  FieldNote,
  FolderSummaryResult,
  NoteLink,
  ProjectFolder,
  RelationLabel,
  ThemeSuggestion,
} from '../types/fieldnotes';

const GEMINI_KEY_STORAGE = 'fieldnotes_gemini_api_key';

export function getSavedGeminiKey(): string {
  return localStorage.getItem(GEMINI_KEY_STORAGE) || '';
}

export function saveGeminiKey(key: string): void {
  localStorage.setItem(GEMINI_KEY_STORAGE, key.trim());
}

/**
 * 1. On-Demand AI Workspace Link Matchmaker
 * Connects notes across different team members in a shared lobby so no perspective gets drowned out.
 */
export async function discoverTeamNoteLinks(
  projectId: string,
  notes: FieldNote[],
  existingLinks: NoteLink[]
): Promise<{ links: NoteLink[]; usedLiveApi: boolean }> {
  if (notes.length < 2) {
    return { links: [], usedLiveApi: false };
  }

  const existingPairs = new Set<string>();
  existingLinks.forEach((l) => {
    existingPairs.add(`${l.source_note_id}__${l.target_note_id}`);
    existingPairs.add(`${l.target_note_id}__${l.source_note_id}`);
  });

  const apiKey = getSavedGeminiKey();

  // Attempt Live Gemini API Call if BYOK key is configured and online
  if (apiKey && navigator.onLine) {
    try {
      const notesPayload = notes.map((n) => ({
        id: n.id,
        author: n.author_name,
        type: n.note_type,
        title: n.title,
        informant: n.informant_name,
        observation: n.observation_text.slice(0, 600),
        interpretation: n.interpretation_text.slice(0, 450),
        tags: n.tags,
      }));

      const prompt = `Anda adalah asisten metodologis etnografi kolaboratif.
Tugas Anda adalah menghubungkan catatan lapangan dari anggota tim yang BERBEDA agar tidak ada perspektif peneliti yang tenggelam.
Jangan pernah menghakimi siapa yang benar; kontradiksi adalah data berharga (Fault Lines).

Daftar Catatan Lapangan Tim:
${JSON.stringify(notesPayload, null, 2)}

Temukan 2 hingga 4 pasangan catatan (utamakan antar penulis yang berbeda) yang memiliki keterkaitan semantik atau ketegangan data.
Kembalikan HANYA JSON array murni tanpa markdown block dengan skema:
[
  {
    "source_note_id": "id_catatan_1",
    "target_note_id": "id_catatan_2",
    "relation_label": "memperkuat" | "berkontradiksi" | "menjelaskan" | "perlu_diklarifikasi" | "ambigu",
    "rationale": "Penjelasan 1-2 kalimat mengapa kedua catatan ini berhubungan secara etnografis",
    "confidence_score": 0.88
  }
]`;

      const response = await fetch(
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

      if (response.ok) {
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
                createdLinks.push({
                  id: `lnk_ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                  project_id: projectId,
                  source_note_id: item.source_note_id,
                  target_note_id: item.target_note_id,
                  link_type: 'ai_suggested',
                  relation_label: (item.relation_label as RelationLabel) || 'menjelaskan',
                  rationale: item.rationale || 'Keterkaitan semantik terdeteksi oleh Gemini AI.',
                  confidence_score: Number(item.confidence_score) || 0.87,
                  status: 'pending',
                  created_by_id: 'ai_gemini',
                  created_by_name: 'Gemini API (Live)',
                  created_at: new Date().toISOString(),
                });
              }
            }
          }
          if (createdLinks.length > 0) {
            return { links: createdLinks, usedLiveApi: true };
          }
        }
      }
    } catch {
      // Fallback to local semantic heuristic analyzer below
    }
  }

  // Intelligent Local Ethnographic Semantic Matcher (Offline / Demo Fallback)
  const candidates: NoteLink[] = [];

  for (let i = 0; i < notes.length; i++) {
    for (let j = i + 1; j < notes.length; j++) {
      const a = notes[i];
      const b = notes[j];
      const pairKey = `${a.id}__${b.id}`;
      if (existingPairs.has(pairKey)) continue;

      const textA = `${a.title} ${a.observation_text} ${a.interpretation_text} ${a.tags.join(' ')}`.toLowerCase();
      const textB = `${b.title} ${b.observation_text} ${b.interpretation_text} ${b.tags.join(' ')}`.toLowerCase();

      const differentAuthors = a.author_id !== b.author_id;

      let relation: RelationLabel = 'menjelaskan';
      let rationale = '';
      let confidence = 0.85;

      if (
        (textA.includes('rukun') || textA.includes('menyadari') || textA.includes('malu')) &&
        (textB.includes('rebutan') || textB.includes('wadah') || textB.includes('tegur'))
      ) {
        relation = 'berkontradiksi';
        rationale = `Perspektif ${a.author_name} mengenai norma kesopanan/kerukunan warga mengalami gesekan menarik dengan temuan ${b.author_name} tentang kompetisi fisik di lapangan.`;
        confidence = 0.92;
      } else if (
        (textA.includes('sembako') || textA.includes('80.000') || textA.includes('sumur')) &&
        (textB.includes('tanaman') || textB.includes('debu') || textB.includes('solastalgia'))
      ) {
        relation = 'memperkuat';
        rationale = `Tekanan ekonomi rumah tangga yang dicatat ${a.author_name} memperkuat observasi sensorik ${b.author_name} mengenai penghematan air ekstrem di pekarangan rumah.`;
        confidence = 0.89;
      } else if (
        (textA.includes('ibu e.') || textA.includes('3 kilo') || textA.includes('30 langkah')) &&
        (textB.includes('ibu s.') || textB.includes('15 langkah') || textB.includes('tandon'))
      ) {
        relation = 'menjelaskan';
        rationale = `Perbandingan jarak spasial dan beban angkut antara catatan ${a.author_name} dan ${b.author_name} memperlihatkan ketimpangan akses fisik warga terhadap satu titik tandon yang sama.`;
        confidence = 0.91;
      } else if (differentAuthors) {
        relation = 'perlu_diklarifikasi';
        rationale = `Catatan ${a.author_name} ("${a.title.slice(0, 42)}...") dan catatan ${b.author_name} ("${b.title.slice(0, 42)}...") mengamati fenomena dari lensa berbeda dan perlu didialogkan tim.`;
        confidence = 0.83;
      } else {
        relation = 'memperkuat';
        rationale = `Kesinambungan pola observasi antara "${a.title.slice(0, 38)}..." dan "${b.title.slice(0, 38)}...".`;
        confidence = 0.81;
      }

      candidates.push({
        id: `lnk_ai_${Date.now()}_${i}_${j}`,
        project_id: projectId,
        source_note_id: a.id,
        target_note_id: b.id,
        link_type: 'ai_suggested',
        relation_label: relation,
        rationale,
        confidence_score: confidence,
        status: 'pending',
        created_by_id: 'ai_local',
        created_by_name: 'Ethnographic Co-Thinker (Draft)',
        created_at: new Date().toISOString(),
      });
    }
  }

  // Prioritize cross-author connections first so quieter team members are connected!
  candidates.sort((x, y) => (y.confidence_score || 0) - (x.confidence_score || 0));
  return { links: candidates.slice(0, 3), usedLiveApi: false };
}

/**
 * 2. On-Demand Theme Detector for an individual FieldNote
 * Rule: Human writes first, AI speaks last. Researcher decides: Accept / Reject / Ambiguous.
 */
export async function detectThemesForNote(
  note: FieldNote
): Promise<{ suggestions: ThemeSuggestion[]; usedLiveApi: boolean }> {
  const apiKey = getSavedGeminiKey();

  if (apiKey && navigator.onLine) {
    try {
      const prompt = `Analisis catatan lapangan etnografi berikut dan sarankan 3 tema konseptual yang muncul.
Jangan pernah mengklaim kebenaran mutlak; sertakan kutipan langsung dari teks sebagai jejak bukti (traceability).

Judul: ${note.title}
Observasi (Emik): ${note.observation_text}
Interpretasi Peneliti (Etik): ${note.interpretation_text}

Kembalikan HANYA JSON array murni dengan skema:
[
  {
    "theme_name": "Nama Tema Singkat (3-6 kata)",
    "rationale": "Alasan metodologis mengapa tema ini relevan",
    "quote_snippet": "Kutipan kalimat asli dari observasi/interpretasi",
    "confidence_score": 0.90
  }
]`;

      const response = await fetch(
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

      if (response.ok) {
        const data = await response.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
        const parsed = JSON.parse(rawText);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return {
            suggestions: parsed.map((item, idx) => ({
              id: `thm_ai_${Date.now()}_${idx}`,
              note_id: note.id,
              project_id: note.project_id,
              theme_name: item.theme_name || 'Tema Etnografis Baru',
              rationale: item.rationale || 'Terdeteksi dari pola narasi observasi.',
              quote_snippet: item.quote_snippet || note.observation_text.slice(0, 90),
              confidence_score: Number(item.confidence_score) || 0.88,
              status: 'pending',
              suggested_by: 'ai',
              created_at: new Date().toISOString(),
            })),
            usedLiveApi: true,
          };
        }
      }
    } catch {
      // Fallback below
    }
  }

  // Context-aware local theme extraction fallback
  const sentences = note.observation_text
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);
  const firstQuote = sentences[0] || note.observation_text.slice(0, 100);
  const secondQuote = sentences[1] || note.interpretation_text.slice(0, 100) || firstQuote;

  const combined = `${note.title} ${note.observation_text} ${note.interpretation_text}`.toLowerCase();
  const suggestions: ThemeSuggestion[] = [];

  if (combined.includes('air') || combined.includes('sumur') || combined.includes('tandon')) {
    suggestions.push({
      id: `thm_loc_${Date.now()}_1`,
      note_id: note.id,
      project_id: note.project_id,
      theme_name: 'Negosiasi Hak Air & Beban Domestik',
      rationale:
        'Catatan menyoroti bagaimana kelangkaan air memaksa penataan ulang prioritas tubuh dan pengeluaran rumah tangga.',
      quote_snippet: firstQuote,
      confidence_score: 0.91,
      status: 'pending',
      suggested_by: 'ai',
      created_at: new Date().toISOString(),
    });
  }

  if (combined.includes('malu') || combined.includes('sungkan') || combined.includes('rukun') || combined.includes('rebutan')) {
    suggestions.push({
      id: `thm_loc_${Date.now()}_2`,
      note_id: note.id,
      project_id: note.project_id,
      theme_name: 'Etika Kerukunan vs Tekanan Krisis',
      rationale:
        'Muncul ketegangan antara menjaga harmoni sosial di depan tetangga/tamu dengan desakan kebutuhan material.',
      quote_snippet: secondQuote,
      confidence_score: 0.87,
      status: 'pending',
      suggested_by: 'ai',
      created_at: new Date().toISOString(),
    });
  }

  suggestions.push({
    id: `thm_loc_${Date.now()}_3`,
    note_id: note.id,
    project_id: note.project_id,
    theme_name: 'Agensi & Strategi Bertahan Sehari-hari',
    rationale:
      'Subjek riset tidak pasif, melainkan terus mempraktikkan taktik adaptasi mikro di tengah keterbatasan infrastruktur.',
    quote_snippet: secondQuote,
    confidence_score: 0.84,
    status: 'pending',
    suggested_by: 'ai',
    created_at: new Date().toISOString(),
  });

  return { suggestions: suggestions.slice(0, 3), usedLiveApi: false };
}

// Helper to flatten all modular cells (Teks, Wwc, Ruang) + footnotes for folder-level AI
function extractNoteFullText(note: FieldNote): string {
  const parts: string[] = [note.title];
  if (note.cells && note.cells.length > 0) {
    for (const c of note.cells) {
      if (c.type === 'wawancara') {
        const inf = c.is_anonymized ? 'Informan Anonim' : c.informant_name || '';
        parts.push(`[Wawancara ${inf} ${c.informant_role || ''}]: ${c.content}`);
      } else if (c.type === 'ruang') {
        parts.push(`[Ruang ${c.space_label || ''}]: ${c.content}`);
      } else {
        parts.push(c.content);
      }
    }
  } else {
    if (note.observation_text) parts.push(note.observation_text);
    if (note.interpretation_text) parts.push(note.interpretation_text);
    if (note.followup_text) parts.push(note.followup_text);
  }
  if (note.footnotes_theory) {
    parts.push(`[Catatan Kaki/Teori]: ${note.footnotes_theory}`);
  }
  return parts.filter(Boolean).join('\n');
}

/**
 * 3. Folder-Level AI Summary (Works for both Personal Vault & Shared Team Lobby Folders)
 */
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
      executive_synthesis:
        'Belum ada catatan lapangan di dalam folder ini untuk dirangkum.',
      dominant_themes: [],
      key_informants: [],
      tensions_or_gaps: [],
      researcher_perspectives: [],
    };
  }

  const apiKey = getSavedGeminiKey();
  const payload = notes.map((n) => ({
    title: n.title,
    author: n.author_name,
    location: n.location_detail,
    informant: n.is_anonymized ? n.informant_code : n.informant_name,
    tags: n.tags,
    text: extractNoteFullText(n).slice(0, 1200),
  }));

  if (apiKey && navigator.onLine) {
    try {
      const prompt = `Anda adalah editor jurnal antropologi dan sosiologi.
Susun sebuah ABSTRAK AKADEMIK yang utuh dan mengalir dalam bahasa Indonesia baku berdasarkan seluruh catatan lapangan di folder "${project.title}" (${project.location}).

Aturan ketat penulisan abstrak:
- Tulis dalam 1 hingga 2 paragraf narasi ilmiah yang padat dan kohesif (150–250 kata).
- Cakup secara alami: (1) konteks sosial-spasial lapangan, (2) temuan empiris utama dari observasi dan wawancara, (3) dinamika atau ketegangan sosial yang muncul, serta (4) implikasi konseptualnya.
- DILARANG menyebutkan jumlah teknis catatan, jumlah sel, jumlah tag, atau daftar poin/bullet.

Data Catatan Folder:
${JSON.stringify(payload, null, 2)}

Kembalikan HANYA JSON objek murni tanpa markdown dengan skema:
{
  "abstract_text": "Teks abstrak akademik yang mengalir dalam 1-2 paragraf...",
  "keywords": ["kata kunci 1", "kata kunci 2", "kata kunci 3", "kata kunci 4"]
}`;

      const response = await fetch(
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

      if (response.ok) {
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
            executive_synthesis: parsed.abstract_text || parsed.executive_synthesis,
            keywords,
            dominant_themes: keywords,
            key_informants: [],
            tensions_or_gaps: [],
            researcher_perspectives: [],
          };
        }
      }
    } catch {
      // Fall back to local academic abstract synthesizer below
    }
  }

  // Local Academic Abstract Synthesizer (Substantive narrative prose, zero technical stat dumps)
  const substantiveSentences: string[] = [];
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

    const rawBody = extractNoteFullText(n)
      .replace(/\[[^\]]+\]:?\s*/g, '')
      .replace(/^[-•]\s*/gm, '');
    const sentences = rawBody
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(
        (s) =>
          s.length >= 45 &&
          s.length <= 260 &&
          !s.toLowerCase().startsWith('catatan ') &&
          !s.includes('http')
      );

    if (sentences[0]) {
      substantiveSentences.push(sentences[0]);
    }
  }

  const combinedLower = notes.map(extractNoteFullText).join(' ').toLowerCase();
  let conceptualClosing =
    'Temuan-temuan di lapangan memperlihatkan bagaimana warga menegosiasikan keterbatasan material melalui praktik adaptasi sehari-hari dan relasi sosial setempat.';

  if (
    (combinedLower.includes('air') || combinedLower.includes('sumur')) &&
    (combinedLower.includes('malu') || combinedLower.includes('rebutan'))
  ) {
    conceptualClosing =
      'Secara konseptual, dinamika di lapangan memperlihatkan bahwa kelangkaan sumber daya domestik tidak hanya memicu pengorbanan ekonomi rumah tangga, melainkan juga membentuk hierarki akses, beban emosional, serta ketegangan antara norma kerukunan dan kompetisi fisik di ruang komunal.';
  } else if (
    combinedLower.includes('timbangan') ||
    combinedLower.includes('nyaur') ||
    combinedLower.includes('ekonomi moral')
  ) {
    conceptualClosing =
      'Temuan ini menegaskan bahwa transaksi ekonomi di pasar tradisional bertumpu pada performa kepercayaan tatap muka dan resiprositas moral yang kerap berbenturan dengan rasionalitas instrumen digital maupun birokrasi formal.';
  } else if (
    combinedLower.includes('pekarangan') ||
    combinedLower.includes('kos') ||
    combinedLower.includes('rewang')
  ) {
    conceptualClosing =
      'Analisis awal menunjukkan adanya pergeseran makna ruang hidup dan solidaritas komunal ketika komodifikasi ruang berhadapan dengan etika kehadiran fisik dalam ritual warga.';
  }

  const contextLead = project.description?.trim()
    ? `Kajian lapangan di ${project.title} (${project.location}) menelusuri ${project.description
        .trim()
        .replace(/^[A-Z]/, (c) => c.toLowerCase())
        .replace(/\.$/, '')}.`
    : `Penelitian etnografis di ${project.title} (${project.location}) mengkaji dinamika sosial dan pengalaman keseharian warga di lokasi amatan.`;

  const empiricalBody = substantiveSentences.slice(0, 3).join(' ');
  const theoryClause =
    footnoteConcepts.length > 0
      ? ` Pembacaan temuan ini berdialog dengan kerangka konseptual ${footnoteConcepts
          .slice(0, 2)
          .join('; ')}.`
      : '';

  const abstractProse = [
    contextLead,
    empiricalBody,
    `${conceptualClosing}${theoryClause}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const keywords = Array.from(cleanKeywordsSet).slice(0, 5);

  return {
    folder_title: project.title,
    generated_at: now,
    used_live_api: false,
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
 * Extracts a concise academic search query from the folder's notes (for Google Scholar / OpenAlex).
 */
async function buildScholarlySearchQuery(
  project: ProjectFolder,
  notes: FieldNote[]
): Promise<string> {
  const combined = notes.map(extractNoteFullText).join(' ').toLowerCase();
  const apiKey = getSavedGeminiKey();

  if (apiKey && navigator.onLine) {
    try {
      const digest = notes.slice(0, 6).map((n) => ({
        title: n.title,
        tags: n.tags,
        footnotes: n.footnotes_theory || '',
        excerpt: extractNoteFullText(n).slice(0, 350),
      }));
      const resp = await fetch(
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
                    text: `Extract ONE concise English academic search query (4 to 7 words) suitable for Google Scholar to find sociology/anthropology papers matching these fieldnotes in "${project.title}": ${JSON.stringify(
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

  // Local domain concept mapping -> crisp academic query
  const concepts: string[] = [];
  if (combined.includes('air') || combined.includes('sumur') || combined.includes('tandon')) {
    concepts.push('water insecurity');
  }
  if (combined.includes('malu') || combined.includes('sungkan') || combined.includes('solastalgia')) {
    concepts.push('emotional distress');
  }
  if (combined.includes('wutich') || combined.includes('sultana')) {
    concepts.push('household water hierarchy');
  }
  if (combined.includes('pasar') || combined.includes('timbangan') || combined.includes('nyaur')) {
    concepts.push('moral economy traditional market trust');
  }
  if (combined.includes('pekarangan') || combined.includes('kos') || combined.includes('rewang')) {
    concepts.push('rural space commodification moral economy');
  }

  if (concepts.length > 0) {
    return concepts.slice(0, 3).join(' ');
  }

  // Generic keyword extraction from tags & title
  const tagWords = notes
    .flatMap((n) => n.tags)
    .map((t) => t.replace(/[-_]+/g, ' '))
    .filter((w) => w.length > 3);
  if (tagWords.length > 0) {
    return `ethnography ${Array.from(new Set(tagWords)).slice(0, 4).join(' ')}`;
  }

  return `ethnography ${project.title}`;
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

/**
 * 4. Folder-Level Academic Bibliography Search (Live OpenAlex + Google Scholar Links + Zotero .bib)
 */
export async function generateFolderBibliography(
  project: ProjectFolder,
  notes: FieldNote[],
  customQuery?: string
): Promise<{ entries: BibliographyEntry[]; usedLiveApi: boolean; searchQuery: string }> {
  if (notes.length === 0) {
    return { entries: [], usedLiveApi: false, searchQuery: '' };
  }

  const searchQuery =
    customQuery?.trim() || (await buildScholarlySearchQuery(project, notes));

  // 1. Live Academic Literature Search via OpenAlex (CORS-enabled, indexes Google Scholar-equivalent journals & books)
  if (navigator.onLine) {
    try {
      const url = `https://api.openalex.org/works?search=${encodeURIComponent(
        searchQuery
      )}&per-page=6&sort=relevance_score:desc&select=id,doi,title,publication_year,authorships,primary_location,cited_by_count`;
      const response = await fetch(url);
      if (response.ok) {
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
              const doiUrl = w.doi ? String(w.doi) : undefined;
              const scholarUrl = `https://scholar.google.com/scholar?q=${encodeURIComponent(
                `${title} ${firstAuthor}`
              )}`;
              const bibKey = `${firstAuthor
                .split(/\s+/)
                .pop()
                ?.toLowerCase()
                .replace(/[^a-z]/g, '') || 'ref'}${year}_${idx + 1}`;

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
      }
    } catch {
      // Fall back to curated offline catalog below
    }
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
    };
  }

  scored.sort((a, b) => b.score - a.score);
  return {
    entries: scored.slice(0, 6).map((s) => s.entry),
    usedLiveApi: false,
    searchQuery,
  };
}
