import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllEmergencyDrafts,
  clearEmergencyDraft,
  db,
  readEmergencyDraft,
  writeEmergencyDraft,
} from '../db/localDb';
import {
  clearExternalAiConsent,
  clearGeminiKey,
  discoverTeamNoteLinks,
  generateFolderBibliography,
  generateFolderSummary,
  getSafeInformantLabel,
  hasExternalAiConsent,
  saveGeminiKey,
  setExternalAiConsent,
} from '../services/aiService';
import {
  createHashedPasswordFields,
  verifyPassword,
} from '../utils/localAuth';
import {
  exportProjectToCsv,
  exportProjectToObsidianMarkdown,
  sanitizeCsvCell,
  sanitizeHttpsUrl,
} from '../utils/exportHelper';
import {
  importEthnographicFile,
  MAX_IMPORT_FILE_BYTES,
  parseEthnographicTextIntoStructure,
} from '../utils/documentImporter';
import { validateBackupJson } from '../components/SettingsModal';
import { buildRoutePath, parseRoutePath } from '../utils/urlRouting';
import type { FieldNote, ProjectFolder, ResearcherProfile } from '../types/fieldnotes';

function makeProject(overrides: Partial<ProjectFolder> = {}): ProjectFolder {
  return {
    id: 'proj_test_1',
    title: 'Desa Karangkates',
    location: 'Malang',
    description: 'Situs uji regresi',
    owner_id: 'res_bayu',
    owner_name: 'Bayu Aji',
    is_team_lobby: false,
    fieldwork_start: '2026-06-01',
    members: [
      {
        user_id: 'res_bayu',
        full_name: 'Bayu Aji',
        institution: 'UGM',
        initials: 'BA',
        color_hex: '#2B5B84',
        theoretical_lens: 'Ekologi Politik',
        role: 'owner',
        joined_at: '2026-06-01T00:00:00Z',
      },
    ],
    created_at: '2026-06-01T00:00:00Z',
    updated_at: '2026-06-01T00:00:00Z',
    ...overrides,
  };
}

function makeNote(overrides: Partial<FieldNote> = {}): FieldNote {
  return {
    id: 'note_1',
    project_id: 'proj_test_1',
    author_id: 'res_bayu',
    author_name: 'Bayu Aji',
    author_color: '#2B5B84',
    author_initials: 'BA',
    note_type: 'observasi',
    title: 'Catatan Irigasi Pagi',
    informant_name: 'Pak Sutarno Rahasia',
    informant_code: 'Informan A',
    is_anonymized: true,
    location_detail: 'Saluran Tersier Utara',
    observed_at: '2026-06-02T07:30',
    observation_text: 'Pak Sutarno Rahasia membuka pintu air pukul 06.00.',
    interpretation_text: 'Distribusi air menunjukkan relasi kuasa lokal.',
    followup_text: 'Konfirmasi ulang jadwal gilir air minggu depan.',
    field_insight: {
      who_benefits_or_burdens: 'Petani hulu diuntungkan.',
      who_is_unheard: 'Buruh tani hilir tidak diundang rapat.',
      researcher_positionality: 'Peneliti hadir bersama perangkat desa.',
    },
    cells: [
      {
        id: 'cell_1',
        type: 'wawancara',
        content: 'Wawancara bersama Pak Sutarno Rahasia tentang jadwal air.',
        informant_name: 'Pak Sutarno Rahasia',
        is_anonymized: true,
        audio_data_url: 'data:audio/webm;base64,' + 'A'.repeat(2048),
      },
      {
        id: 'cell_2',
        type: 'ruang',
        content: 'Peta pintu air utama.',
        image_data_url: 'data:image/png;base64,' + 'B'.repeat(2048),
      },
    ],
    footnotes_theory: 'Scott (1976) Moral Economy of the Peasant.',
    tags: ['irigasi', 'air'],
    sync_status: 'local_only',
    created_at: '2026-06-02T07:30:00Z',
    updated_at: '2026-06-02T07:30:00Z',
    ...overrides,
  };
}

describe('FN-01: Emergency Draft Isolation & Media Stripping', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('strips large base64 audio/image payloads from localStorage drafts and isolates by note_id', () => {
    const note = makeNote({ id: 'note_A' });
    const ok = writeEmergencyDraft({
      note_id: note.id,
      project_id: note.project_id,
      note_type: note.note_type,
      title: note.title,
      observation_text: note.observation_text,
      interpretation_text: note.interpretation_text,
      followup_text: note.followup_text,
      field_insight: note.field_insight,
      cells: note.cells,
      footnotes_theory: note.footnotes_theory,
      informant_name: note.informant_name,
      is_anonymized: note.is_anonymized,
      location_detail: note.location_detail,
      observed_at: note.observed_at,
      tags: note.tags,
      saved_at: new Date().toISOString(),
    });

    expect(ok).toBe(true);
    const restored = readEmergencyDraft('note_A');
    expect(restored).not.toBeNull();
    expect(restored?.note_id).toBe('note_A');
    expect(restored?.cells?.[0].audio_data_url).toBeUndefined();
    expect(restored?.cells?.[1].image_data_url).toBeUndefined();
    expect(restored?.cells?.[0].content).toContain('jadwal air');

    // Mismatched note_id tampered into another key must be rejected
    localStorage.setItem(
      'fieldnotes_emergency_draft_note_B',
      localStorage.getItem('fieldnotes_emergency_draft_note_A') || ''
    );
    expect(readEmergencyDraft('note_B')).toBeNull();

    clearEmergencyDraft('note_A');
    expect(readEmergencyDraft('note_A')).toBeNull();
    clearAllEmergencyDrafts();
    expect(localStorage.getItem('fieldnotes_emergency_draft_note_B')).toBeNull();
  });
});

describe('FN-08: Emik/Etik/Follow-up/Field Insight Persistence & Export Fidelity', () => {
  const capturedBlobs: Blob[] = [];

  beforeEach(() => {
    capturedBlobs.length = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
      if (blob instanceof Blob) {
        capturedBlobs.push(blob);
      }
      return 'blob:mock';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('preserves Emik, Etik, Follow-up, Field Insight, and note_type in IndexedDB and exports', async () => {
    const project = makeProject();
    const note = makeNote({
      id: 'note_emik_etik',
      note_type: 'field_insight',
    });

    await db.notes.put(note);
    const stored = await db.notes.get('note_emik_etik');
    expect(stored?.note_type).toBe('field_insight');
    expect(stored?.observation_text).toBe(note.observation_text);
    expect(stored?.interpretation_text).toBe(note.interpretation_text);
    expect(stored?.followup_text).toBe(note.followup_text);
    expect(stored?.field_insight?.who_is_unheard).toBe('Buruh tani hilir tidak diundang rapat.');

    exportProjectToObsidianMarkdown(project, [note], [], []);
    exportProjectToCsv(project, [note]);

    expect(capturedBlobs.length).toBe(2);
    const [mdBlob, csvBlob] = capturedBlobs;
    const md = await mdBlob.text();
    const csvBytes = new Uint8Array(await csvBlob.arrayBuffer());
    const csv = await csvBlob.text();

    expect(md).toContain('## Observasi (Emik)');
    expect(md).toContain('## Interpretasi Peneliti (Etik)');
    expect(md).toContain(note.interpretation_text);
    expect(md).toContain('## Tindak Lanjut');
    expect(md).toContain(note.followup_text);

    // Verify raw UTF-8 BOM bytes (0xEF 0xBB 0xBF) for Excel compatibility
    expect(Array.from(csvBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv).toContain('observation_emik,interpretation_etik,followup,footnotes_theory,field_insight');
    expect(csv).toContain('Distribusi air menunjukkan relasi kuasa lokal.');
    expect(csv).toContain('Buruh tani hilir tidak diundang rapat.');
  });

  it('routes imported document sections into Emik, Etik, and Follow-up cleanly', () => {
    const raw = `# Catatan Pasar Pagi\n\n## Observasi\nPedagang mulai berdatangan pukul 04.00.\n\n## Interpretasi\nAda hierarki lapak berdasarkan lama berjualan.\n\n## Tindak Lanjut\nWawancarai petugas retribusi besok.`;
    const parsed = parseEthnographicTextIntoStructure(raw, 'pasar.md');
    expect(parsed.observation_text).toContain('Pedagang mulai berdatangan');
    expect(parsed.interpretation_text).toContain('hierarki lapak');
    expect(parsed.followup_text).toContain('petugas retribusi');
  });
});

describe('FN-02: Anonymized Informant Names NEVER Leak to External AI Payloads', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearGeminiKey();
    clearExternalAiConsent();
  });

  it('blocks external requests without consent and redacts anonymized informant names when consent is granted', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ candidates: [], results: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const project = makeProject();
    const noteA = makeNote({
      id: 'n_anon_1',
      title: 'Pertemuan dengan Pak Sutarno Rahasia',
      informant_name: 'Pak Sutarno Rahasia',
      informant_code: 'Informan X',
      is_anonymized: true,
    });
    const noteB = makeNote({
      id: 'n_anon_2',
      title: 'Catatan Lanjutan Sawah',
      informant_name: 'Ibu Sulastri Rahasia',
      informant_code: 'Informan Y',
      is_anonymized: true,
      observation_text: 'Ibu Sulastri Rahasia mengeluhkan saluran tersumbat.',
    });

    expect(getSafeInformantLabel(noteA)).toBe('Informan X');

    // Without consent, zero network requests should be dispatched even with an API key
    saveGeminiKey('AIzaSyFakeTestKey123456');
    expect(hasExternalAiConsent()).toBe(false);
    await discoverTeamNoteLinks(project.id, [noteA, noteB], []);
    await generateFolderSummary(project, [noteA, noteB]);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Grant explicit consent -> payloads MUST NOT contain real anonymized informant names
    setExternalAiConsent(true);
    await discoverTeamNoteLinks(project.id, [noteA, noteB], []);
    await generateFolderSummary(project, [noteA, noteB]);
    await generateFolderBibliography(project, [noteA, noteB]);

    expect(fetchSpy.mock.calls.length).toBeGreaterThan(0);
    for (const call of fetchSpy.mock.calls) {
      const url = String(call[0]);
      const body = String(call[1]?.body || '');
      const combined = `${url} ${body}`;
      expect(combined).not.toContain('Pak Sutarno Rahasia');
      expect(combined).not.toContain('Ibu Sulastri Rahasia');
    }
  });
});

describe('FN-06, FN-11 & FN-15: Backup Validation, CSV Sanitization, DOI URL Safety & Import Limits', () => {
  it('rejects malformed JSON backup payloads and accepts valid scoped payloads', () => {
    expect(validateBackupJson(null).valid).toBe(false);
    expect(validateBackupJson([]).valid).toBe(false);
    expect(validateBackupJson({ projects: 'bad', notes: [] }).valid).toBe(false);
    expect(
      validateBackupJson({
        projects: [{ id: 'p1' }], // missing title/owner_id/members
        notes: [],
      }).valid
    ).toBe(false);

    const valid = validateBackupJson({
      schema_version: 2,
      exported_at: '2026-06-02T00:00:00Z',
      projects: [makeProject()],
      notes: [makeNote()],
      attachments: [],
      themes: [],
      links: [],
    });
    expect(valid.valid).toBe(true);
    expect(valid.data?.projects).toHaveLength(1);
    expect(valid.data?.notes).toHaveLength(1);
  });

  it('neutralizes CSV spreadsheet formula injection payloads', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell('+1+1')).toBe('"\'+1+1"');
    expect(sanitizeCsvCell('-2+3')).toBe('"\'-2+3"');
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe('"\'@SUM(A1:A2)"');
    expect(sanitizeCsvCell('   =HYPERLINK("http://evil")')).toBe(
      '"\'   =HYPERLINK(""http://evil"")"'
    );
    expect(sanitizeCsvCell('Catatan normal')).toBe('"Catatan normal"');
  });

  it('strictly validates https:// DOI/Scholar URLs', () => {
    expect(sanitizeHttpsUrl('https://doi.org/10.1000/xyz')).toBe(
      'https://doi.org/10.1000/xyz'
    );
    expect(sanitizeHttpsUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeHttpsUrl('http://insecure.example.com')).toBeUndefined();
    expect(sanitizeHttpsUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(sanitizeHttpsUrl('')).toBeUndefined();
  });

  it('rejects legacy binary .doc and oversized files during import', async () => {
    const legacyDoc = new File(['binary'], 'catatan.doc', {
      type: 'application/msword',
    });
    await expect(importEthnographicFile(legacyDoc)).rejects.toThrow(/\.doc/);

    const oversized = new File(['x'], 'besar.txt', { type: 'text/plain' });
    Object.defineProperty(oversized, 'size', { value: MAX_IMPORT_FILE_BYTES + 1 });
    await expect(importEthnographicFile(oversized)).rejects.toThrow(/10 MB/);
  });
});

describe('FN-05: Local Password Hashing & Verification', () => {
  it('hashes passwords with PBKDF2-SHA256 + unique salt and verifies correctly', async () => {
    const fields1 = await createHashedPasswordFields('rahasia-demo-99');
    const fields2 = await createHashedPasswordFields('rahasia-demo-99');

    expect(fields1.password_hash).not.toBe('rahasia-demo-99');
    expect(fields1.password_salt).not.toBe(fields2.password_salt);
    expect(fields1.password_hash).not.toBe(fields2.password_hash);

    const profile: ResearcherProfile = {
      id: 'res_test',
      full_name: 'Peneliti Uji',
      email: 'uji@fieldnotes.id',
      institution: 'UGM',
      initials: 'PU',
      color_hex: '#2B5B84',
      theoretical_lens: 'Antropologi',
      created_at: '2026-06-01T00:00:00Z',
      password_hash: fields1.password_hash,
      password_salt: fields1.password_salt,
    };

    expect((await verifyPassword('rahasia-demo-99', profile)).valid).toBe(true);
    expect((await verifyPassword('salah-sandi', profile)).valid).toBe(false);
  });
});

describe('FN-10: URL Routing Parse & Build Round-Trip', () => {
  it('round-trips vault, project, tab, note, and personal graph routes', () => {
    const cases = [
      '/team',
      '/personal',
      '/personal/graph',
      '/team/project/proj_1/notes/note_42',
      '/team/project/proj_1/graph',
      '/team/project/proj_1/digest',
      '/personal/project/proj_2/ai',
    ];
    for (const path of cases) {
      const parsed = parseRoutePath(path);
      expect(buildRoutePath(parsed)).toBe(path);
    }
  });
});
