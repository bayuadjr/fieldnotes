export type NoteType = 'observasi' | 'wawancara' | 'artefak' | 'field_insight';

export type EditorLayoutMode = 'single_canvas' | 'structured_split';

export type SyncStatus = 'local_only' | 'pending_sync' | 'synced';

export type RelationLabel =
  | 'memperkuat'
  | 'berkontradiksi'
  | 'menjelaskan'
  | 'perlu_diklarifikasi'
  | 'ambigu';

export type LinkStatus =
  | 'confirmed'
  | 'pending'
  | 'rejected'
  | 'intentionally_unresolved';

export type ThemeStatus = 'pending' | 'accepted' | 'rejected' | 'ambiguous';

export interface ResearcherProfile {
  id: string;
  full_name: string;
  email: string;
  password?: string; // Legacy plaintext field migrated to password_hash + password_salt
  password_hash?: string; // PBKDF2-SHA256 hex digest for local browser access gate
  password_salt?: string; // Per-user random salt (hex)
  institution: string;
  bio?: string;
  color_hex: string;
  initials: string;
  theoretical_lens: string;
  created_at: string;
}

export interface ProjectMember {
  user_id: string;
  full_name: string;
  institution: string;
  color_hex: string;
  initials: string;
  role: 'owner' | 'collaborator';
  theoretical_lens?: string;
  joined_at: string;
}

export interface ProjectFolder {
  id: string;
  title: string;
  location: string;
  description: string;
  folder_color?: string;
  lobby_code?: string; // 6-char code e.g. "KRGK-26"
  is_team_lobby: boolean;
  is_personal_archive_from_team?: boolean;
  forked_from_code?: string;
  forked_at?: string;
  owner_id: string;
  owner_name: string;
  members: ProjectMember[];
  fieldwork_start: string;
  created_at: string;
  updated_at: string;
}

export interface FieldInsightEntry {
  who_benefits_or_burdens: string;
  who_is_unheard: string;
  researcher_positionality: string;
}

export type NoteCellType = 'text' | 'wawancara' | 'ruang';

export interface NoteCell {
  id: string;
  type: NoteCellType;
  content: string; // Main prose for 'text', simultaneous notes for 'wawancara', spatial explanation for 'ruang'
  // Specific to 'wawancara' (Wwc) cell:
  informant_name?: string;
  informant_role?: string;
  is_anonymized?: boolean;
  audio_data_url?: string;
  audio_file_name?: string;
  audio_mime_type?: string;
  audio_duration_seconds?: number;
  // Separate ASR transcript fields (never auto-quoted into researcher notes)
  asr_raw_transcript?: string;
  asr_edited_transcript?: string;
  asr_transcript_status?: 'raw_asr' | 'edited_transcript';
  // Specific to 'ruang' (Spatial / Image + Context + Explanation) cell:
  image_data_url?: string;
  image_file_name?: string;
  space_label?: string; // Nama gambar / konteks ruang yang dijelaskan
}

export type CitationStyle = 'apa' | 'chicago' | 'asa';

export interface BibliographyEntry {
  id: string;
  authors: string;
  year: string;
  title: string;
  source: string;
  relevance_note: string;
  matched_notes: string[];
  scholar_url?: string;
  doi_url?: string;
  cited_by_count?: number;
  formatted_apa: string;
  formatted_chicago: string;
  formatted_asa: string;
  bibtex: string;
}

export interface FolderSummaryResult {
  folder_title: string;
  generated_at: string;
  used_live_api: boolean;
  is_extractive_fallback?: boolean;
  error_message?: string;
  executive_synthesis: string;
  keywords?: string[];
  dominant_themes: string[];
  key_informants: string[];
  tensions_or_gaps: string[];
  researcher_perspectives: { author_name: string; focus: string }[];
}

export interface FieldNote {
  id: string;
  project_id: string;
  author_id: string;
  author_name: string;
  author_color: string;
  author_initials: string;
  note_type: NoteType;
  title: string;
  informant_name: string;
  informant_code: string; // e.g., "Informan A (58 thn)"
  is_anonymized: boolean;
  location_detail: string;
  observed_at: string; // ISO string or YYYY-MM-DDTHH:mm
  observation_text: string; // Synced plain-text projection of cells for Search/Graph/Export
  interpretation_text: string;
  followup_text: string;
  cells?: NoteCell[]; // Modular Google Colab-style cells: text, wawancara, ruang
  footnotes_theory?: string; // Note Footer: Catatan Kaki / Sumber Teori
  tags: string[];
  field_insight?: FieldInsightEntry;
  editor_mode?: EditorLayoutMode;
  template_id?: string;
  sync_status: SyncStatus;
  created_at: string;
  updated_at: string;
}

export interface MediaAttachment {
  id: string;
  note_id: string;
  project_id: string;
  author_id: string;
  attachment_type: 'image' | 'audio';
  file_name: string;
  mime_type: string;
  data_url: string; // Base64 / Blob URL persisted in IndexedDB
  caption: string;
  duration_seconds?: number;
  transcription_text?: string;
  transcription_segments?: {
    timestamp: string;
    speaker: string;
    text: string;
    confidence: number;
  }[];
  transcription_confidence?: number;
  verification_status?: 'unverified' | 'verified';
  created_at: string;
}

export interface ThemeSuggestion {
  id: string;
  note_id: string;
  project_id: string;
  theme_name: string;
  rationale: string;
  quote_snippet: string;
  confidence_score: number;
  status: ThemeStatus;
  ambiguity_note?: string;
  suggested_by: 'ai' | 'manual';
  created_at: string;
}

export interface NoteLink {
  id: string;
  project_id: string; // Either specific project_id or 'GLOBAL_PERSONAL' for cross-folder links
  source_note_id: string;
  target_note_id: string;
  link_type: 'manual' | 'ai_suggested' | 'shared_theme';
  relation_label: RelationLabel;
  rationale: string;
  confidence_score?: number;
  status: LinkStatus;
  created_by_id: string;
  created_by_name: string;
  created_at: string;
}

export interface EmergencyDraftBuffer {
  note_id: string;
  project_id: string;
  note_type?: NoteType;
  title: string;
  observation_text: string;
  interpretation_text: string;
  followup_text: string;
  cells?: NoteCell[];
  footnotes_theory?: string;
  informant_name: string;
  is_anonymized?: boolean;
  location_detail: string;
  observed_at: string;
  tags: string[];
  field_insight?: FieldInsightEntry;
  editor_mode?: EditorLayoutMode;
  template_id?: string;
  saved_at: string;
}
