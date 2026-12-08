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
  Compass,
  ListChecks,
  Lightbulb,
  AlertTriangle,
  Check,
  Copy,
} from 'lucide-react';
import type {
  FieldInsightEntry,
  FieldNote,
  MediaAttachment,
  NoteCell,
  NoteCellType,
  NoteType,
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

const NOTE_TYPE_OPTIONS: { value: NoteType; label: string }[] = [
  { value: 'observasi', label: 'Observasi' },
  { value: 'wawancara', label: 'Wawancara' },
  { value: 'artefak', label: 'Artefak' },
  { value: 'field_insight', label: 'Field Insight' },
];

/**
 * Hydrates modular Observation (Emik) cells strictly from `note.observation_text` & attachments.
 * NEVER merges `interpretation_text` or `followup_text` into observation cells (FN-08).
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

  const obsText = (note.observation_text || '').trim();

  // If seeded note has image attachments (e.g., spatial sketch), turn them into Ruang cells
  imageAtts.forEach((img, idx) => {
    cells.push({
      id: `cell_ruang_seed_${idx}_${img.id}`,
      type: 'ruang',
      image_data_url: img.data_url,
      image_file_name: img.file_name,
      space_label: img.caption || img.file_name,
      content: idx === 0 && audioAtts.length === 0 ? obsText : '',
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
      asr_raw_transcript:
        aud.verification_status === 'unverified' ? aud.transcription_text : undefined,
      asr_edited_transcript:
        aud.verification_status === 'verified' ? aud.transcription_text : undefined,
      asr_transcript_status: aud.transcription_text
        ? aud.verification_status === 'verified'
          ? 'edited_transcript'
          : 'raw_asr'
        : undefined,
      content: '',
    });
  });

  // Main text or interview prose cell (strictly observation_text)
  if (cells.length === 0) {
    if (note.note_type === 'wawancara' && note.informant_name) {
      cells.push({
        id: `cell_init_wwc_${note.id}`,
        type: 'wawancara',
        informant_name: note.informant_name,
        informant_role: '',
        is_anonymized: note.is_anonymized,
        content: obsText,
      });
    } else {
      cells.push({
        id: `cell_init_txt_${note.id}`,
        type: 'text',
        content: obsText,
      });
    }
  } else if (obsText && !cells.some((c) => c.content === obsText)) {
    cells.unshift({
      id: `cell_init_txt_${note.id}`,
      type: 'text',
      content: obsText,
    });
  }

  return cells;
}

/**
 * Merges media payloads from IndexedDB cells back into a restored text-only emergency draft.
 */
function mergeRestoredDraftCells(
  draftCells: NoteCell[],
  dbCells: NoteCell[]
): NoteCell[] {
  const dbMap = new Map(dbCells.map((c) => [c.id, c]));
  return draftCells.map((dc) => {
    const original = dbMap.get(dc.id);
    if (!original) return dc;
    return {
      ...dc,
      audio_data_url: dc.audio_data_url || original.audio_data_url,
      image_data_url: dc.image_data_url || original.image_data_url,
    };
  });
}

/**
 * Projects modular Observation (Emik) cells into a plain text summary for Search, Graph, Export, & AI compatibility.
 */
function projectCellsToPlainText(cells: NoteCell[]): string {
  return cells
    .map((c) => {
      if (c.type === 'wawancara') {
        const who = c.is_anonymized
          ? 'Informan Anonim'
          : [c.informant_name, c.informant_role].filter(Boolean).join(' — ');
        const transcriptBlock = c.asr_edited_transcript?.trim()
          ? `[Transkrip Diedit]: ${c.asr_edited_transcript.trim()}`
          : c.asr_raw_transcript?.trim()
          ? `[Transkrip ASR Belum Diverifikasi]: ${c.asr_raw_transcript.trim()}`
          : '';
        return [who ? `[Wwc: ${who}]` : '', c.content, transcriptBlock]
          .filter(Boolean)
          .join('\n');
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

function hasFieldInsightContent(fi?: FieldInsightEntry): boolean {
  if (!fi) return false;
  return Boolean(
    fi.who_benefits_or_burdens?.trim() ||
      fi.who_is_unheard?.trim() ||
      fi.researcher_positionality?.trim()
  );
}

interface EditorSnapshot {
  noteId: string;
  projectId: string;
  noteType: NoteType;
  title: string;
  locationDetail: string;
  observedAt: string;
  cells: NoteCell[];
  interpretationText: string;
  followupText: string;
  fieldInsight: FieldInsightEntry;
  footnotesTheory: string;
  tags: string[];
  fallbackInformantName: string;
  fallbackIsAnonymized: boolean;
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

  // Check for a newer emergency draft strictly for THIS note.id on mount
  const initialDraftRef = useRef<ReturnType<typeof readEmergencyDraft> | undefined>(
    undefined
  );
  if (initialDraftRef.current === undefined) {
    const candidate = isEditable ? readEmergencyDraft(note.id) : null;
    if (
      candidate &&
      candidate.note_id === note.id &&
      new Date(candidate.saved_at).getTime() > new Date(note.updated_at).getTime()
    ) {
      initialDraftRef.current = candidate;
    } else {
      initialDraftRef.current = null;
    }
  }
  const restoredDraft = initialDraftRef.current;

  const [noteType, setNoteType] = useState<NoteType>(
    restoredDraft?.note_type || note.note_type
  );
  const [title, setTitle] = useState(restoredDraft?.title ?? note.title);
  const [locationDetail, setLocationDetail] = useState(
    restoredDraft?.location_detail ?? note.location_detail
  );
  const [observedAt, setObservedAt] = useState(
    restoredDraft?.observed_at ?? note.observed_at
  );
  const [cells, setCells] = useState<NoteCell[]>(() => {
    const dbCells = hydrateCellsFromNote(note, attachments);
    if (restoredDraft?.cells && restoredDraft.cells.length > 0) {
      return mergeRestoredDraftCells(restoredDraft.cells, dbCells);
    }
    return dbCells;
  });
  const [interpretationText, setInterpretationText] = useState(
    restoredDraft?.interpretation_text ?? note.interpretation_text ?? ''
  );
  const [followupText, setFollowupText] = useState(
    restoredDraft?.followup_text ?? note.followup_text ?? ''
  );
  const [fieldInsight, setFieldInsight] = useState<FieldInsightEntry>(() => ({
    who_benefits_or_burdens:
      restoredDraft?.field_insight?.who_benefits_or_burdens ??
      note.field_insight?.who_benefits_or_burdens ??
      '',
    who_is_unheard:
      restoredDraft?.field_insight?.who_is_unheard ??
      note.field_insight?.who_is_unheard ??
      '',
    researcher_positionality:
      restoredDraft?.field_insight?.researcher_positionality ??
      note.field_insight?.researcher_positionality ??
      '',
  }));
  const [showFieldInsightPanel, setShowFieldInsightPanel] = useState<boolean>(
    () =>
      (restoredDraft?.note_type || note.note_type) === 'field_insight' ||
      hasFieldInsightContent(restoredDraft?.field_insight || note.field_insight)
  );
  const [footnotesTheory, setFootnotesTheory] = useState(
    restoredDraft?.footnotes_theory ?? note.footnotes_theory ?? ''
  );
  const [tags, setTags] = useState<string[]>(restoredDraft?.tags ?? note.tags);
  const [tagInput, setTagInput] = useState('');

  const [showMobileMeta, setShowMobileMeta] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [saveState, setSaveState] = useState<
    'saved' | 'saving' | 'restored' | 'error'
  >(restoredDraft ? 'restored' : 'saved');
  const [lastSavedClock, setLastSavedClock] = useState<string>(
    new Date(restoredDraft?.saved_at || note.updated_at).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    })
  );

  // Per-cell recording state for Wwc cells (FN-03)
  const [recordingCellId, setRecordingCellId] = useState<string | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveSpeechText, setLiveSpeechText] = useState('');
  // Explicit opt-in for browser SpeechRecognition (OFF by default)
  const [enableBrowserStt, setEnableBrowserStt] = useState(false);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(
    restoredDraft
      ? 'Draf darurat lokal dipulihkan untuk catatan ini. Sunting atau biarkan tersimpan otomatis.'
      : null
  );

  // Recording resource refs for guaranteed cleanup
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const recordingStartTimeRef = useRef<number>(0);
  const speechRecRef = useRef<any>(null);
  const recognizedSpeechRef = useRef<string>('');
  const docImportInputRef = useRef<HTMLInputElement | null>(null);

  // Strict dirty tracking & unmount flush refs (FN-01)
  const isDirtyRef = useRef<boolean>(Boolean(restoredDraft));
  const saveTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const onNoteUpdatedRef = useRef(onNoteUpdated);
  onNoteUpdatedRef.current = onNoteUpdated;

  const snapshotRef = useRef<EditorSnapshot>({
    noteId: note.id,
    projectId: note.project_id,
    noteType,
    title,
    locationDetail,
    observedAt,
    cells,
    interpretationText,
    followupText,
    fieldInsight,
    footnotesTheory,
    tags,
    fallbackInformantName: note.informant_name,
    fallbackIsAnonymized: note.is_anonymized,
  });

  snapshotRef.current = {
    noteId: note.id,
    projectId: note.project_id,
    noteType,
    title,
    locationDetail,
    observedAt,
    cells,
    interpretationText,
    followupText,
    fieldInsight,
    footnotesTheory,
    tags,
    fallbackInformantName: note.informant_name,
    fallbackIsAnonymized: note.is_anonymized,
  };

  const persistSnapshotToDb = async (
    snap: EditorSnapshot,
    notifyParent: boolean
  ): Promise<boolean> => {
    const nowIso = new Date().toISOString();
    const plainProjection = projectCellsToPlainText(snap.cells);
    const primaryWwc = snap.cells.find((c) => c.type === 'wawancara');
    const cleanFieldInsight = hasFieldInsightContent(snap.fieldInsight)
      ? {
          who_benefits_or_burdens: snap.fieldInsight.who_benefits_or_burdens.trim(),
          who_is_unheard: snap.fieldInsight.who_is_unheard.trim(),
          researcher_positionality: snap.fieldInsight.researcher_positionality.trim(),
        }
      : undefined;

    try {
      await db.notes.update(snap.noteId, {
        title: snap.title.trim() || 'Tanpa Judul',
        note_type: snap.noteType,
        informant_name: primaryWwc?.informant_name || snap.fallbackInformantName,
        is_anonymized: primaryWwc?.is_anonymized ?? snap.fallbackIsAnonymized,
        location_detail: snap.locationDetail,
        observed_at: snap.observedAt,
        observation_text: plainProjection,
        interpretation_text: snap.interpretationText,
        followup_text: snap.followupText,
        field_insight: cleanFieldInsight,
        cells: snap.cells,
        footnotes_theory: snap.footnotesTheory,
        tags: snap.tags,
        updated_at: nowIso,
      });

      clearEmergencyDraft(snap.noteId);
      isDirtyRef.current = false;

      if (isMountedRef.current) {
        setSaveState('saved');
        setLastSavedClock(
          new Date(nowIso).toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          })
        );
      }

      notifyWorkspaceChange('NOTE_AUTOSAVED', snap.projectId);
      if (notifyParent) {
        await onNoteUpdatedRef.current();
      }
      return true;
    } catch {
      if (isMountedRef.current) {
        setSaveState('error');
        setNoticeBanner(
          'Gagal menyimpan ke penyimpanan lokal IndexedDB. Draf teks tetap diamankan sementara.'
        );
      }
      return false;
    }
  };

  // Mark dirty ONLY on genuine user edits
  const markDirty = () => {
    if (!isEditable) return;
    isDirtyRef.current = true;
  };

  // Cleanup all recording hardware/timers safely (FN-03)
  const cleanupRecordingResources = (abortOnly: boolean) => {
    if (timerIntervalRef.current) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (speechRecRef.current) {
      try {
        if (abortOnly && typeof speechRecRef.current.abort === 'function') {
          speechRecRef.current.abort();
        } else {
          speechRecRef.current.stop();
        }
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (mediaRecorderRef.current) {
      const rec = mediaRecorderRef.current;
      if (abortOnly) {
        rec.ondataavailable = null;
        rec.onstop = null;
      }
      try {
        if (rec.state !== 'inactive') {
          rec.stop();
        }
      } catch {
        // ignore
      }
      mediaRecorderRef.current = null;
    }
    if (abortOnly && mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  };

  // Unmount cleanup: flush pending dirty edits to THIS note.id & release mic/STT
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cleanupRecordingResources(true);
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (isEditable && isDirtyRef.current) {
        const finalSnap = snapshotRef.current;
        void persistSnapshotToDb(finalSnap, true);
      }
    };
  }, [isEditable]);

  // Browser beforeunload guard
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirtyRef.current || saveState === 'saving') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [saveState]);

  // 300ms Debounced Auto-Save ONLY when user has actually made edits (isDirtyRef === true)
  useEffect(() => {
    if (!isEditable || !isDirtyRef.current) return;

    const snap = snapshotRef.current;
    const nowIso = new Date().toISOString();
    const plainProjection = projectCellsToPlainText(snap.cells);
    const primaryWwc = snap.cells.find((c) => c.type === 'wawancara');

    writeEmergencyDraft({
      note_id: snap.noteId,
      project_id: snap.projectId,
      note_type: snap.noteType,
      title: snap.title,
      observation_text: plainProjection,
      interpretation_text: snap.interpretationText,
      followup_text: snap.followupText,
      field_insight: hasFieldInsightContent(snap.fieldInsight)
        ? snap.fieldInsight
        : undefined,
      cells: snap.cells,
      footnotes_theory: snap.footnotesTheory,
      informant_name: primaryWwc?.informant_name || snap.fallbackInformantName,
      is_anonymized: primaryWwc?.is_anonymized ?? snap.fallbackIsAnonymized,
      location_detail: snap.locationDetail,
      observed_at: snap.observedAt,
      tags: snap.tags,
      saved_at: nowIso,
    });

    setSaveState('saving');

    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void persistSnapshotToDb(snapshotRef.current, true);
    }, 300);

    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [
    isEditable,
    noteType,
    title,
    locationDetail,
    observedAt,
    cells,
    interpretationText,
    followupText,
    fieldInsight,
    footnotesTheory,
    tags,
  ]);

  // ==========================================================================
  // GOOGLE COLAB-STYLE CELL OPERATIONS (+ Teks, + Wwc, + Ruang)
  // ==========================================================================
  const handleAddCell = (type: NoteCellType, afterIndex?: number) => {
    if (!isEditable) return;
    markDirty();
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
    markDirty();
    setCells((prev) =>
      prev.map((c) => (c.id === cellId ? { ...c, ...patch } : c))
    );
  };

  const handleMoveCell = (index: number, direction: -1 | 1) => {
    if (!isEditable) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= cells.length) return;
    markDirty();
    setCells((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  const handleDeleteCell = (cellId: string) => {
    if (!isEditable) return;
    markDirty();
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

  // Import existing .docx / .md / .txt into a new Teks cell + Etik/Follow-up if parsed
  const handleImportDocToCell = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isEditable) return;
    try {
      const imported = await importEthnographicFile(file, locationDetail);
      markDirty();
      if (!title.trim() || title.startsWith('Catatan')) {
        setTitle(imported.title);
      }
      if (imported.location_detail) setLocationDetail(imported.location_detail);

      const newCell: NoteCell = {
        id: `cell_imp_${Date.now()}`,
        type: 'text',
        content: imported.observation_text || '',
      };
      setCells((prev) => {
        if (prev.length === 1 && !prev[0].content.trim() && prev[0].type === 'text') {
          return [newCell];
        }
        return [...prev, newCell];
      });
      if (imported.interpretation_text?.trim()) {
        setInterpretationText((prev) =>
          prev.trim()
            ? `${prev.trim()}\n\n${imported.interpretation_text.trim()}`
            : imported.interpretation_text.trim()
        );
      }
      if (imported.followup_text?.trim()) {
        setFollowupText((prev) =>
          prev.trim()
            ? `${prev.trim()}\n\n${imported.followup_text.trim()}`
            : imported.followup_text.trim()
        );
      }
      setTags((prev) => Array.from(new Set([...prev, ...imported.tags])));
      setNoticeBanner(`"${file.name}" diimpor ke Observasi (Emik) & bagian terkait.`);
    } catch (err: any) {
      setNoticeBanner(err?.message || 'Gagal membaca file dokumen.');
    } finally {
      e.target.value = '';
    }
  };

  // Upload VN Audio directly into a specific Wwc cell (FN-11 size & MIME guards)
  const handleCellAudioUpload = (
    cellId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
    const isAudioMime =
      file.type.startsWith('audio/') ||
      /\.(mp3|m4a|wav|ogg|webm|aac|flac|opus)$/i.test(file.name);
    if (!isAudioMime) {
      setNoticeBanner('Format berkas tidak valid. Unggah berkas audio (.mp3, .m4a, .wav, .ogg, .webm).');
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      setNoticeBanner(
        `Ukuran audio (${(file.size / (1024 * 1024)).toFixed(1)} MB) melebihi batas aman 15 MB.`
      );
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      setNoticeBanner('Gagal membaca berkas audio. Data catatan Anda tetap aman.');
    };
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
  };

  // Upload Image / Sketch directly into a specific Ruang cell (FN-11 size & MIME guards)
  const handleCellImageUpload = (
    cellId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
    const isImageMime =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif)$/i.test(file.name);
    if (!isImageMime) {
      setNoticeBanner('Format berkas tidak valid. Unggah gambar (.jpg, .png, .webp).');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setNoticeBanner(
        `Ukuran gambar (${(file.size / (1024 * 1024)).toFixed(1)} MB) melebihi batas aman 8 MB.`
      );
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      setNoticeBanner('Gagal membaca berkas gambar. Data catatan Anda tetap aman.');
    };
    reader.onload = () => {
      handleUpdateCell(cellId, {
        image_data_url: reader.result as string,
        image_file_name: file.name,
      });
    };
    reader.readAsDataURL(file);
  };

  // Real Microphone Recording pinned directly into a Wwc cell (FN-03)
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
    if (!isEditable) return;
    // Ensure any previous recording is stopped cleanly
    if (recordingCellId) {
      cleanupRecordingResources(true);
      setRecordingCellId(null);
    }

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
      mediaStreamRef.current = stream;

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
        if (mediaStreamRef.current === stream) {
          mediaStreamRef.current = null;
        }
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
        if (blob.size === 0 || !isMountedRef.current) return;

        const ext = actualMime.includes('mp4')
          ? 'm4a'
          : actualMime.includes('ogg')
          ? 'ogg'
          : 'webm';
        const reader = new FileReader();
        reader.onloadend = () => {
          if (!isMountedRef.current) return;
          const spoken = recognizedSpeechRef.current.trim();
          markDirty();
          setCells((prev) =>
            prev.map((c) => {
              if (c.id !== cellId) return c;
              // FN-03: NEVER inject unverified ASR output in verbatim quotes into cell.content!
              const nextRawAsr = spoken
                ? c.asr_raw_transcript?.trim()
                  ? `${c.asr_raw_transcript.trim()}\n${spoken}`
                  : spoken
                : c.asr_raw_transcript;
              return {
                ...c,
                audio_data_url: reader.result as string,
                audio_file_name: `VN-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.${ext}`,
                audio_mime_type: actualMime,
                audio_duration_seconds: elapsed,
                ...(spoken
                  ? {
                      asr_raw_transcript: nextRawAsr,
                      asr_transcript_status: 'raw_asr' as const,
                    }
                  : {}),
              };
            })
          );
        };
        reader.readAsDataURL(blob);
      };

      // FN-03: Only start browser SpeechRecognition if user explicitly opted in
      if (enableBrowserStt) {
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
            setNoticeBanner(
              'Transkripsi otomatis browser tidak tersedia di perangkat ini. Rekaman audio lokal tetap berjalan.'
            );
          }
        } else {
          setNoticeBanner(
            'Browser ini tidak mendukung Web Speech API. Rekaman audio lokal tetap berjalan.'
          );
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
      cleanupRecordingResources(true);
      setNoticeBanner(
        'Izin mikrofon ditolak. Silakan gunakan tombol Upload VN di dalam sel wawancara.'
      );
    }
  };

  const handleStopCellRecording = () => {
    if (timerIntervalRef.current) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    setRecordingCellId(null);
    setLiveSpeechText('');
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current = null;
    } else if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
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
        markDirty();
        setTags([...tags, cleaned]);
      }
      setTagInput('');
    }
  };

  const handleRemoveTag = (t: string) => {
    if (!isEditable) return;
    markDirty();
    setTags(tags.filter((x) => x !== t));
  };

  const handleConfirmDeleteNote = async () => {
    // Cancel pending autosave so deleted note is not re-written
    isDirtyRef.current = false;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    cleanupRecordingResources(true);
    clearEmergencyDraft(note.id);
    setShowDeleteConfirm(false);
    await onDeleteNote(note.id);
  };

  // Footer Statistics (Observation + Interpretation + Follow-up)
  const obsWords = cells.reduce(
    (sum, c) => sum + c.content.split(/\s+/).filter(Boolean).length,
    0
  );
  const etikWords = interpretationText.split(/\s+/).filter(Boolean).length;
  const followupWords = followupText.split(/\s+/).filter(Boolean).length;
  const totalWords = obsWords + etikWords + followupWords;

  const textCount = cells.filter((c) => c.type === 'text').length;
  const wwcCount = cells.filter((c) => c.type === 'wawancara').length;
  const ruangCount = cells.filter((c) => c.type === 'ruang').length;

  return (
    <div className="notebook-paper border border-[#DCD5C7] rounded-lg shadow-xs overflow-hidden flex flex-col">
      {/* ================================================================== */}
      {/* TOP BAR: AUTHOR + NOTE TYPE + READ-ONLY STATUS + IMPORT + DELETE   */}
      {/* ================================================================== */}
      <div className="px-3.5 sm:px-5 py-2.5 bg-[#F4F1EA] border-b border-[#DCD5C7] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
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

          {/* Explicit Note Type Selector (preserves field_insight, never overwritten silently) */}
          <select
            aria-label="Tipe catatan"
            value={noteType}
            disabled={!isEditable}
            onChange={(e) => {
              const nextType = e.target.value as NoteType;
              markDirty();
              setNoteType(nextType);
              if (nextType === 'field_insight') {
                setShowFieldInsightPanel(true);
              }
            }}
            className="px-2 py-0.5 rounded bg-[#FAF8F3] border border-[#DCD5C7] text-[11px] font-ethno-mono text-[#3D3831] disabled:opacity-70 cursor-pointer"
          >
            {NOTE_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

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
                onClick={() => setShowDeleteConfirm(true)}
                className="p-1.5 rounded text-[#6E665B] hover:text-[#B83A3A] hover:bg-[#F9E3E3] transition cursor-pointer"
                title="Hapus catatan"
                aria-label="Hapus catatan"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Explicit Delete Note Confirmation Dialog (FN-06) */}
      {showDeleteConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-note-dialog-title"
          className="px-4 sm:px-6 py-3.5 bg-[#F9E3E3] border-b border-[#B83A3A]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-xs text-[#221F1B]">
            <AlertTriangle className="w-4 h-4 text-[#B83A3A] shrink-0 mt-0.5" />
            <div>
              <div id="delete-note-dialog-title" className="font-semibold text-[#B83A3A]">
                Hapus catatan "{title || 'Tanpa Judul'}" secara permanen?
              </div>
              <p className="text-[11px] text-[#3D3831] mt-0.5">
                Tindakan ini akan menghapus catatan, seluruh sel/lampiran media di dalamnya, tema terkait, tautan graph yang terhubung, serta draf darurat lokal di browser ini. Tidak dapat dibatalkan.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(false)}
              className="px-3 py-1.5 rounded bg-[#FAF8F3] border border-[#DCD5C7] text-xs font-medium text-[#3D3831] hover:bg-[#EAE5D9] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleConfirmDeleteNote}
              className="px-3 py-1.5 rounded bg-[#B83A3A] text-white text-xs font-semibold hover:bg-[#962D2D] cursor-pointer"
            >
              Ya, Hapus Permanen
            </button>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* HEADER: TITLE + LOKASI & WAKTU                                     */}
      {/* ================================================================== */}
      <div className="px-3.5 sm:px-6 pt-4 sm:pt-5 pb-3 space-y-3 border-b border-[#DCD5C7]/80">
        <input
          type="text"
          value={title}
          disabled={!isEditable}
          onChange={(e) => {
            markDirty();
            setTitle(e.target.value);
          }}
          placeholder="Judul catatan lapangan"
          aria-label="Judul catatan"
          className="w-full text-lg sm:text-2xl font-ethno-serif font-semibold text-[#221F1B] bg-transparent border-b border-transparent focus:border-[#221F1B] focus-visible:ring-2 focus-visible:ring-[#221F1B]/30 pb-0.5"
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
              onChange={(e) => {
                markDirty();
                setLocationDetail(e.target.value);
              }}
              placeholder="Lokasi pengamatan"
              aria-label="Lokasi pengamatan"
              className="w-full bg-transparent text-xs text-[#221F1B] focus-visible:ring-2 focus-visible:ring-[#221F1B]/30"
            />
          </div>

          <div className="flex items-center gap-1.5 bg-[#F4F1EA] px-2.5 py-1.5 rounded border border-[#DCD5C7]">
            <Clock className="w-3.5 h-3.5 text-[#6E665B] shrink-0" />
            <input
              type="datetime-local"
              value={observedAt}
              disabled={!isEditable}
              onChange={(e) => {
                markDirty();
                setObservedAt(e.target.value);
              }}
              aria-label="Waktu pengamatan"
              className="w-full bg-transparent font-ethno-mono text-xs text-[#221F1B] focus-visible:ring-2 focus-visible:ring-[#221F1B]/30"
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
              aria-label="Tutup pemberitahuan"
            >
              ✕
            </button>
          </div>
        )}
      </div>

      {/* ================================================================== */}
      {/* SECTION 1: OBSERVASI LAPANGAN (EMIK) — MODULAR COLAB CELLS STACK   */}
      {/* ================================================================== */}
      <div className="p-3.5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-[#221F1B] text-[#FAF8F3] text-[10px] font-ethno-mono uppercase tracking-wider font-semibold">
              Observasi (Emik)
            </span>
            <span className="text-[11px] text-[#6E665B]">
              Data empiris lapangan, tuturan informan, & dokumentasi ruang
            </span>
          </div>
        </div>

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
              {/* Cell Top Micro-Bar */}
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
                      aria-label="Naikkan sel"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === cells.length - 1}
                      onClick={() => handleMoveCell(idx, 1)}
                      className="p-1 rounded hover:bg-[#EAE5D9] text-[#6E665B] disabled:opacity-30 cursor-pointer"
                      title="Turunkan sel"
                      aria-label="Turunkan sel"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCell(cell.id)}
                      className="p-1 rounded hover:bg-[#F9E3E3] text-[#6E665B] hover:text-[#B83A3A] cursor-pointer"
                      title="Hapus sel"
                      aria-label="Hapus sel"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              {/* ---------------------------------------------------------- */}
              {/* CELL TYPE A: WAWANCARA (Wwc)                               */}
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
                          placeholder="Nama / Kode Informan"
                          aria-label="Nama atau kode informan"
                          className="w-full bg-transparent text-xs text-[#221F1B] focus-visible:ring-2 focus-visible:ring-[#221F1B]/30"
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
                          placeholder="Peran / Konteks"
                          aria-label="Peran informan"
                          className="w-full bg-transparent text-xs text-[#221F1B] focus-visible:ring-2 focus-visible:ring-[#221F1B]/30"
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
                        title="Samarkan identitas informan saat ekspor atau analisis AI"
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

                    {/* Pinned Voice Note Bar + Opt-in SpeechRecognition Disclosure (FN-03) */}
                    <div className="space-y-2">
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
                              aria-label="Hapus rekaman suara"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        isEditable && (
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-2 w-full">
                              {!isRecThisCell ? (
                                <button
                                  type="button"
                                  onClick={() => handleStartCellRecording(cell.id)}
                                  className="px-3 py-1.5 rounded bg-[#FAF8F3] border border-[#2B5B84] text-[#2B5B84] hover:bg-[#E2ECF5] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Mic className="w-3.5 h-3.5" />
                                  Rekam VN (Lokal)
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

                              <label className="px-3 py-1.5 rounded bg-[#FAF8F3] border border-[#DCD5C7] hover:bg-[#EAE5D9] focus-within:ring-2 focus-within:ring-[#221F1B] focus-within:ring-offset-1 text-xs font-medium text-[#221F1B] flex items-center gap-1.5 cursor-pointer">
                                <Upload className="w-3.5 h-3.5 text-[#2F6F4E]" />
                                Upload VN
                                <input
                                  type="file"
                                  accept="audio/*,.m4a,.mp3,.wav,.ogg,.webm"
                                  onChange={(e) => handleCellAudioUpload(cell.id, e)}
                                  className="sr-only"
                                />
                              </label>
                            </div>

                            {/* Explicit Opt-in Toggle for Browser SpeechRecognition */}
                            <label className="flex items-start gap-2 text-[11px] text-[#3D3831] bg-[#FAF8F3]/80 p-2 rounded border border-[#DCD5C7]/80 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={enableBrowserStt}
                                disabled={isRecThisCell}
                                onChange={(e) => setEnableBrowserStt(e.target.checked)}
                                className="mt-0.5 accent-[#2B5B84]"
                              />
                              <span>
                                <strong>Transkripsi otomatis browser (opsional, nonaktif default):</strong>{' '}
                                Rekaman VN selalu disimpan lokal di perangkat ini. Mengaktifkan opsi ini menggunakan{' '}
                                <span className="font-ethno-mono">Web Speech API</span> browser yang dapat mengirim audio ke server penyedia browser (Google/Apple). Hasil ASR disimpan terpisah sebagai draf mentah dan tidak pernah otomatis dikutip sebagai verbatim.
                              </span>
                            </label>

                            {isRecThisCell && enableBrowserStt && liveSpeechText && (
                              <div className="text-[11px] text-[#3D3831] bg-[#F7ECDA] border border-[#A66E1E]/30 rounded px-2.5 py-1.5">
                                <span className="font-ethno-mono font-semibold text-[#8C5A14] mr-1.5">
                                  [Pratinjau ASR Mentah]:
                                </span>
                                <span>{liveSpeechText}</span>
                              </div>
                            )}
                          </div>
                        )
                      )}

                      {/* Separate ASR Transcript Review/Edit Area (FN-03) */}
                      {(cell.asr_raw_transcript || cell.asr_edited_transcript) && (
                        <div className="p-2.5 rounded bg-[#FAF8F3] border border-[#DCD5C7] space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-ethno-mono font-semibold ${
                                cell.asr_transcript_status === 'edited_transcript'
                                  ? 'bg-[#E1EFE7] text-[#2F6F4E]'
                                  : 'bg-[#F7ECDA] text-[#8C5A14]'
                              }`}
                            >
                              {cell.asr_transcript_status === 'edited_transcript'
                                ? 'Transkrip Diedit Peneliti'
                                : 'Transkrip ASR Mentah (Belum Diverifikasi)'}
                            </span>

                            {isEditable && (
                              <div className="flex items-center gap-2 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const textToCopy = (
                                      cell.asr_edited_transcript ??
                                      cell.asr_raw_transcript ??
                                      ''
                                    ).trim();
                                    if (!textToCopy) return;
                                    const label =
                                      cell.asr_transcript_status === 'edited_transcript'
                                        ? '[Transkrip Diedit]'
                                        : '[Draf ASR - Perlu Verifikasi]';
                                    const appended = cell.content.trim()
                                      ? `${cell.content.trim()}\n\n${label}\n${textToCopy}`
                                      : `${label}\n${textToCopy}`;
                                    handleUpdateCell(cell.id, { content: appended });
                                  }}
                                  className="text-[#2B5B84] hover:underline flex items-center gap-1 cursor-pointer"
                                  title="Salin transkrip ke catatan peneliti di bawah tanpa tanda kutip otomatis"
                                >
                                  <Copy className="w-3 h-3" />
                                  Salin ke Catatan
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateCell(cell.id, {
                                      asr_raw_transcript: undefined,
                                      asr_edited_transcript: undefined,
                                      asr_transcript_status: undefined,
                                    })
                                  }
                                  className="text-[#6E665B] hover:text-[#B83A3A] cursor-pointer"
                                >
                                  Hapus Transkrip
                                </button>
                              </div>
                            )}
                          </div>

                          <textarea
                            rows={3}
                            disabled={!isEditable}
                            value={
                              cell.asr_edited_transcript ??
                              cell.asr_raw_transcript ??
                              ''
                            }
                            onChange={(e) =>
                              handleUpdateCell(cell.id, {
                                asr_edited_transcript: e.target.value,
                                asr_transcript_status: 'edited_transcript',
                              })
                            }
                            placeholder="Periksa dan sunting hasil transkrip ASR di sini..."
                            aria-label="Transkrip ASR wawancara"
                            className="w-full p-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-xs font-ethno-serif text-[#221F1B] leading-relaxed focus-visible:ring-2 focus-visible:ring-[#221F1B]/30 focus:border-[#2B5B84]"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Bottom Section: Researcher Notes for this Interview Cell */}
                  <div className="space-y-1">
                    <div className="px-3.5 pt-2 text-[10px] font-ethno-mono uppercase tracking-wider text-[#6E665B]">
                      Catatan Peneliti (Wawancara)
                    </div>
                    <textarea
                      rows={6}
                      value={cell.content}
                      disabled={!isEditable}
                      onChange={(e) =>
                        handleUpdateCell(cell.id, { content: e.target.value })
                      }
                      placeholder="Tulis catatan wawancara, konteks gestur, atau kutipan yang sudah Anda verifikasi sendiri..."
                      aria-label="Catatan peneliti wawancara"
                      className="w-full px-3.5 sm:px-4 pb-3.5 sm:pb-4 pt-1 bg-transparent font-ethno-serif text-base text-[#221F1B] leading-relaxed focus-visible:ring-2 focus-visible:ring-[#221F1B]/30 resize-y"
                    />
                  </div>
                </div>
              )}

              {/* ---------------------------------------------------------- */}
              {/* CELL TYPE B: RUANG — Upload Gambar + Konteks + Penjelasan  */}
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
                            aria-label="Hapus gambar"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ) : (
                      isEditable && (
                        <label className="w-full py-5 px-4 rounded border border-dashed border-[#2F6F4E] bg-[#FAF8F3] hover:bg-[#E1EFE7]/40 focus-within:ring-2 focus-within:ring-[#221F1B] focus-within:ring-offset-1 text-xs font-medium text-[#2F6F4E] flex items-center justify-center gap-2 cursor-pointer transition">
                          <Upload className="w-4 h-4" />
                          <span>Upload Gambar / Sketsa Ruang</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleCellImageUpload(cell.id, e)}
                            className="sr-only"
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
                      placeholder="Konteks ruang / keterangan gambar"
                      aria-label="Konteks ruang"
                      className="w-full px-3 py-1.5 rounded bg-[#FAF8F3] border border-[#DCD5C7] text-xs font-medium text-[#221F1B] focus:border-[#2F6F4E] focus-visible:ring-2 focus-visible:ring-[#221F1B]/30"
                    />
                  </div>

                  <textarea
                    rows={5}
                    value={cell.content}
                    disabled={!isEditable}
                    onChange={(e) =>
                      handleUpdateCell(cell.id, { content: e.target.value })
                    }
                    placeholder="Deskripsi ruang dan materialitas lapangan..."
                    aria-label="Catatan ruang"
                    className="w-full p-3.5 sm:p-4 bg-transparent font-ethno-serif text-base text-[#221F1B] leading-relaxed focus-visible:ring-2 focus-visible:ring-[#221F1B]/30 resize-y"
                  />
                </div>
              )}

              {/* ---------------------------------------------------------- */}
              {/* CELL TYPE C: TEKS — Pure Blank Prose Canvas                */}
              {/* ---------------------------------------------------------- */}
              {cell.type === 'text' && (
                <textarea
                  rows={8}
                  value={cell.content}
                  disabled={!isEditable}
                  onChange={(e) =>
                    handleUpdateCell(cell.id, { content: e.target.value })
                  }
                  placeholder="Tulis observasi empiris (Emik)..."
                  aria-label="Catatan observasi teks"
                  className="w-full p-3.5 sm:p-4 bg-transparent font-ethno-serif text-base text-[#221F1B] leading-relaxed focus-visible:ring-2 focus-visible:ring-[#221F1B]/30 resize-y"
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
      {/* SECTION 2: INTERPRETASI (ETIK), TINDAK LANJUT, & FIELD INSIGHT     */}
      {/* Preserves strict Emik/Etik separation (FN-08)                      */}
      {/* ================================================================== */}
      <div className="px-3.5 sm:px-6 pb-5 pt-2 space-y-4 border-t border-[#DCD5C7] bg-[#FBF9F4]">
        {/* 2A. Interpretasi Peneliti (Etik) */}
        <div className="rounded-md bg-[#FAF8F3] border border-[#DCD5C7] border-l-4 border-l-[#C85A32] overflow-hidden">
          <div className="px-3.5 py-2 bg-[#F4F1EA]/80 border-b border-[#DCD5C7]/80 flex items-center justify-between gap-2">
            <label
              htmlFor={`etik-${note.id}`}
              className="text-xs font-semibold text-[#221F1B] flex items-center gap-1.5"
            >
              <Compass className="w-3.5 h-3.5 text-[#C85A32]" />
              Interpretasi Peneliti (Etik)
            </label>
            <span className="text-[10px] font-ethno-mono text-[#6E665B]">
              Refleksi analitis · Terpisah dari observasi Emik
            </span>
          </div>
          <textarea
            id={`etik-${note.id}`}
            rows={4}
            value={interpretationText}
            disabled={!isEditable}
            onChange={(e) => {
              markDirty();
              setInterpretationText(e.target.value);
            }}
            placeholder="Tulis pembacaan analitis, kaitan teori, ketegangan sosial, atau memo reflektif peneliti (Etik)..."
            className="w-full p-3.5 bg-transparent font-ethno-serif text-sm sm:text-base text-[#221F1B] leading-relaxed focus-visible:ring-2 focus-visible:ring-[#221F1B]/30 resize-y"
          />
        </div>

        {/* 2B. Tindak Lanjut Lapangan (Follow-up) */}
        <div className="rounded-md bg-[#FAF8F3] border border-[#DCD5C7] border-l-4 border-l-[#2B5B84] overflow-hidden">
          <div className="px-3.5 py-2 bg-[#F4F1EA]/80 border-b border-[#DCD5C7]/80 flex items-center justify-between gap-2">
            <label
              htmlFor={`followup-${note.id}`}
              className="text-xs font-semibold text-[#221F1B] flex items-center gap-1.5"
            >
              <ListChecks className="w-3.5 h-3.5 text-[#2B5B84]" />
              Tindak Lanjut Lapangan (Follow-up)
            </label>
            <span className="text-[10px] font-ethno-mono text-[#6E665B]">
              Pertanyaan lanjutan / triangulasi
            </span>
          </div>
          <textarea
            id={`followup-${note.id}`}
            rows={3}
            value={followupText}
            disabled={!isEditable}
            onChange={(e) => {
              markDirty();
              setFollowupText(e.target.value);
            }}
            placeholder="Daftar pertanyaan lanjutan, informan untuk triangulasi, atau hal yang perlu dicek kembali di lapangan..."
            className="w-full p-3.5 bg-transparent font-ethno-serif text-sm text-[#221F1B] leading-relaxed focus-visible:ring-2 focus-visible:ring-[#221F1B]/30 resize-y"
          />
        </div>

        {/* 2C. Field Insight (Refleksi Kritis & Posisionalitas) */}
        <div className="rounded-md bg-[#FAF8F3] border border-[#DCD5C7] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowFieldInsightPanel((p) => !p)}
            className="w-full px-3.5 py-2 bg-[#F4F1EA]/80 flex items-center justify-between text-xs font-semibold text-[#221F1B] hover:bg-[#EAE5D9]/60 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Lightbulb className="w-3.5 h-3.5 text-[#A66E1E]" />
              Field Insight (Refleksi Kritis & Posisionalitas)
              {hasFieldInsightContent(fieldInsight) && (
                <span className="ml-1 px-1.5 py-0.5 rounded bg-[#E1EFE7] text-[#2F6F4E] text-[10px] font-ethno-mono">
                  Terisi
                </span>
              )}
            </span>
            <span className="text-[11px] font-ethno-mono text-[#6E665B]">
              {showFieldInsightPanel ? 'Sembunyikan ▴' : 'Tampilkan ▾'}
            </span>
          </button>

          {showFieldInsightPanel && (
            <div className="p-3.5 space-y-3 border-t border-[#DCD5C7]/80 text-xs">
              <div>
                <label
                  htmlFor={`fi-burdens-${note.id}`}
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Siapa yang menanggung beban / mendapat manfaat?
                </label>
                <textarea
                  id={`fi-burdens-${note.id}`}
                  rows={2}
                  disabled={!isEditable}
                  value={fieldInsight.who_benefits_or_burdens}
                  onChange={(e) => {
                    markDirty();
                    setFieldInsight((prev) => ({
                      ...prev,
                      who_benefits_or_burdens: e.target.value,
                    }));
                  }}
                  placeholder="Catat ketimpangan beban atau distribusi manfaat di lapangan..."
                  className="w-full p-2.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] font-ethno-serif text-xs text-[#221F1B] focus:border-[#221F1B] focus-visible:ring-2 focus-visible:ring-[#221F1B]/30"
                />
              </div>

              <div>
                <label
                  htmlFor={`fi-unheard-${note.id}`}
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Suara siapa yang tidak terdengar / terpinggirkan?
                </label>
                <textarea
                  id={`fi-unheard-${note.id}`}
                  rows={2}
                  disabled={!isEditable}
                  value={fieldInsight.who_is_unheard}
                  onChange={(e) => {
                    markDirty();
                    setFieldInsight((prev) => ({
                      ...prev,
                      who_is_unheard: e.target.value,
                    }));
                  }}
                  placeholder="Catat perspektif atau kelompok yang absen dalam narasi dominan..."
                  className="w-full p-2.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] font-ethno-serif text-xs text-[#221F1B] focus:border-[#221F1B] focus-visible:ring-2 focus-visible:ring-[#221F1B]/30"
                />
              </div>

              <div>
                <label
                  htmlFor={`fi-pos-${note.id}`}
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Posisionalitas & refleksi peneliti
                </label>
                <textarea
                  id={`fi-pos-${note.id}`}
                  rows={2}
                  disabled={!isEditable}
                  value={fieldInsight.researcher_positionality}
                  onChange={(e) => {
                    markDirty();
                    setFieldInsight((prev) => ({
                      ...prev,
                      researcher_positionality: e.target.value,
                    }));
                  }}
                  placeholder="Bagaimana posisi sosial, bias, atau kehadiran Anda memengaruhi pengamatan ini?"
                  className="w-full p-2.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] font-ethno-serif text-xs text-[#221F1B] focus:border-[#221F1B] focus-visible:ring-2 focus-visible:ring-[#221F1B]/30"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ================================================================== */}
      {/* NOTE FOOTER:                                                       */}
      {/* 1. Catatan Kaki / Sumber Teori                                     */}
      {/* 2. Tags & Catatan Terkait (Related / Backlinks ala Zotero)         */}
      {/* 3. Status Bar (Kata / Sel / Auto-Save)                             */}
      {/* ================================================================== */}
      <div
        data-tour="note-footer"
        className="bg-[#F4F1EA] border-t border-[#DCD5C7] divide-y divide-[#DCD5C7]"
      >
        {/* 1. Catatan Kaki & Sumber Teori */}
        <div className="px-4 sm:px-6 py-3 space-y-1.5">
          <label
            htmlFor={`footnotes-${note.id}`}
            className="text-[11px] font-semibold text-[#3D3831] flex items-center gap-1.5"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#C85A32]" />
            Catatan Kaki / Sumber Teori
          </label>
          <textarea
            id={`footnotes-${note.id}`}
            rows={2}
            value={footnotesTheory}
            disabled={!isEditable}
            onChange={(e) => {
              markDirty();
              setFootnotesTheory(e.target.value);
            }}
            placeholder="Catatan kaki atau rujukan teori..."
            className="w-full p-2.5 rounded bg-[#FAF8F3] border border-[#DCD5C7] focus:border-[#221F1B] focus-visible:ring-2 focus-visible:ring-[#221F1B]/30 font-ethno-serif text-xs text-[#221F1B]"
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
                    aria-label={`Hapus tag ${t}`}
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
                aria-label="Tambah tag"
                className="px-2 py-0.5 text-xs bg-transparent border-b border-[#DCD5C7] focus:border-[#221F1B] focus-visible:ring-2 focus-visible:ring-[#221F1B]/30 font-ethno-mono w-20"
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
            {saveState === 'error' ? (
              <AlertTriangle className="w-3.5 h-3.5 text-[#B83A3A]" />
            ) : saveState === 'restored' ? (
              <Check className="w-3.5 h-3.5 text-[#2B5B84]" />
            ) : (
              <ShieldCheck
                className={`w-3.5 h-3.5 ${
                  saveState === 'saving' ? 'text-[#A66E1E]' : 'text-[#2F6F4E]'
                }`}
              />
            )}
            <span>
              {saveState === 'saving'
                ? 'Menyimpan...'
                : saveState === 'error'
                ? 'Gagal simpan DB (draf lokal aktif)'
                : saveState === 'restored'
                ? `Draf dipulihkan · ${lastSavedClock}`
                : `Tersimpan · ${lastSavedClock}`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
