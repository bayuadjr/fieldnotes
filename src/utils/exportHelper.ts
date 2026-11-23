import type {
  BibliographyEntry,
  FieldNote,
  NoteLink,
  ProjectFolder,
  ThemeSuggestion,
} from '../types/fieldnotes';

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
  lines.push(`# 🌴 ${project.title}`);
  lines.push(`**Lokasi Situs:** ${project.location}`);
  lines.push(`**Deskripsi:** ${project.description}`);
  lines.push(`**Anggota Tim:** ${project.members.map((m) => `${m.full_name} (${m.role})`).join(', ')}`);
  lines.push('');
  lines.push('---');
  lines.push('');

  for (const note of notes) {
    const informantDisplay = note.is_anonymized ? note.informant_code : note.informant_name;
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
    if (note.cells && note.cells.length > 0) {
      note.cells.forEach((cell, idx) => {
        if (cell.type === 'wawancara') {
          const inf = cell.is_anonymized
            ? 'Informan Anonim'
            : cell.informant_name || informantDisplay || '-';
          lines.push(
            `## Sel ${idx + 1}: Wawancara — ${inf}${cell.informant_role ? ` (${cell.informant_role})` : ''}`
          );
          if (cell.audio_file_name) {
            lines.push(`- **Rekaman VN:** ${cell.audio_file_name}`);
          }
          lines.push(cell.content || '*(Kosong)*');
          lines.push('');
        } else if (cell.type === 'ruang') {
          lines.push(`## Sel ${idx + 1}: Ruang — ${cell.space_label || 'Dokumentasi Ruang'}`);
          if (cell.image_file_name) {
            lines.push(`- **Gambar/Sketsa:** ${cell.image_file_name}`);
          }
          lines.push(cell.content || '*(Kosong)*');
          lines.push('');
        } else {
          lines.push(`## Sel ${idx + 1}: Teks`);
          lines.push(cell.content || '*(Kosong)*');
          lines.push('');
        }
      });
    } else {
      lines.push('## Catatan');
      lines.push(note.observation_text || '*(Kosong)*');
      lines.push('');
      if (note.interpretation_text) {
        lines.push('## Interpretasi');
        lines.push(note.interpretation_text);
        lines.push('');
      }
      if (note.followup_text) {
        lines.push('## Tindak Lanjut');
        lines.push(note.followup_text);
        lines.push('');
      }
    }

    if (note.footnotes_theory) {
      lines.push('### Catatan Kaki & Sumber Teori');
      lines.push(note.footnotes_theory);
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
    lines.push('## 🕸️ Relasi Antar Catatan (Workspace Graph Links)');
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
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-obsidian.md`;
  a.click();
  URL.revokeObjectURL(url);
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
    'tags',
  ];

  const escapeCsv = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;

  const rows = notes.map((n) =>
    [
      escapeCsv(n.id),
      escapeCsv(n.observed_at),
      escapeCsv(n.author_name),
      escapeCsv(n.note_type),
      escapeCsv(n.title),
      escapeCsv(n.is_anonymized ? n.informant_code : n.informant_name),
      escapeCsv(n.location_detail),
      escapeCsv(n.observation_text),
      escapeCsv(n.interpretation_text),
      escapeCsv(n.followup_text),
      escapeCsv(n.tags.join(', ')),
    ].join(',')
  );

  const csvContent = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-data.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportBibliographyToBibtex(
  projectTitle: string,
  entries: BibliographyEntry[]
): void {
  const bibContent = entries.map((e) => e.bibtex).join('\n\n');
  const blob = new Blob([bibContent], {
    type: 'application/x-bibtex;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${projectTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-bibliography.bib`;
  a.click();
  URL.revokeObjectURL(url);
}
