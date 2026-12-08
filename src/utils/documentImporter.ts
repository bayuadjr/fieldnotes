import type { FieldNote, NoteType } from '../types/fieldnotes';

export interface ImportedEthnographicDoc {
  title: string;
  note_type: NoteType;
  informant_name: string;
  location_detail: string;
  observed_at: string;
  observation_text: string;
  interpretation_text: string;
  followup_text: string;
  tags: string[];
  field_insight?: FieldNote['field_insight'];
  source_file_name: string;
}

export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB raw upload cap
export const MAX_DOCX_UNCOMPRESSED_BYTES = 20 * 1024 * 1024; // 20 MB decompressed XML cap (zip-bomb guard)

/**
 * Extracts plain text paragraphs from a .docx (Office Open XML ZIP archive)
 * using the browser's built-in DecompressionStream API (100% offline, zero external deps).
 */
async function extractTextFromDocxBuffer(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Locate entries in the ZIP local file headers (signature 0x04034b50)
  let offset = 0;
  while (offset + 30 < bytes.length) {
    const signature = view.getUint32(offset, true);
    if (signature !== 0x04034b50) {
      offset++;
      continue;
    }

    const compressionMethod = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const fileNameLength = view.getUint16(offset + 26, true);
    const extraFieldLength = view.getUint16(offset + 28, true);

    const fileNameBytes = bytes.slice(offset + 30, offset + 30 + fileNameLength);
    const fileName = new TextDecoder('utf-8').decode(fileNameBytes);

    const dataStart = offset + 30 + fileNameLength + extraFieldLength;

    if (fileName === 'word/document.xml') {
      let xmlString = '';
      if (compressionMethod === 0) {
        if (compressedSize > MAX_DOCX_UNCOMPRESSED_BYTES) {
          throw new Error(
            'Berkas .docx melebihi batas aman ukuran isi dokumen (maks. 20 MB).'
          );
        }
        // Uncompressed stored entry
        const rawSlice = bytes.slice(dataStart, dataStart + compressedSize);
        xmlString = new TextDecoder('utf-8').decode(rawSlice);
      } else if (compressionMethod === 8 && typeof DecompressionStream !== 'undefined') {
        // Deflate-raw compressed entry
        // If compressedSize is 0 (data descriptor bit 3 set), find next PK signature
        let endOffset = dataStart + compressedSize;
        if (compressedSize === 0) {
          endOffset = bytes.length;
          for (let k = dataStart; k < bytes.length - 4; k++) {
            if (
              bytes[k] === 0x50 &&
              bytes[k + 1] === 0x4b &&
              (bytes[k + 2] === 0x01 || bytes[k + 2] === 0x03 || bytes[k + 2] === 0x07)
            ) {
              endOffset = k;
              break;
            }
          }
        }
        const compressedSlice = bytes.slice(dataStart, endOffset);
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(compressedSlice).catch(() => {});
        writer.close().catch(() => {});

        const reader = ds.readable.getReader();
        const chunks: Uint8Array[] = [];
        let totalLen = 0;
        let exceededLimit = false;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              totalLen += value.length;
              if (totalLen > MAX_DOCX_UNCOMPRESSED_BYTES) {
                exceededLimit = true;
                await reader.cancel().catch(() => {});
                break;
              }
              chunks.push(value);
            }
          }
        } catch {
          // Stream may end early if descriptor trailing bytes exist; chunks already decoded are valid
        }
        if (exceededLimit) {
          throw new Error(
            'Berkas .docx melebihi batas aman dekompresi (maks. 20 MB) dan dibatalkan demi keamanan.'
          );
        }
        const merged = new Uint8Array(totalLen);
        let pos = 0;
        for (const c of chunks) {
          merged.set(c, pos);
          pos += c.length;
        }
        xmlString = new TextDecoder('utf-8').decode(merged);
      }

      if (xmlString) {
        return parseWordDocumentXml(xmlString);
      }
    }

    offset = dataStart + Math.max(1, compressedSize);
  }

  throw new Error(
    'Tidak dapat membaca struktur word/document.xml dari berkas .docx ini.'
  );
}

/**
 * Converts WordprocessingML (word/document.xml) into clean readable paragraphs and headings.
 */
function parseWordDocumentXml(xml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'application/xml');
  const paragraphs = Array.from(doc.getElementsByTagName('w:p'));

  if (paragraphs.length === 0) {
    // Fallback regex extraction if namespace prefixes differ
    return xml
      .replace(/<\/w:p>/g, '\n\n')
      .replace(/<w:tab\/>/g, '\t')
      .replace(/<w:br[^/>]*\/>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  const lines: string[] = [];
  for (const p of paragraphs) {
    const styleEl = p.getElementsByTagName('w:pStyle')[0];
    const styleVal = styleEl?.getAttribute('w:val') || '';

    const textNodes = Array.from(p.getElementsByTagName('w:t'));
    const rowText = textNodes.map((t) => t.textContent || '').join('').trim();
    if (!rowText) continue;

    if (/^Heading1|Title/i.test(styleVal)) {
      lines.push(`# ${rowText}`);
    } else if (/^Heading2|Subtitle/i.test(styleVal)) {
      lines.push(`## ${rowText}`);
    } else if (/^Heading3/i.test(styleVal)) {
      lines.push(`### ${rowText}`);
    } else {
      lines.push(rowText);
    }
  }

  return lines.join('\n\n').trim();
}

/**
 * Smartly parses raw ethnographic text (from Google Docs .docx, Obsidian .md, or .txt)
 * into structured Fieldnotes sections (Observation Emik, Interpretation Etik, Follow-up, Metadata, Tags).
 */
export function parseEthnographicTextIntoStructure(
  rawText: string,
  fileName: string,
  defaultLocation = 'Lokasi Situs Turlap'
): ImportedEthnographicDoc {
  const cleanFileName = fileName.replace(/\.(docx|md|markdown|txt|doc)$/i, '').trim();
  let workingText = rawText.replace(/\r\n/g, '\n').trim();

  let title = cleanFileName || 'Catatan Etnografi Terimpor';
  let noteType: NoteType = 'observasi';
  let informantName = '';
  let locationDetail = defaultLocation;
  const observedAt = new Date().toISOString().slice(0, 16);
  const tags = new Set<string>(['impor-dokumen']);

  // 1. Extract YAML frontmatter if present (.md from Obsidian/Notion)
  const yamlMatch = workingText.match(/^---\n([\s\S]*?)\n---\n*/);
  if (yamlMatch) {
    const yamlBody = yamlMatch[1];
    workingText = workingText.slice(yamlMatch[0].length).trim();

    const titleMatch = yamlBody.match(/^(?:title|judul)\s*:\s*["']?(.+?)["']?$/im);
    if (titleMatch) title = titleMatch[1].trim();

    const locMatch = yamlBody.match(/^(?:location|lokasi)\s*:\s*["']?(.+?)["']?$/im);
    if (locMatch) locationDetail = locMatch[1].trim();

    const infMatch = yamlBody.match(/^(?:informant|informan|subjek)\s*:\s*["']?(.+?)["']?$/im);
    if (infMatch) informantName = infMatch[1].trim();

    const tagMatches = yamlBody.match(/#([a-zA-Z0-9_-]+)/g);
    if (tagMatches) {
      tagMatches.forEach((t) => tags.add(t.replace(/^#/, '').toLowerCase()));
    }
  }

  // 2. Extract inline metadata lines if user wrote them at top of Google Docs / Word / Obsidian
  const firstHeadingMatch = workingText.match(/^#\s+(.+)$/m);
  if (firstHeadingMatch) {
    const h1 = firstHeadingMatch[1].trim();
    // Handle Obsidian template format: "# Fieldnote: 2026-06-08 — Desa Karangkates"
    const fnMatch = h1.match(/^Fieldnote:\s*([0-9T:-]+)\s*[—-]\s*(.+)$/i);
    if (fnMatch) {
      locationDetail = fnMatch[2].trim();
    } else {
      title = h1;
    }
    workingText = workingText.replace(firstHeadingMatch[0], '').trim();
  }

  const metaPatterns: Array<{
    regex: RegExp;
    handler: (val: string) => void;
  }> = [
    {
      regex: /^(?:-\s*)?\*\*?(?:Judul|Title)\*\*?\s*:\s*(.+)$/im,
      handler: (v) => {
        if (v.trim()) title = v.trim();
      },
    },
    {
      regex: /^(?:-\s*)?\*\*?(?:Informan|Subjek|Narasumber|Informant)(?:\s*\/\s*Subjek)?\*\*?\s*:\s*(.+)$/im,
      handler: (v) => {
        if (v.trim() && v.trim() !== '-') informantName = v.trim();
      },
    },
    {
      regex: /^(?:-\s*)?\*\*?(?:Lokasi|Tempat|Titik Lokasi|Location)\*\*?\s*:\s*(.+)$/im,
      handler: (v) => {
        if (v.trim()) locationDetail = v.trim();
      },
    },
    {
      regex: /^(?:-\s*)?\*\*?(?:Tipe Catatan|Jenis Catatan|Metode)\*\*?\s*:\s*(.+)$/im,
      handler: (v) => {
        const lower = v.toLowerCase();
        if (lower.includes('wawancara') || lower.includes('interview')) {
          noteType = 'wawancara';
        } else if (lower.includes('artefak') || lower.includes('sketsa')) {
          noteType = 'artefak';
        } else if (lower.includes('insight') || lower.includes('refleksi')) {
          noteType = 'field_insight';
        }
      },
    },
  ];

  for (const mp of metaPatterns) {
    const m = workingText.match(mp.regex);
    if (m) {
      mp.handler(m[1]);
      workingText = workingText.replace(m[0], '').trim();
    }
  }

  // Extract inline #hashtags anywhere in the document
  const hashtagMatches = workingText.match(/(?:^|\s)#([a-zA-Z0-9_-]{3,28})/g);
  if (hashtagMatches) {
    hashtagMatches.forEach((h) => {
      const cleanTag = h.trim().replace(/^#/, '').toLowerCase();
      if (cleanTag) tags.add(cleanTag);
    });
  }

  // Remove remaining bullet metadata lines like "- **Peneliti (Author):** ..."
  workingText = workingText
    .replace(/^(?:-\s*)?\*\*?(?:Peneliti|Author|Tags|Tema Terverifikasi)\*\*?.*$/gim, '')
    .trim();

  // 3. Detect if document has explicit Observation / Interpretation / Follow-up sections
  let observationText = '';
  let interpretationText = '';
  let followupText = '';

  const sectionRegex =
    /(?:^|\n)(?:#{1,3}\s*|\*\*|)?\s*(?:1\.\s*)?(Observasi|Observation|Data Emik|Catatan Lapangan|Deskripsi Lapangan|Interpretasi|Interpretation|Data Etik|Analisis|Refleksi|Follow-up|Follow Up|Tindak Lanjut|Pertanyaan Lanjutan)[^\n:]*:?[*\s]*\n/gi;

  const matches = Array.from(workingText.matchAll(sectionRegex));

  if (matches.length > 0) {
    // Any text before the first heading goes to observation if non-empty
    const preamble = workingText.slice(0, matches[0].index).trim();
    if (preamble) {
      observationText = preamble;
    }

    for (let i = 0; i < matches.length; i++) {
      const sectionType = matches[i][1].toLowerCase();
      const startIdx = (matches[i].index || 0) + matches[i][0].length;
      const endIdx =
        i + 1 < matches.length ? matches[i + 1].index || workingText.length : workingText.length;
      const content = workingText.slice(startIdx, endIdx).trim();

      if (
        sectionType.includes('interp') ||
        sectionType.includes('etik') ||
        sectionType.includes('analisis') ||
        sectionType.includes('refleksi')
      ) {
        interpretationText = interpretationText
          ? `${interpretationText}\n\n${content}`
          : content;
      } else if (
        sectionType.includes('follow') ||
        sectionType.includes('tindak') ||
        sectionType.includes('pertanyaan')
      ) {
        followupText = followupText ? `${followupText}\n\n${content}` : content;
      } else {
        observationText = observationText
          ? `${observationText}\n\n${content}`
          : content;
      }
    }
  } else {
    // Freeform essay/notes from Google Docs or Word:
    // Put the first non-empty line as Title if filename was generic, and all body in Observation (Emik)
    const paragraphs = workingText
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    if (
      paragraphs.length > 1 &&
      paragraphs[0].length <= 95 &&
      !paragraphs[0].endsWith('.')
    ) {
      title = paragraphs[0].replace(/^#+\s*/, '');
      observationText = paragraphs.slice(1).join('\n\n');
    } else {
      observationText = workingText;
    }
  }

  // Auto-detect wawancara if quotes or interview keywords appear
  if (
    noteType === 'observasi' &&
    (observationText.includes('"') ||
      observationText.includes('“') ||
      /wawancara|diwawancarai|menuturkan|berkata|ujar/i.test(observationText))
  ) {
    noteType = 'wawancara';
  }

  return {
    title,
    note_type: noteType,
    informant_name: informantName,
    location_detail: locationDetail,
    observed_at: observedAt,
    observation_text: observationText.trim(),
    interpretation_text: interpretationText.trim(),
    followup_text: followupText.trim(),
    tags: Array.from(tags),
    source_file_name: fileName,
  };
}

/**
 * Main entry point: Reads a File (.docx, .md, .txt) and returns structured ethnographic fieldnote data.
 */
export async function importEthnographicFile(
  file: File,
  defaultLocation = 'Lokasi Situs Turlap'
): Promise<ImportedEthnographicDoc> {
  const lowerName = file.name.toLowerCase();

  if (file.size === 0) {
    throw new Error('Berkas kosong dan tidak memiliki teks untuk diimpor.');
  }
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error(
      `Ukuran berkas (${(file.size / (1024 * 1024)).toFixed(1)} MB) melebihi batas impor maksimal 10 MB.`
    );
  }
  if (lowerName.endsWith('.doc')) {
    throw new Error(
      'Format biner .doc lama tidak didukung. Simpan ulang dokumen sebagai .docx, .md, atau .txt terlebih dahulu.'
    );
  }

  if (lowerName.endsWith('.docx')) {
    const arrayBuffer = await file.arrayBuffer();
    const extractedText = await extractTextFromDocxBuffer(arrayBuffer);
    if (!extractedText.trim()) {
      throw new Error('Dokumen .docx tidak mengandung teks yang dapat dibaca.');
    }
    return parseEthnographicTextIntoStructure(
      extractedText,
      file.name,
      defaultLocation
    );
  }

  if (
    !lowerName.endsWith('.md') &&
    !lowerName.endsWith('.markdown') &&
    !lowerName.endsWith('.txt')
  ) {
    throw new Error(
      'Format berkas tidak didukung. Gunakan berkas .docx, .md, atau .txt.'
    );
  }

  // .md, .markdown, .txt
  const rawText = await file.text();
  if (!rawText.trim()) {
    throw new Error('Berkas teks kosong dan tidak memiliki konten untuk diimpor.');
  }
  return parseEthnographicTextIntoStructure(rawText, file.name, defaultLocation);
}
