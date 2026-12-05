import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Lock,
  Mic,
  Square,
  Trash2,
  EyeOff,
  Eye,
  Clock,
  MapPin,
  Tag,
  Volume2,
  FileText,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Upload,
  Image as ImageIcon,
  FileUp,
  Link2,
  BookOpen,
} from 'lucide-react';
import type {
  FieldNote,
  MediaAttachment,
  NoteCell,
  NoteCellType,
  ResearcherProfile,
} from '../types/fieldnotes';
import {
  clearEmergencyDraft,
  db,
  notifyWorkspaceChange,
  readEmergencyDraft,
  writeEmergencyDraft,
} from '../db/localDb';
import { importEthnographicFile } from '../utils/documentImporter';

export interface RelatedNoteRef {
  id: string;
  title: string;
  relationLabel: string;
}

interface FieldnoteEditorProps {
  note: FieldNote;
  attachments: MediaAttachment[];
  relatedNotes: RelatedNoteRef[];
  currentUser: ResearcherProfile;
  isPersonalArchive?: boolean;
  onNoteUpdated: () => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onNavigateToRelatedNote?: (noteId: string) => void;
  onBackToMobileList?: () => void;
}

/**
 * Hydrates modular Colab-style cells from a FieldNote (backwards compatible with legacy/seeded notes).
 */
function hydrateCellsFromNote(
  note: FieldNote,
  attachments: MediaAttachment[]
): NoteCell[] {
  if (note.cells && note.cells.length > 0) {
    return note.cells;
  }

  const cells: NoteCell[] = [];
  const audioAtts = attachments.filter((a) => a.attachment_type === 'audio');
  const imageAtts = attachments.filter((a) => a.attachment_type === 'image');

  const combinedText = [
    note.observation_text?.trim(),
    note.interpretation_text?.trim(),
    note.followup_text?.trim() ? `Tindak Lanjut:\n${note.followup_text.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  // If seeded note has image attachments (e.g., spatial sketch), turn them into Ruang cells
  imageAtts.forEach((img, idx) => {
    cells.push({
      id: `cell_ruang_seed_${idx}_${img.id}`,
      type: 'ruang',
      image_data_url: img.data_url,
      image_file_name: img.file_name,
      space_label: img.caption || img.file_name,
      content: idx === 0 && audioAtts.length === 0 ? combinedText : '',
    });
  });

  // If seeded note has audio attachments, turn them into Wwc cells
  audioAtts.forEach((aud, idx) => {
    cells.push({
      id: `cell_wwc_seed_${idx}_${aud.id}`,
      type: 'wawancara',
      informant_name: note.informant_name || '',
      informant_role: '',
      is_anonymized: note.is_anonymized,
      audio_data_url: aud.data_url,
      audio_file_name: aud.file_name,
      audio_mime_type: aud.mime_type,
      audio_duration_seconds: aud.duration_seconds,
      content: aud.transcription_text || '',
    });
  });

  // Main text or interview prose cell
  if (cells.length === 0) {
    if (note.note_type === 'wawancara' && note.informant_name) {
      cells.push({
        id: `cell_init_wwc_${note.id}`,
        type: 'wawancara',
        informant_name: note.informant_name,
        informant_role: '',
        is_anonymized: note.is_anonymized,
        content: combinedText,
      });
    } else {
      cells.push({
        id: `cell_init_txt_${note.id}`,
        type: 'text',
        content: combinedText,
      });
    }
  } else if (combinedText && !cells.some((c) => c.content === combinedText)) {
    cells.unshift({
      id: `cell_init_txt_${note.id}`,
      type: 'text',
      content: combinedText,
    });
  }

  return cells;
}

/**
 * Projects modular cells into a plain text summary for Search, Graph, Export, & AI compatibility.
 */
function projectCellsToPlainText(cells: NoteCell[]): string {
  return cells
    .map((c) => {
      if (c.type === 'wawancara') {
        const who = c.is_anonymized
          ? 'Informan Anonim'
          : [c.informant_name, c.informant_role].filter(Boolean).join(' — ');
        return [who ? `[Wwc: ${who}]` : '', c.content].filter(Boolean).join('\n');
      }
      if (c.type === 'ruang') {
        return [c.space_label ? `[Ruang: ${c.space_label}]` : '', c.content]
          .filter(Boolean)
          .join('\n');
      }
      return c.content;
    })
    .filter(Boolean)
    .join('\n\n');
}

export const FieldnoteEditor: React.FC<FieldnoteEditorProps> = ({
  note,
  attachments,
  relatedNotes,
  currentUser,
  isPersonalArchive,
  onNoteUpdated,
  onDeleteNote,
  onNavigateToRelatedNote,
  onBackToMobileList,
}) => {
  const isEditable = note.author_id === currentUser.id && !isPersonalArchive;

  const [title, setTitle] = useState(note.title);
  const [locationDetail, setLocationDetail] = useState(note.location_detail);
  const [observedAt, setObservedAt] = useState(note.observed_at);
  const [cells, setCells] = useState<NoteCell[]>(() =>
    hydrateCellsFromNote(note, attachments)
  );
  const [footnotesTheory, setFootnotesTheory] = useState(
    note.footnotes_theory || ''
  );
  const [tags, setTags] = useState<string[]>(note.tags);
  const [tagInput, setTagInput] = useState('');

  const [showMobileMeta, setShowMobileMeta] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'restored'>('saved');
  const [lastSavedClock, setLastSavedClock] = useState<string>(
    new Date(note.updated_at).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    })
  );

  // Per-cell recording state for Wwc cells
  const [recordingCellId, setRecordingCellId] = useState<string | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveSpeechText, setLiveSpeechText] = useState('');
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const recordingStartTimeRef = useRef<number>(0);
  const speechRecRef = useRef<any>(null);
  const recognizedSpeechRef = useRef<string>('');
  const docImportInputRef = useRef<HTMLInputElement | null>(null);

  // Sync local state when switching to a different note.id
  useEffect(() => {
    const emergency = readEmergencyDraft(note.id);
    if (
      emergency &&
      isEditable &&
      new Date(emergency.saved_at).getTime() > new Date(note.updated_at).getTime()
    ) {
      setTitle(emergency.title);
      setLocationDetail(emergency.location_detail);
      setObservedAt(emergency.observed_at);
      setTags(emergency.tags);
      if (emergency.cells && emergency.cells.length > 0) {
        setCells(emergency.cells);
      } else {
        setCells(hydrateCellsFromNote(note, attachments));
      }
      setFootnotesTheory(emergency.footnotes_theory || note.footnotes_theory || '');
      setSaveState('restored');
    } else {
      setTitle(note.title);
      setLocationDetail(note.location_detail);
      setObservedAt(note.observed_at);
      setCells(hydrateCellsFromNote(note, attachments));
      setFootnotesTheory(note.footnotes_theory || '');
      setTags(note.tags);
      setSaveState('saved');
    }
    setNoticeBanner(null);
  }, [note.id]);

  // Browser beforeunload guard
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saveState === 'saving') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [saveState]);

  // 300ms Debounced Auto-Save to IndexedDB + Synchronous Emergency Buffer
  useEffect(() => {
    if (!isEditable) return;

    const nowIso = new Date().toISOString();
    const plainProjection = projectCellsToPlainText(cells);
    const primaryWwc = cells.find((c) => c.type === 'wawancara');
    const derivedNoteType = cells.some((c) => c.type === 'wawancara')
      ? 'wawancara'
      : cells.some((c) => c.type === 'ruang')
      ? 'artefak'
      : 'observasi';

    writeEmergencyDraft({
      note_id: note.id,
      project_id: note.project_id,
      title,
      observation_text: plainProjection,
      interpretation_text: '',
      followup_text: '',
      cells,
      footnotes_theory: footnotesTheory,
      informant_name: primaryWwc?.informant_name || note.informant_name,
      location_detail: locationDetail,
      observed_at: observedAt,
      tags,
      saved_at: nowIso,
    });

    setSaveState('saving');

    const timer = window.setTimeout(async () => {
      await db.notes.update(note.id, {
        title: title.trim() || 'Tanpa Judul',
        note_type: derivedNoteType,
        informant_name: primaryWwc?.informant_name || note.informant_name,
        is_anonymized: primaryWwc?.is_anonymized ?? note.is_anonymized,
        location_detail: locationDetail,
        observed_at: observedAt,
        observation_text: plainProjection,
        cells,
        footnotes_theory: footnotesTheory,
        tags,
        updated_at: nowIso,
      });

      clearEmergencyDraft(note.id);
      setSaveState('saved');
      setLastSavedClock(
        new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
      notifyWorkspaceChange('NOTE_AUTOSAVED', note.project_id);
      await onNoteUpdated();
    }, 300);

    return () => window.clearTimeout(timer);
  }, [
    isEditable,
    note.id,
    note.project_id,
    title,
    locationDetail,
    observedAt,
    cells,
    footnotesTheory,
    tags,
  ]);

  // ==========================================================================
  // GOOGLE COLAB-STYLE CELL OPERATIONS (+ Teks, + Wwc, + Ruang)
  // ==========================================================================
  const handleAddCell = (type: NoteCellType, afterIndex?: number) => {
    if (!isEditable) return;
    const newCell: NoteCell = {
      id: `cell_${type}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      content: '',
      ...(type === 'wawancara'
        ? { informant_name: '', informant_role: '', is_anonymized: false }
        : {}),
      ...(type === 'ruang' ? { space_label: '' } : {}),
    };

    setCells((prev) => {
      if (afterIndex === undefined || afterIndex < 0 || afterIndex >= prev.length) {
        return [...prev, newCell];
      }
      const next = [...prev];
      next.splice(afterIndex + 1, 0, newCell);
      return next;
    });
  };

  const handleUpdateCell = (cellId: string, patch: Partial<NoteCell>) => {
    if (!isEditable) return;
    setCells((prev) =>
      prev.map((c) => (c.id === cellId ? { ...c, ...patch } : c))
    );
  };

  const handleMoveCell = (index: number, direction: -1 | 1) => {
    if (!isEditable) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= cells.length) return;
    setCells((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  const handleDeleteCell = (cellId: string) => {
    if (!isEditable) return;
    setCells((prev) => {
      const remaining = prev.filter((c) => c.id !== cellId);
      if (remaining.length === 0) {
        return [
          {
            id: `cell_text_${Date.now()}`,
            type: 'text',
            content: '',
          },
        ];
      }
      return remaining;
    });
  };

  // Import existing .docx / .md / .txt into a new Teks cell
  const handleImportDocToCell = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isEditable) return;
    try {
      const imported = await importEthnographicFile(file, locationDetail);
      if (!title.trim() || title.startsWith('Catatan')) {
        setTitle(imported.title);
      }
      if (imported.location_detail) setLocationDetail(imported.location_detail);
      const importedContent = [
        imported.observation_text,
        imported.interpretation_text,
        imported.followup_text,
      ]
        .filter(Boolean)
        .join('\n\n');

      const newCell: NoteCell = {
        id: `cell_imp_${Date.now()}`,
        type: 'text',
        content: importedContent,
      };
      setCells((prev) => {
        if (prev.length === 1 && !prev[0].content.trim() && prev[0].type === 'text') {
          return [newCell];
        }
        return [...prev, newCell];
      });
      setTags((prev) => Array.from(new Set([...prev, ...imported.tags])));
      setNoticeBanner(`"${file.name}" diimpor ke sel Teks.`);
    } catch (err: any) {
      setNoticeBanner(err?.message || 'Gagal membaca file dokumen.');
    } finally {
      e.target.value = '';
    }
  };

  // Upload VN Audio directly into a specific Wwc cell
  const handleCellAudioUpload = (
    cellId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      const durationSec = await new Promise<number>((resolve) => {
        const tmp = document.createElement('audio');
        tmp.preload = 'metadata';
        tmp.onloadedmetadata = () =>
          resolve(Number.isFinite(tmp.duration) ? Math.round(tmp.duration) : 0);
        tmp.onerror = () => resolve(0);
        tmp.src = dataUrl;
      });
      handleUpdateCell(cellId, {
        audio_data_url: dataUrl,
        audio_file_name: file.name,
        audio_mime_type: file.type || 'audio/mp4',
        audio_duration_seconds: durationSec,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Upload Image / Sketch directly into a specific Ruang cell
  const handleCellImageUpload = (
    cellId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      handleUpdateCell(cellId, {
        image_data_url: reader.result as string,
        image_file_name: file.name,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Real Microphone Recording pinned directly into a Wwc cell
  const getSupportedAudioMime = (): string => {
    if (typeof MediaRecorder === 'undefined') return '';
    for (const m of [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
      'audio/wav',
    ]) {
      if (MediaRecorder.isTypeSupported(m)) return m;
    }
    return '';
  };

  const handleStartCellRecording = async (cellId: string) => {
    setNoticeBanner(null);
    setRecordingSeconds(0);
    setLiveSpeechText('');
    recognizedSpeechRef.current = '';

    if (!navigator.mediaDevices?.getUserMedia) {
      setNoticeBanner(
        'Akses mikrofon langsung memerlukan localhost/HTTPS. Gunakan tombol Upload VN di sel Wwc ini.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const supportedMime = getSupportedAudioMime();
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recordingStartTimeRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (speechRecRef.current) {
          try {
            speechRecRef.current.stop();
          } catch {
            // ignore
          }
          speechRecRef.current = null;
        }
        const elapsed = Math.max(
          1,
          Math.round((Date.now() - recordingStartTimeRef.current) / 1000)
        );
        const actualMime = recorder.mimeType || supportedMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: actualMime });
        if (blob.size === 0) return;

        const ext = actualMime.includes('mp4')
          ? 'm4a'
          : actualMime.includes('ogg')
          ? 'ogg'
          : 'webm';
        const reader = new FileReader();
        reader.onloadend = () => {
          const spoken = recognizedSpeechRef.current.trim();
          setCells((prev) =>
            prev.map((c) => {
              if (c.id !== cellId) return c;
              return {
                ...c,
                audio_data_url: reader.result as string,
                audio_file_name: `VN-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.${ext}`,
                audio_mime_type: actualMime,
                audio_duration_seconds: elapsed,
                content: spoken
                  ? c.content.trim()
                    ? `${c.content.trim()}\n\n"${spoken}"`
                    : `"${spoken}"`
                  : c.content,
              };
            })
          );
        };
        reader.readAsDataURL(blob);
      };

      const SpeechRec =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.lang = 'id-ID';
          rec.continuous = true;
          rec.interimResults = true;
          rec.onresult = (ev: any) => {
            let txt = '';
            for (let i = 0; i < ev.results.length; i++) {
              txt += ev.results[i][0].transcript + ' ';
            }
            recognizedSpeechRef.current = txt.trim();
            setLiveSpeechText(txt.trim());
          };
          rec.start();
          speechRecRef.current = rec;
        } catch {
          // optional
        }
      }

      mediaRecorderRef.current = recorder;
      recorder.start(200);
      setRecordingCellId(cellId);
      timerIntervalRef.current = window.setInterval(() => {
        setRecordingSeconds(
          Math.max(1, Math.round((Date.now() - recordingStartTimeRef.current) / 1000))
        );
      }, 500);
    } catch {
      setNoticeBanner(
        'Izin mikrofon ditolak. Silakan gunakan tombol Upload VN di dalam sel wawancara.'
      );
    }
  };

  const handleStopCellRecording = () => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    setRecordingCellId(null);
    setLiveSpeechText('');
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current = null;
    }
  };

  const handleAddTag = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      const cleaned = tagInput
        .trim()
        .toLowerCase()
        .replace(/^#/, '')
        .replace(/\s+/g, '-');
      if (cleaned && !tags.includes(cleaned)) {
        setTags([...tags, cleaned]);
      }
      setTagInput('');
    }
  };

  const handleRemoveTag = (t: string) => {
    if (!isEditable) return;
    setTags(tags.filter((x) => x !== t));
  };

  // Footer Statistics
  const totalWords = cells.reduce(
    (sum, c) => sum + c.content.split(/\s+/).filter(Boolean).length,
    0
  );
  const textCount = cells.filter((c) => c.type === 'text').length;
  const wwcCount = cells.filter((c) => c.type === 'wawancara').length;
  const ruangCount = cells.filter((c) => c.type === 'ruang').length;

  return (
    <div className="notebook-paper border border-[#DCD5C7] rounded-lg shadow-xs overflow-hidden flex flex-col">
      {/* ================================================================== */}
      {/* TOP BAR: AUTHOR + READ-ONLY STATUS + IMPORT DOC + DELETE           */}
      {/* ================================================================== */}
      <div className="px-3.5 sm:px-5 py-2.5 bg-[#F4F1EA] border-b border-[#DCD5C7] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {onBackToMobileList && (
            <button
              type="button"
              onClick={onBackToMobileList}
              className="lg:hidden mr-1 px-2.5 py-1 rounded bg-[#FAF8F3] border border-[#DCD5C7] text-xs font-semibold text-[#221F1B] flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Daftar
            </button>
          )}
          <span
            className="w-5 h-5 rounded-full text-[10px] font-ethno-mono font-semibold text-white flex items-center justify-center shrink-0"
            style={{ backgroundColor: note.author_color }}
          >
            {note.author_initials}
          </span>
          <span className="text-xs font-medium text-[#221F1B] truncate max-w-[140px] sm:max-w-none">
            {note.author_name}
          </span>
          {!isEditable && (
            <span className="px-2 py-0.5 rounded bg-[#EAE5D9] text-[#3D3831] text-[11px] font-medium flex items-center gap-1">
              <Lock className="w-3 h-3" /> Hanya Baca
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isEditable && (
            <>
              <input
                ref={docImportInputRef}
                type="file"
                accept=".docx,.md,.markdown,.txt"
                onChange={handleImportDocToCell}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => docImportInputRef.current?.click()}
                className="px-2.5 py-1 rounded bg-[#FAF8F3] border border-[#DCD5C7] hover:bg-[#EAE5D9] text-[11px] font-medium text-[#3D3831] flex items-center gap-1 cursor-pointer"
                title="Impor file .docx, .md, atau .txt ke sel Teks"
              >
                <FileUp className="w-3 h-3 text-[#2B5B84]" />
                <span className="hidden sm:inline">Impor .docx/.md</span>
              </button>

              <button
                type="button"
                onClick={() => onDeleteNote(note.id)}
                className="p-1.5 rounded text-[#6E665B] hover:text-[#B83A3A] hover:bg-[#F9E3E3] transition cursor-pointer"
                title="Hapus catatan"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* ================================================================== */}
      {/* HEADER: TITLE + LOKASI & WAKTU (STAYS AT TOP AS REQUESTED)         */}
      {/* ================================================================== */}
      <div className="px-3.5 sm:px-6 pt-4 sm:pt-5 pb-3 space-y-3 border-b border-[#DCD5C7]/80">
        <input
          type="text"
          value={title}
          disabled={!isEditable}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Judul"
          className="w-full text-lg sm:text-2xl font-ethno-serif font-semibold text-[#221F1B] bg-transparent border-b border-transparent focus:border-[#221F1B] focus:outline-none pb-0.5"
        />

        {/* Mobile Compact 1-Line Lokasi/Waktu Toggle */}
        <div className="md:hidden">
          <button
            type="button"
            onClick={() => setShowMobileMeta((p) => !p)}
            className="w-full px-3 py-1.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-xs text-[#3D3831] flex items-center justify-between gap-2"
          >
            <span className="truncate font-ethno-mono text-[11px]">
              {locationDetail || 'Lokasi'} · {observedAt.replace('T', ' ')}
            </span>
            <span className="text-[11px] font-medium text-[#2B5B84] shrink-0">
              {showMobileMeta ? 'Tutup ▴' : 'Ubah ▾'}
            </span>
          </button>
        </div>

        <div
          className={`${
            showMobileMeta ? 'grid' : 'hidden md:grid'
          } grid-cols-1 md:grid-cols-2 gap-2 text-xs`}
        >
          <div className="flex items-center gap-1.5 bg-[#F4F1EA] px-2.5 py-1.5 rounded border border-[#DCD5C7]">
            <MapPin className="w-3.5 h-3.5 text-[#6E665B] shrink-0" />
            <input
              type="text"
              value={locationDetail}
              disabled={!isEditable}
              onChange={(e) => setLocationDetail(e.target.value)}
              placeholder="Lokasi"
              className="w-full bg-transparent text-xs text-[#221F1B] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 bg-[#F4F1EA] px-2.5 py-1.5 rounded border border-[#DCD5C7]">
            <Clock className="w-3.5 h-3.5 text-[#6E665B] shrink-0" />
            <input
              type="datetime-local"
              value={observedAt}
              disabled={!isEditable}
              onChange={(e) => setObservedAt(e.target.value)}
              className="w-full bg-transparent font-ethno-mono text-xs text-[#221F1B] focus:outline-none"
            />
          </div>
        </div>

        {/* ================================================================ */}
        {/* GOOGLE COLAB-STYLE CELL INSERTION BAR (+ Teks | + Wwc | + Ruang) */}
        {/* ================================================================ */}
        {isEditable && (
          <div data-tour="cell-toolbar" className="pt-1 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleAddCell('text')}
              className="px-3 py-1.5 rounded bg-[#FAF8F3] hover:bg-[#EAE5D9] border border-[#221F1B] text-xs font-semibold text-[#221F1B] flex items-center gap-1.5 cursor-pointer transition"
            >
              <FileText className="w-3.5 h-3.5" />
              + Teks
            </button>

            <button
              type="button"
              onClick={() => handleAddCell('wawancara')}
              className="px-3 py-1.5 rounded bg-[#E2ECF5]/70 hover:bg-[#E2ECF5] border border-[#2B5B84] text-xs font-semibold text-[#2B5B84] flex items-center gap-1.5 cursor-pointer transition"
            >
              <Mic className="w-3.5 h-3.5" />
              + Wwc
            </button>

            <button
              type="button"
              onClick={() => handleAddCell('ruang')}
              className="px-3 py-1.5 rounded bg-[#E1EFE7]/70 hover:bg-[#E1EFE7] border border-[#2F6F4E] text-xs font-semibold text-[#2F6F4E] flex items-center gap-1.5 cursor-pointer transition"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              + Ruang
            </button>
          </div>
        )}

        {noticeBanner && (
          <div className="p-2 rounded bg-[#F7ECDA] border border-[#A66E1E]/30 text-xs text-[#221F1B] flex items-center justify-between">
            <span>{noticeBanner}</span>
            <button
              type="button"
              onClick={() => setNoticeBanner(null)}
              className="text-[#6E665B] hover:text-[#221F1B] ml-2"
            >
              ✕
            </button>
          </div>
        )}
      </div>

      {/* ================================================================== */}
      {/* MODULAR COLAB CELLS STACK                                          */}
      {/* ================================================================== */}
      <div className="p-3.5 sm:p-6 space-y-4">
        {cells.map((cell, idx) => {
          const isRecThisCell = recordingCellId === cell.id;
          const borderAccent =
            cell.type === 'wawancara'
              ? 'border-l-[#2B5B84]'
              : cell.type === 'ruang'
              ? 'border-l-[#2F6F4E]'
              : 'border-l-[#221F1B]/35';

          return (
            <div
              key={cell.id}
              className={`group relative rounded-md bg-[#FAF8F3] border border-[#DCD5C7] border-l-4 ${borderAccent} transition focus-within:border-[#221F1B] shadow-2xs`}
            >
              {/* Cell Top Micro-Bar (Colab style: Type badge + Move Up/Down + Delete) */}
              <div className="px-3 py-1.5 bg-[#F4F1EA]/70 border-b border-[#DCD5C7]/80 flex items-center justify-between gap-2">
                <span className="text-[11px] font-ethno-mono font-semibold text-[#3D3831] flex items-center gap-1.5">
                  {cell.type === 'wawancara' ? (
                    <>
                      <Mic className="w-3 h-3 text-[#2B5B84]" />
                      Wawancara
                    </>
                  ) : cell.type === 'ruang' ? (
                    <>
                      <ImageIcon className="w-3 h-3 text-[#2F6F4E]" />
                      Ruang
                    </>
                  ) : (
                    <>
                      <FileText className="w-3 h-3 text-[#6E665B]" />
                      Teks
                    </>
                  )}
                </span>

                {isEditable && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveCell(idx, -1)}
                      className="p-1 rounded hover:bg-[#EAE5D9] text-[#6E665B] disabled:opacity-30 cursor-pointer"
                      title="Naikkan sel"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === cells.length - 1}
                      onClick={() => handleMoveCell(idx, 1)}
                      className="p-1 rounded hover:bg-[#EAE5D9] text-[#6E665B] disabled:opacity-30 cursor-pointer"
                      title="Turunkan sel"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCell(cell.id)}
                      className="p-1 rounded hover:bg-[#F9E3E3] text-[#6E665B] hover:text-[#B83A3A] cursor-pointer"
                      title="Hapus sel"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              {/* ---------------------------------------------------------- */}
              {/* CELL TYPE A: WAWANCARA (Wwc) — Informan + VN top, Canvas below */}
              {/* ---------------------------------------------------------- */}
              {cell.type === 'wawancara' && (
                <div className="divide-y divide-[#DCD5C7]">
                  {/* Top Section: Informant Info + Pinned Voice Note Player/Recorder */}
                  <div className="p-3 bg-[#E2ECF5]/30 space-y-2.5">
                    {/* Informant Metadata Strip */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
                      <div className="sm:col-span-6 flex items-center gap-1.5 bg-[#FAF8F3] px-2.5 py-1.5 rounded border border-[#DCD5C7]">
                        <input
                          type="text"
                          value={cell.informant_name || ''}
                          disabled={!isEditable}
                          onChange={(e) =>
                            handleUpdateCell(cell.id, {
                              informant_name: e.target.value,
                            })
                          }
                          placeholder="Informan"
                          className="w-full bg-transparent text-xs text-[#221F1B] focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-4 flex items-center gap-1.5 bg-[#FAF8F3] px-2.5 py-1.5 rounded border border-[#DCD5C7]">
                        <input
                          type="text"
                          value={cell.informant_role || ''}
                          disabled={!isEditable}
                          onChange={(e) =>
                            handleUpdateCell(cell.id, {
                              informant_role: e.target.value,
                            })
                          }
                          placeholder="Peran"
                          className="w-full bg-transparent text-xs text-[#221F1B] focus:outline-none"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={!isEditable}
                        onClick={() =>
                          handleUpdateCell(cell.id, {
                            is_anonymized: !cell.is_anonymized,
                          })
                        }
                        className={`sm:col-span-2 px-2 py-1.5 rounded text-xs font-medium flex items-center justify-center gap-1 border cursor-pointer ${
                          cell.is_anonymized
                            ? 'bg-[#221F1B] text-[#FAF8F3] border-[#221F1B]'
                            : 'bg-[#FAF8F3] text-[#3D3831] border-[#DCD5C7] hover:bg-[#EAE5D9]'
                        }`}
                        title="Samarkan identitas informan"
                      >
                        {cell.is_anonymized ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" /> Anonim
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" /> Terbuka
                          </>
                        )}
                      </button>
                    </div>

                    {/* Pinned Voice Note Bar (Listen while typing directly below!) */}
                    <div className="flex flex-wrap items-center gap-2">
                      {cell.audio_data_url ? (
                        <div className="w-full flex items-center gap-2 bg-[#FAF8F3] p-2 rounded border border-[#DCD5C7]">
                          <Volume2 className="w-4 h-4 text-[#2B5B84] shrink-0" />
                          <audio
                            src={cell.audio_data_url}
                            controls
                            className="w-full h-8"
                          />
                          {isEditable && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCell(cell.id, {
                                  audio_data_url: undefined,
                                  audio_file_name: undefined,
                                  audio_duration_seconds: undefined,
                                })
                              }
                              className="p-1 text-[#6E665B] hover:text-[#B83A3A]"
                              title="Hapus VN"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        isEditable && (
                          <div className="flex flex-wrap items-center gap-2 w-full">
                            {!isRecThisCell ? (
                              <button
                                type="button"
                                onClick={() => handleStartCellRecording(cell.id)}
                                className="px-3 py-1.5 rounded bg-[#FAF8F3] border border-[#2B5B84] text-[#2B5B84] hover:bg-[#E2ECF5] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                              >
                                <Mic className="w-3.5 h-3.5" />
                                Rekam VN
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={handleStopCellRecording}
                                className="px-3 py-1.5 rounded bg-[#B83A3A] text-white text-xs font-semibold flex items-center gap-1.5 animate-pulse cursor-pointer"
                              >
                                <Square className="w-3.5 h-3.5" />
                                Stop ({recordingSeconds}s)
                              </button>
                            )}

                            <label className="px-3 py-1.5 rounded bg-[#FAF8F3] border border-[#DCD5C7] hover:bg-[#EAE5D9] text-xs font-medium text-[#221F1B] flex items-center gap-1.5 cursor-pointer">
                              <Upload className="w-3.5 h-3.5 text-[#2F6F4E]" />
                              Upload VN
                              <input
                                type="file"
                                accept="audio/*,.m4a,.mp3,.wav,.ogg,.webm"
                                onChange={(e) => handleCellAudioUpload(cell.id, e)}
                                className="hidden"
                              />
                            </label>

                            {isRecThisCell && liveSpeechText && (
                              <span className="text-xs text-[#3D3831] italic truncate">
                                "{liveSpeechText}"
                              </span>
                            )}
                          </div>
                        )
                      )}
                    </div>
                  </div>

                  {/* Bottom Section: Simultaneous Writing Canvas while listening to VN */}
                  <textarea
                    rows={6}
                    value={cell.content}
                    disabled={!isEditable}
                    onChange={(e) =>
                      handleUpdateCell(cell.id, { content: e.target.value })
                    }
                    placeholder="Catatan wawancara..."
                    className="w-full p-3.5 sm:p-4 bg-transparent font-ethno-serif text-base text-[#221F1B] leading-relaxed focus:outline-none resize-y"
                  />
                </div>
              )}

              {/* ---------------------------------------------------------- */}
              {/* CELL TYPE B: RUANG — Upload Gambar + Konteks + Canvas Penjelasan */}
              {/* ---------------------------------------------------------- */}
              {cell.type === 'ruang' && (
                <div className="divide-y divide-[#DCD5C7]">
                  <div className="p-3 bg-[#E1EFE7]/30 space-y-2.5">
                    {cell.image_data_url ? (
                      <div className="relative">
                        <img
                          src={cell.image_data_url}
                          alt={cell.space_label || cell.image_file_name || 'Ruang'}
                          className="w-full max-h-72 object-contain rounded border border-[#DCD5C7] bg-[#FAF8F3]"
                        />
                        {isEditable && (
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateCell(cell.id, {
                                image_data_url: undefined,
                                image_file_name: undefined,
                              })
                            }
                            className="absolute top-2 right-2 p-1.5 rounded bg-[#FAF8F3]/90 border border-[#DCD5C7] text-[#6E665B] hover:text-[#B83A3A] cursor-pointer"
                            title="Hapus gambar"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ) : (
                      isEditable && (
                        <label className="w-full py-5 px-4 rounded border border-dashed border-[#2F6F4E] bg-[#FAF8F3] hover:bg-[#E1EFE7]/40 text-xs font-medium text-[#2F6F4E] flex items-center justify-center gap-2 cursor-pointer transition">
                          <Upload className="w-4 h-4" />
                          <span>Upload Gambar / Sketsa Ruang</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleCellImageUpload(cell.id, e)}
                            className="hidden"
                          />
                        </label>
                      )
                    )}

                    <input
                      type="text"
                      value={cell.space_label || ''}
                      disabled={!isEditable}
                      onChange={(e) =>
                        handleUpdateCell(cell.id, { space_label: e.target.value })
                      }
                      placeholder="Konteks ruang"
                      className="w-full px-3 py-1.5 rounded bg-[#FAF8F3] border border-[#DCD5C7] text-xs font-medium text-[#221F1B] focus:border-[#2F6F4E] focus:outline-none"
                    />
                  </div>

                  <textarea
                    rows={5}
                    value={cell.content}
                    disabled={!isEditable}
                    onChange={(e) =>
                      handleUpdateCell(cell.id, { content: e.target.value })
                    }
                    placeholder="Catatan ruang..."
                    className="w-full p-3.5 sm:p-4 bg-transparent font-ethno-serif text-base text-[#221F1B] leading-relaxed focus:outline-none resize-y"
                  />
                </div>
              )}

              {/* ---------------------------------------------------------- */}
              {/* CELL TYPE C: TEKS — Pure Blank Prose Canvas                 */}
              {/* ---------------------------------------------------------- */}
              {cell.type === 'text' && (
                <textarea
                  rows={8}
                  value={cell.content}
                  disabled={!isEditable}
                  onChange={(e) =>
                    handleUpdateCell(cell.id, { content: e.target.value })
                  }
                  placeholder="Tulis catatan..."
                  className="w-full p-3.5 sm:p-4 bg-transparent font-ethno-serif text-base text-[#221F1B] leading-relaxed focus:outline-none resize-y"
                />
              )}
            </div>
          );
        })}

        {/* Bottom Colab Quick-Add Divider */}
        {isEditable && (
          <div className="flex items-center justify-center gap-2 pt-1">
            <div className="h-px bg-[#DCD5C7] flex-1" />
            <button
              type="button"
              onClick={() => handleAddCell('text')}
              className="px-2.5 py-1 rounded text-[11px] font-medium bg-[#F4F1EA] hover:bg-[#EAE5D9] border border-[#DCD5C7] text-[#3D3831] cursor-pointer"
            >
              + Teks
            </button>
            <button
              type="button"
              onClick={() => handleAddCell('wawancara')}
              className="px-2.5 py-1 rounded text-[11px] font-medium bg-[#F4F1EA] hover:bg-[#E2ECF5] border border-[#DCD5C7] text-[#2B5B84] cursor-pointer"
            >
              + Wwc
            </button>
            <button
              type="button"
              onClick={() => handleAddCell('ruang')}
              className="px-2.5 py-1 rounded text-[11px] font-medium bg-[#F4F1EA] hover:bg-[#E1EFE7] border border-[#DCD5C7] text-[#2F6F4E] cursor-pointer"
            >
              + Ruang
            </button>
            <div className="h-px bg-[#DCD5C7] flex-1" />
          </div>
        )}
      </div>

      {/* ================================================================== */}
      {/* NOTE FOOTER:                                                       */}
      {/* 1. Catatan Kaki / Sumber Teori                                     */}
      {/* 2. Tags & Catatan Terkait (Related / Backlinks ala Zotero)         */}
      {/* 3. Status Bar (Kata / Sel / Auto-Save)                             */}
      {/* ================================================================== */}
      <footer data-tour="note-footer" className="bg-[#F4F1EA] border-t border-[#DCD5C7] divide-y divide-[#DCD5C7]">
        {/* 1. Catatan Kaki & Sumber Teori */}
        <div className="px-4 sm:px-6 py-3 space-y-1.5">
          <label className="text-[11px] font-semibold text-[#3D3831] flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[#C85A32]" />
            Catatan Kaki / Sumber Teori
          </label>
          <textarea
            rows={2}
            value={footnotesTheory}
            disabled={!isEditable}
            onChange={(e) => setFootnotesTheory(e.target.value)}
            placeholder="Catatan kaki atau rujukan teori..."
            className="w-full p-2.5 rounded bg-[#FAF8F3] border border-[#DCD5C7] focus:border-[#221F1B] focus:outline-none font-ethno-serif text-xs text-[#221F1B]"
          />
        </div>

        {/* 2. Tags & Catatan Terkait (Backlinks / Related) */}
        <div className="px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 text-[#6E665B]" />
            {tags.map((t) => (
              <span
                key={t}
                className="px-2 py-0.5 rounded bg-[#EAE5D9] text-[#221F1B] text-[11px] font-ethno-mono flex items-center gap-1"
              >
                #{t}
                {isEditable && (
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(t)}
                    className="text-[#6E665B] hover:text-[#B83A3A]"
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
            {isEditable && (
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleAddTag}
                placeholder="+ Tag"
                className="px-2 py-0.5 text-xs bg-transparent border-b border-[#DCD5C7] focus:border-[#221F1B] focus:outline-none font-ethno-mono w-20"
              />
            )}
          </div>

          {relatedNotes.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-[#6E665B] flex items-center gap-1">
                <Link2 className="w-3 h-3 text-[#C85A32]" />
                Terkait:
              </span>
              {relatedNotes.slice(0, 3).map((rn) => (
                <button
                  key={rn.id}
                  type="button"
                  onClick={() => onNavigateToRelatedNote?.(rn.id)}
                  className="px-2 py-0.5 rounded bg-[#FAF8F3] border border-[#DCD5C7] hover:border-[#221F1B] text-[#221F1B] truncate max-w-[160px] cursor-pointer"
                  title={`${rn.title} (${rn.relationLabel})`}
                >
                  {rn.title}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 3. Monospace Status Bar */}
        <div className="px-4 sm:px-6 py-2 bg-[#EAE5D9]/60 flex flex-wrap items-center justify-between gap-2 text-[11px] font-ethno-mono text-[#6E665B]">
          <div className="flex flex-wrap items-center gap-2">
            <span>{totalWords} kata</span>
            <span>·</span>
            <span>
              {cells.length} sel ({textCount} Teks, {wwcCount} Wwc, {ruangCount} Ruang)
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <ShieldCheck
              className={`w-3.5 h-3.5 ${
                saveState === 'saving' ? 'text-[#A66E1E]' : 'text-[#2F6F4E]'
              }`}
            />
            <span>
              {saveState === 'saving'
                ? 'Menyimpan...'
                : `Tersimpan · ${lastSavedClock}`}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};
