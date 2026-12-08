import Dexie, { type Table } from 'dexie';
import type {
  EmergencyDraftBuffer,
  FieldNote,
  MediaAttachment,
  NoteLink,
  ProjectFolder,
  ResearcherProfile,
  ThemeSuggestion,
} from '../types/fieldnotes';

export class FieldnotesDatabase extends Dexie {
  researchers!: Table<ResearcherProfile, string>;
  projects!: Table<ProjectFolder, string>;
  notes!: Table<FieldNote, string>;
  attachments!: Table<MediaAttachment, string>;
  themes!: Table<ThemeSuggestion, string>;
  links!: Table<NoteLink, string>;

  constructor() {
    super('FieldnotesEthnographyDB_v2');
    this.version(1).stores({
      researchers: 'id, email, full_name',
      projects: 'id, lobby_code, is_team_lobby, owner_id, updated_at',
      notes: 'id, project_id, author_id, note_type, observed_at, updated_at',
      attachments: 'id, note_id, project_id, attachment_type',
      themes: 'id, note_id, project_id, status',
      links: 'id, project_id, source_note_id, target_note_id, status',
    });
  }
}

export const db = new FieldnotesDatabase();

// Cross-tab realtime sync channel for local multi-tab testing of Team Lobbies
const syncChannel =
  typeof window !== 'undefined' && 'BroadcastChannel' in window
    ? new BroadcastChannel('fieldnotes_lobby_realtime_v2')
    : null;

export function notifyWorkspaceChange(reason: string, projectId?: string) {
  syncChannel?.postMessage({
    type: 'WORKSPACE_UPDATED',
    reason,
    projectId,
    timestamp: Date.now(),
  });
}

export function onWorkspaceChange(
  callback: (data: { reason: string; projectId?: string }) => void
) {
  if (!syncChannel) return () => {};
  const handler = (event: MessageEvent) => {
    if (event.data?.type === 'WORKSPACE_UPDATED') {
      callback(event.data);
    }
  };
  syncChannel.addEventListener('message', handler);
  return () => syncChannel.removeEventListener('message', handler);
}

// ============================================================
// Anti-Crash Emergency Draft Buffer (Synchronous localStorage)
// Strips heavy base64 audio/image payloads so 5MB quota never crashes typing.
// ============================================================
const DRAFT_PREFIX = 'fieldnotes_emergency_draft_';

function stripMediaFromCellsForDraft(
  cells?: EmergencyDraftBuffer['cells']
): EmergencyDraftBuffer['cells'] {
  if (!cells) return undefined;
  return cells.map((c) => {
    const copy = { ...c };
    if (copy.audio_data_url) {
      delete copy.audio_data_url;
    }
    if (copy.image_data_url) {
      delete copy.image_data_url;
    }
    return copy;
  });
}

export function writeEmergencyDraft(draft: EmergencyDraftBuffer): boolean {
  if (!draft.note_id) return false;
  try {
    const lightDraft: EmergencyDraftBuffer = {
      ...draft,
      cells: stripMediaFromCellsForDraft(draft.cells),
    };
    localStorage.setItem(
      `${DRAFT_PREFIX}${draft.note_id}`,
      JSON.stringify(lightDraft)
    );
    return true;
  } catch {
    // Quota exceeded or storage unavailable: do not crash typing
    return false;
  }
}

export function readEmergencyDraft(noteId: string): EmergencyDraftBuffer | null {
  if (!noteId) return null;
  try {
    const raw = localStorage.getItem(`${DRAFT_PREFIX}${noteId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EmergencyDraftBuffer;
    if (!parsed || parsed.note_id !== noteId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearEmergencyDraft(noteId: string): void {
  if (!noteId) return;
  try {
    localStorage.removeItem(`${DRAFT_PREFIX}${noteId}`);
  } catch {
    // Ignore
  }
}

export function clearAllEmergencyDrafts(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(DRAFT_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}

// ============================================================
// Feature: "Bawa Pulang Folder Tim ke Pribadi" (Fork/Snapshot)
// ============================================================
export async function cloneTeamProjectToPersonal(
  sourceProjectId: string,
  currentUser: ResearcherProfile
): Promise<ProjectFolder> {
  const sourceProject = await db.projects.get(sourceProjectId);
  if (!sourceProject) {
    throw new Error('Folder turlap sumber tidak ditemukan.');
  }

  const now = new Date().toISOString();
  const newProjectId = `proj_personal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const personalProject: ProjectFolder = {
    ...sourceProject,
    id: newProjectId,
    title: `${sourceProject.title} (Arsip Pribadi)`,
    is_team_lobby: false,
    is_personal_archive_from_team: true,
    lobby_code: undefined,
    forked_from_code: sourceProject.lobby_code || 'TIM',
    forked_at: now,
    owner_id: currentUser.id,
    owner_name: currentUser.full_name,
    created_at: now,
    updated_at: now,
  };

  // Fetch all team notes, attachments, themes, and links in the lobby
  const sourceNotes = await db.notes.where('project_id').equals(sourceProjectId).toArray();
  const sourceAttachments = await db.attachments
    .where('project_id')
    .equals(sourceProjectId)
    .toArray();
  const sourceThemes = await db.themes.where('project_id').equals(sourceProjectId).toArray();
  const sourceLinks = await db.links.where('project_id').equals(sourceProjectId).toArray();

  // Map old note IDs to new cloned note IDs so Graph links remain intact!
  const noteIdMap = new Map<string, string>();
  const clonedNotes: FieldNote[] = sourceNotes.map((note) => {
    const newNoteId = `note_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    noteIdMap.set(note.id, newNoteId);
    return {
      ...note,
      id: newNoteId,
      project_id: newProjectId,
      sync_status: 'local_only',
      updated_at: now,
    };
  });

  const clonedAttachments: MediaAttachment[] = sourceAttachments
    .map((att) => {
      const mappedNoteId = noteIdMap.get(att.note_id);
      if (!mappedNoteId) return null;
      return {
        ...att,
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        note_id: mappedNoteId,
        project_id: newProjectId,
      };
    })
    .filter((x): x is MediaAttachment => x !== null);

  const clonedThemes: ThemeSuggestion[] = sourceThemes
    .map((th) => {
      const mappedNoteId = noteIdMap.get(th.note_id);
      if (!mappedNoteId) return null;
      return {
        ...th,
        id: `thm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        note_id: mappedNoteId,
        project_id: newProjectId,
      };
    })
    .filter((x): x is ThemeSuggestion => x !== null);

  const clonedLinks: NoteLink[] = sourceLinks
    .map((lnk) => {
      const newSource = noteIdMap.get(lnk.source_note_id);
      const newTarget = noteIdMap.get(lnk.target_note_id);
      if (!newSource || !newTarget) return null;
      return {
        ...lnk,
        id: `lnk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        project_id: newProjectId,
        source_note_id: newSource,
        target_note_id: newTarget,
      };
    })
    .filter((x): x is NoteLink => x !== null);

  await db.transaction(
    'rw',
    [db.projects, db.notes, db.attachments, db.themes, db.links],
    async () => {
      await db.projects.add(personalProject);
      if (clonedNotes.length > 0) await db.notes.bulkAdd(clonedNotes);
      if (clonedAttachments.length > 0) await db.attachments.bulkAdd(clonedAttachments);
      if (clonedThemes.length > 0) await db.themes.bulkAdd(clonedThemes);
      if (clonedLinks.length > 0) await db.links.bulkAdd(clonedLinks);
    }
  );

  notifyWorkspaceChange('PROJECT_FORKED', newProjectId);
  return personalProject;
}
