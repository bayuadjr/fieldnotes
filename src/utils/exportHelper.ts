import type {
  BibliographyEntry,
  FieldNote,
  NoteLink,
  ProjectFolder,
  ThemeSuggestion,
} from '../types/fieldnotes';

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Neutralizes spreadsheet formula injection (CSV Injection / DDE) by prefixing
 * values starting with =, +, -, @, tab, or CR (even after leading spaces) with a single quote.
 */
export function sanitizeCsvCell(val: string | undefined | null): string {
  const str = String(val ?? '');
  if (!str) return '""';
  const needsFormulaGuard = /^[\s]*[=+\-@\t\r]/.test(str);
  const safe = needsFormulaGuard ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportProjectToObsidianMarkdown(
  project: ProjectFolder,
  notes: FieldNote[],
  themes: ThemeSuggestion[],
  links: NoteLink[]
): void {
  const lines: string[] = [];
  lines.push('---');
  lines.push(`type: ethnographic-fieldnotes-export`);
  lines.push(`project: "${project.title.replace(/"/g, '\\"')}"`);
  lines.push(`location: "${project.location.replace(/"/g, '\\"')}"`);
  if (project.lobby_code) lines.push(`lobby_code: "${project.lobby_code}"`);
  lines.push(`exported_at: "${new Date().toISOString()}"`);
  lines.push('---');
  lines.push('');
  lines.push(`# ${project.title}`);
  lines.push(`**Lokasi Situs:** ${project.location}`);
  lines.push(`**Deskripsi:** ${project.description}`);
  lines.push(
    `**Anggota Tim:** ${project.members.map((m) => `${m.full_name} (${m.role})`).join(', ')}`
  );
  lines.push('');
  lines.push('---');
  lines.push('');

  for (const note of notes) {
    const informantDisplay = note.is_anonymized
      ? note.informant_code || 'Informan Anonim'
      : note.informant_name;
    const noteThemes = themes.filter(
      (t) => t.note_id === note.id && (t.status === 'accepted' || t.status === 'ambiguous')
    );

    lines.push(`# Fieldnote: ${note.observed_at.replace('T', ' ')} — ${note.location_detail}`);
    lines.push(`- **Judul:** ${note.title}`);
    lines.push(`- **Peneliti (Author):** ${note.author_name}`);
    lines.push(`- **Tipe Catatan:** ${note.note_type.toUpperCase()}`);
    lines.push(`- **Informan / Subjek:** ${informantDisplay || '-'}`);
    lines.push(`- **Tags:** ${note.tags.map((t) => `#${t}`).join(' ')}`);
    if (noteThemes.length > 0) {
      lines.push(
        `- **Tema Terverifikasi:** ${noteThemes
          .map((t) => `${t.theme_name} [${t.status.toUpperCase()}]`)
          .join('; ')}`
      );
    }
    lines.push('');

    // 1. Observasi (Emik)
    lines.push('## Observasi (Emik)');
    if (note.cells && note.cells.length > 0) {
      note.cells.forEach((cell, idx) => {
        if (cell.type === 'wawancara') {
          const inf =
            note.is_anonymized || cell.is_anonymized
              ? note.informant_code || 'Informan Anonim'
              : cell.informant_name || informantDisplay || '-';
          lines.push(
            `### Sel ${idx + 1}: Wawancara — ${inf}${cell.informant_role ? ` (${cell.informant_role})` : ''}`
          );
          if (cell.audio_file_name) {
            lines.push(`- **Rekaman VN:** ${cell.audio_file_name}`);
          }
          if (cell.asr_edited_transcript?.trim()) {
            lines.push(`- **Transkrip Diedit Peneliti:** ${cell.asr_edited_transcript.trim()}`);
          } else if (cell.asr_raw_transcript?.trim()) {
            lines.push(
              `- **Transkrip ASR Mentah (Belum Diverifikasi):** ${cell.asr_raw_transcript.trim()}`
            );
          }
          lines.push(cell.content || '*(Kosong)*');
          lines.push('');
        } else if (cell.type === 'ruang') {
          lines.push(`### Sel ${idx + 1}: Ruang — ${cell.space_label || 'Dokumentasi Ruang'}`);
          if (cell.image_file_name) {
            lines.push(`- **Gambar/Sketsa:** ${cell.image_file_name}`);
          }
          lines.push(cell.content || '*(Kosong)*');
          lines.push('');
        } else {
          lines.push(`### Sel ${idx + 1}: Teks`);
          lines.push(cell.content || '*(Kosong)*');
          lines.push('');
        }
      });
    } else {
      lines.push(note.observation_text || '*(Kosong)*');
      lines.push('');
    }

    // 2. Interpretasi Peneliti (Etik) — ALWAYS preserved even when cells exist
    if (note.interpretation_text?.trim()) {
      lines.push('## Interpretasi Peneliti (Etik)');
      lines.push(note.interpretation_text.trim());
      lines.push('');
    }

    // 3. Tindak Lanjut — ALWAYS preserved even when cells exist
    if (note.followup_text?.trim()) {
      lines.push('## Tindak Lanjut');
      lines.push(note.followup_text.trim());
      lines.push('');
    }

    if (note.footnotes_theory?.trim()) {
      lines.push('### Catatan Kaki & Sumber Teori');
      lines.push(note.footnotes_theory.trim());
      lines.push('');
    }

    if (note.field_insight) {
      const fi = note.field_insight;
      if (fi.who_benefits_or_burdens || fi.who_is_unheard || fi.researcher_positionality) {
        lines.push('### Field Insight (Refleksi Kritis Peneliti)');
        if (fi.who_benefits_or_burdens)
          lines.push(`- **Siapa yang menanggung beban/manfaat:** ${fi.who_benefits_or_burdens}`);
        if (fi.who_is_unheard)
          lines.push(`- **Siapa yang tidak didengarkan:** ${fi.who_is_unheard}`);
        if (fi.researcher_positionality)
          lines.push(`- **Posisionalitas peneliti:** ${fi.researcher_positionality}`);
        lines.push('');
      }
    }
    lines.push('---');
    lines.push('');
  }

  if (links.length > 0) {
    lines.push('## Relasi Antar Catatan (Workspace Graph Links)');
    for (const l of links) {
      const src = notes.find((n) => n.id === l.source_note_id);
      const tgt = notes.find((n) => n.id === l.target_note_id);
      if (src && tgt) {
        lines.push(
          `- **[[${src.title}]]** (${src.author_name}) — *[${l.relation_label.toUpperCase()} / ${l.status}]* → **[[${tgt.title}]]** (${tgt.author_name}): ${l.rationale}`
        );
      }
    }
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  triggerBlobDownload(
    blob,
    `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-obsidian.md`
  );
}

export function exportProjectToCsv(project: ProjectFolder, notes: FieldNote[]): void {
  const headers = [
    'id',
    'observed_at',
    'author_name',
    'note_type',
    'title',
    'informant',
    'location_detail',
    'observation_emik',
    'interpretation_etik',
    'followup',
    'footnotes_theory',
    'field_insight',
    'tags',
  ];

  const rows = notes.map((n) => {
    const fieldInsightSummary = n.field_insight
      ? [
          n.field_insight.who_benefits_or_burdens
            ? `Beban/Manfaat: ${n.field_insight.who_benefits_or_burdens}`
            : '',
          n.field_insight.who_is_unheard
            ? `Tak Terdengar: ${n.field_insight.who_is_unheard}`
            : '',
          n.field_insight.researcher_positionality
            ? `Posisionalitas: ${n.field_insight.researcher_positionality}`
            : '',
        ]
          .filter(Boolean)
          .join(' | ')
      : '';

    return [
      sanitizeCsvCell(n.id),
      sanitizeCsvCell(n.observed_at),
      sanitizeCsvCell(n.author_name),
      sanitizeCsvCell(n.note_type),
      sanitizeCsvCell(n.title),
      sanitizeCsvCell(n.is_anonymized ? n.informant_code || 'Informan Anonim' : n.informant_name),
      sanitizeCsvCell(n.location_detail),
      sanitizeCsvCell(n.observation_text),
      sanitizeCsvCell(n.interpretation_text),
      sanitizeCsvCell(n.followup_text),
      sanitizeCsvCell(n.footnotes_theory || ''),
      sanitizeCsvCell(fieldInsightSummary),
      sanitizeCsvCell(n.tags.join(', ')),
    ].join(',');
  });

  // Prepend UTF-8 BOM for Excel compatibility
  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  triggerBlobDownload(
    blob,
    `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-data.csv`
  );
}

export function sanitizeHttpsUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function exportBibliographyToBibtex(
  projectTitle: string,
  entries: BibliographyEntry[]
): void {
  const bibContent = entries.map((e) => e.bibtex).join('\n\n');
  const blob = new Blob([bibContent], {
    type: 'application/x-bibtex;charset=utf-8',
  });
  triggerBlobDownload(
    blob,
    `${projectTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-bibliography.bib`
  );
}
