import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  BookOpen,
  FolderPlus,
  Users,
  KeyRound,
  Settings,
  LogOut,
  Plus,
  Search,
  Download,
  FileSpreadsheet,
  ArchiveRestore,
  Network,
  FileText,
  Compass,
  Copy,
  Check,
  Folder,
  Sparkles,
  Menu,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import type {
  FieldNote,
  MediaAttachment,
  NoteLink,
  ProjectFolder,
  ResearcherProfile,
  ThemeSuggestion,
} from './types/fieldnotes';
import {
  clearAllEmergencyDrafts,
  clearEmergencyDraft,
  cloneTeamProjectToPersonal,
  db,
  notifyWorkspaceChange,
  onWorkspaceChange,
} from './db/localDb';
import {
  clearExternalAiConsent,
  clearGeminiKey,
} from './services/aiService';
import { ensureSeedData } from './db/seedData';
import {
  exportProjectToCsv,
  exportProjectToObsidianMarkdown,
} from './utils/exportHelper';
import {
  getMemberColorInProject,
  getNextAvailableLobbyColor,
} from './utils/memberColors';
import { AuthGate } from './components/AuthGate';
import {
  FieldnoteEditor,
  type RelatedNoteRef,
} from './components/FieldnoteEditor';
import { GraphWorkspaceView } from './components/GraphWorkspaceView';
import { TeamDigestView } from './components/TeamDigestView';
import { PersonalGlobalGraph } from './components/PersonalGlobalGraph';
import { SettingsModal } from './components/SettingsModal';
import {
  ZoteroSidebar,
  type ActiveVaultType,
} from './components/ZoteroSidebar';
import { FolderAiPanel } from './components/FolderAiPanel';
import {
  buildFieldnotesTourSteps,
  FieldnotesTourProvider,
  TourLauncherAndAutoStart,
} from './components/FieldnotesTour';
import {
  buildRoutePath,
  parseRoutePath,
  type WorkspaceTab,
} from './utils/urlRouting';

const ACTIVE_USER_STORAGE = 'fieldnotes_active_researcher_id';
const DB_INIT_TIMEOUT_MS = 10000;

export const App: React.FC = () => {
  const initialRoute = useMemo(
    () =>
      parseRoutePath(
        typeof window !== 'undefined' ? window.location.pathname : '/'
      ),
    []
  );

  const [isLoading, setIsLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [researchers, setResearchers] = useState<ResearcherProfile[]>([]);
  const [currentUser, setCurrentUser] = useState<ResearcherProfile | null>(null);

  const [projects, setProjects] = useState<ProjectFolder[]>([]);
  const [allNotes, setAllNotes] = useState<FieldNote[]>([]);
  const [allAttachments, setAllAttachments] = useState<MediaAttachment[]>([]);
  const [allThemes, setAllThemes] = useState<ThemeSuggestion[]>([]);
  const [allLinks, setAllLinks] = useState<NoteLink[]>([]);

  // Obsidian-style Separate Vault State ('personal' | 'team'), initialized from URL (FN-10)
  const [activeVault, setActiveVault] = useState<ActiveVaultType>(initialRoute.vault);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(max-width: 1023px)').matches
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Navigation state synchronized with browser History API (FN-10)
  const [activeProjectId, setActiveProjectId] = useState<string | null>(
    initialRoute.projectId
  );
  const [showPersonalGraph, setShowPersonalGraph] = useState(
    initialRoute.showPersonalGraph
  );
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialRoute.tab);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(
    initialRoute.noteId
  );
  const [mobileNotesView, setMobileNotesView] = useState<'list' | 'editor'>(
    initialRoute.noteId ? 'editor' : 'list'
  );
  const isApplyingPopStateRef = useRef(false);
  const hasSyncedInitialUrlRef = useRef(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [authorFilter, setAuthorFilter] = useState<string>('ALL');
  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(null);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState<'solo' | 'team' | null>(null);
  const [newProjTitle, setNewProjTitle] = useState('');
  const [newProjLocation, setNewProjLocation] = useState('');
  const [newProjDesc, setNewProjDesc] = useState('');

  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const loadAllFromDb = useCallback(async () => {
    const [resList, projList, noteList, attList, thmList, lnkList] = await Promise.all([
      db.researchers.toArray(),
      db.projects.orderBy('updated_at').reverse().toArray(),
      db.notes.orderBy('observed_at').reverse().toArray(),
      db.attachments.toArray(),
      db.themes.toArray(),
      db.links.toArray(),
    ]);

    setResearchers(resList);
    setProjects(projList);
    setAllNotes(noteList);
    setAllAttachments(attList);
    setAllThemes(thmList);
    setAllLinks(lnkList);

    const savedUserId = localStorage.getItem(ACTIVE_USER_STORAGE);
    if (savedUserId) {
      const found = resList.find((r) => r.id === savedUserId);
      if (found) {
        setCurrentUser(found);
      } else {
        // Session ID in localStorage does not match any IndexedDB researcher: clear invalid session
        localStorage.removeItem(ACTIVE_USER_STORAGE);
        setCurrentUser(null);
      }
    } else {
      setCurrentUser(null);
    }
  }, []);

  const initApp = useCallback(async () => {
    setIsLoading(true);
    setInitError(null);
    let timeoutId: number | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = window.setTimeout(() => {
          reject(
            new Error(
              'Inisialisasi penyimpanan lokal (IndexedDB) melebihi batas waktu. Pastikan browser tidak memblokir penyimpanan situs (misalnya mode Private/Incognito yang ketat).'
            )
          );
        }, DB_INIT_TIMEOUT_MS);
      });

      await Promise.race([
        (async () => {
          await ensureSeedData(false);
          await loadAllFromDb();
        })(),
        timeoutPromise,
      ]);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal membuka basis data lokal IndexedDB di browser ini.';
      setInitError(msg);
    } finally {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
      setIsLoading(false);
    }
  }, [loadAllFromDb]);

  useEffect(() => {
    void initApp();
  }, [initApp]);

  useEffect(() => {
    return onWorkspaceChange(() => {
      void loadAllFromDb().catch(() => {});
    });
  }, [loadAllFromDb]);

  // Listen to browser Back/Forward (popstate) and update navigation state (FN-10)
  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseRoutePath(window.location.pathname);
      isApplyingPopStateRef.current = true;
      setActiveVault(parsed.vault);
      setActiveProjectId(parsed.projectId);
      setShowPersonalGraph(parsed.showPersonalGraph);
      setActiveTab(parsed.tab);
      setActiveNoteId(parsed.noteId);
      setMobileNotesView(parsed.noteId ? 'editor' : 'list');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Push / replace URL whenever navigation state changes after startup (FN-10)
  useEffect(() => {
    if (isLoading || !currentUser) return;
    if (isApplyingPopStateRef.current) {
      isApplyingPopStateRef.current = false;
      return;
    }

    const nextPath = buildRoutePath({
      vault: activeVault,
      projectId: activeProjectId,
      tab: activeTab,
      noteId: activeTab === 'notes' ? activeNoteId : null,
      showPersonalGraph,
    });

    if (window.location.pathname !== nextPath) {
      if (!hasSyncedInitialUrlRef.current) {
        window.history.replaceState(null, '', nextPath);
      } else {
        window.history.pushState(null, '', nextPath);
      }
    }
    hasSyncedInitialUrlRef.current = true;
  }, [
    isLoading,
    currentUser,
    activeVault,
    activeProjectId,
    activeTab,
    activeNoteId,
    showPersonalGraph,
  ]);

  // Close App modals with Escape key (FN-09 / FN-14)
  useEffect(() => {
    if (!showCreateModal && !showJoinModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showCreateModal) setShowCreateModal(null);
        if (showJoinModal) setShowJoinModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showCreateModal, showJoinModal]);

  const handleAuthenticate = (profile: ResearcherProfile) => {
    localStorage.setItem(ACTIVE_USER_STORAGE, profile.id);
    setCurrentUser(profile);
    loadAllFromDb();
  };

  const handleLogout = () => {
    localStorage.removeItem(ACTIVE_USER_STORAGE);
    clearGeminiKey();
    clearExternalAiConsent();
    setCurrentUser(null);
    setActiveProjectId(null);
    setActiveNoteId(null);
    setShowSettingsModal(false);
  };

  // Folders strictly separated by Vault
  const userFolders = useMemo(() => {
    if (!currentUser) return [];
    return projects.filter(
      (p) =>
        p.owner_id === currentUser.id ||
        p.members.some((m) => m.user_id === currentUser.id)
    );
  }, [projects, currentUser]);

  const personalProjects = useMemo(
    () => userFolders.filter((p) => !p.is_team_lobby),
    [userFolders]
  );

  const teamProjects = useMemo(
    () => userFolders.filter((p) => p.is_team_lobby),
    [userFolders]
  );

  const activeVaultProjects =
    activeVault === 'personal' ? personalProjects : teamProjects;

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || null,
    [projects, activeProjectId]
  );

  const projectNotes = useMemo(
    () => allNotes.filter((n) => n.project_id === activeProjectId),
    [allNotes, activeProjectId]
  );

  const filteredProjectNotes = useMemo(() => {
    return projectNotes.filter((n) => {
      if (authorFilter !== 'ALL' && n.author_id !== authorFilter) return false;
      if (selectedTagFilter && !n.tags.includes(selectedTagFilter)) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const searchableInformant = n.is_anonymized
        ? n.informant_code || ''
        : n.informant_name || '';
      return (
        n.title.toLowerCase().includes(q) ||
        n.observation_text.toLowerCase().includes(q) ||
        n.interpretation_text.toLowerCase().includes(q) ||
        n.followup_text.toLowerCase().includes(q) ||
        (n.footnotes_theory || '').toLowerCase().includes(q) ||
        searchableInformant.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [projectNotes, authorFilter, selectedTagFilter, searchQuery]);

  const activeNote = useMemo(() => {
    if (!activeProjectId) return null;
    return (
      projectNotes.find((n) => n.id === activeNoteId) ||
      filteredProjectNotes[0] ||
      projectNotes[0] ||
      null
    );
  }, [activeProjectId, projectNotes, activeNoteId, filteredProjectNotes]);

  // Related Notes (Backlinks) for the active note's Footer
  const activeNoteRelatedRefs: RelatedNoteRef[] = useMemo(() => {
    if (!activeNote) return [];
    const rels: RelatedNoteRef[] = [];
    const seen = new Set<string>();
    for (const lnk of allLinks) {
      if (lnk.status === 'rejected') continue;
      let otherId: string | null = null;
      if (lnk.source_note_id === activeNote.id) otherId = lnk.target_note_id;
      else if (lnk.target_note_id === activeNote.id) otherId = lnk.source_note_id;
      if (otherId && !seen.has(otherId)) {
        const other = allNotes.find((n) => n.id === otherId);
        if (other) {
          seen.add(otherId);
          rels.push({
            id: other.id,
            title: other.title,
            relationLabel: lnk.relation_label,
          });
        }
      }
    }
    return rels;
  }, [activeNote, allLinks, allNotes]);

  // Switch between Personal Vault and Team Vault (completely separate workspaces!)
  const handleSwitchVault = (vault: ActiveVaultType) => {
    setActiveVault(vault);
    setActiveProjectId(null);
    setActiveNoteId(null);
    setShowPersonalGraph(false);
    setSelectedTagFilter(null);
    setSearchQuery('');
    setAuthorFilter('ALL');
  };

  // Create Solo or Team Lobby Folder
  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !newProjTitle.trim()) return;

    const isTeam = showCreateModal === 'team';
    const randomCode = isTeam
      ? `${newProjTitle
          .replace(/[^a-zA-Z]/g, '')
          .slice(0, 4)
          .toUpperCase()
          .padEnd(4, 'X')}-${Math.floor(10 + Math.random() * 89)}`
      : undefined;

    const now = new Date().toISOString();
    const ownerLobbyColor = getNextAvailableLobbyColor([]);
    const newProj: ProjectFolder = {
      id: `proj_${Date.now()}`,
      title: newProjTitle.trim(),
      location: newProjLocation.trim() || 'Lokasi',
      description: newProjDesc.trim() || '',
      lobby_code: randomCode,
      is_team_lobby: isTeam,
      owner_id: currentUser.id,
      owner_name: currentUser.full_name,
      members: [
        {
          user_id: currentUser.id,
          full_name: currentUser.full_name,
          institution: currentUser.institution,
          color_hex: ownerLobbyColor,
          initials: currentUser.initials,
          role: 'owner',
          theoretical_lens: currentUser.theoretical_lens,
          joined_at: now,
        },
      ],
      fieldwork_start: now.slice(0, 10),
      created_at: now,
      updated_at: now,
    };

    const starterNote: FieldNote = {
      id: `note_${Date.now()}`,
      project_id: newProj.id,
      author_id: currentUser.id,
      author_name: currentUser.full_name,
      author_color: ownerLobbyColor,
      author_initials: currentUser.initials,
      note_type: 'observasi',
      title: `Catatan — ${newProj.title}`,
      informant_name: '',
      informant_code: 'Informan A',
      is_anonymized: false,
      location_detail: newProj.location,
      observed_at: now.slice(0, 16),
      observation_text: '',
      interpretation_text: '',
      followup_text: '',
      cells: [{ id: `cell_text_${Date.now()}`, type: 'text', content: '' }],
      footnotes_theory: '',
      tags: [],
      sync_status: 'local_only',
      created_at: now,
      updated_at: now,
    };

    await db.projects.add(newProj);
    await db.notes.add(starterNote);
    notifyWorkspaceChange('PROJECT_CREATED', newProj.id);
    await loadAllFromDb();

    setNewProjTitle('');
    setNewProjLocation('');
    setNewProjDesc('');
    setShowCreateModal(null);
    setActiveVault(isTeam ? 'team' : 'personal');
    setActiveProjectId(newProj.id);
    setActiveNoteId(starterNote.id);
    setActiveTab('notes');
    setMobileNotesView('editor');

    if (isTeam && randomCode) {
      showToast(`Lobby "${newProj.title}" dibuat · Kode: ${randomCode}`);
    }
  };

  // Join Team Lobby via Code
  const handleJoinLobbyByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setJoinError(null);

    const normalized = joinCodeInput.trim().toUpperCase();
    const targetProj = projects.find(
      (p) => p.lobby_code?.toUpperCase() === normalized
    );

    if (!targetProj) {
      setJoinError(`Kode "${normalized}" tidak ditemukan. Contoh: KRGK-26 atau PASR-09.`);
      return;
    }

    const alreadyMember = targetProj.members.some(
      (m) => m.user_id === currentUser.id
    );

    if (!alreadyMember) {
      const assignedLobbyColor = getNextAvailableLobbyColor(targetProj.members);
      const updatedMembers = [
        ...targetProj.members,
        {
          user_id: currentUser.id,
          full_name: currentUser.full_name,
          institution: currentUser.institution,
          color_hex: assignedLobbyColor,
          initials: currentUser.initials,
          role: 'collaborator' as const,
          theoretical_lens: currentUser.theoretical_lens,
          joined_at: new Date().toISOString(),
        },
      ];
      await db.projects.update(targetProj.id, {
        members: updatedMembers,
        updated_at: new Date().toISOString(),
      });
      notifyWorkspaceChange('MEMBER_JOINED_LOBBY', targetProj.id);
      await loadAllFromDb();
    }

    setShowJoinModal(false);
    setJoinCodeInput('');
    setActiveVault('team');
    setActiveProjectId(targetProj.id);
    setActiveTab('notes');
    setMobileNotesView('list');
    showToast(`Bergabung ke "${targetProj.title}"`);
  };

  // Create New Clean Colab-Style Note inside active project
  const handleCreateNewNote = async () => {
    if (!currentUser || !activeProject) return;
    const now = new Date().toISOString();
    const authorColorInProject = getMemberColorInProject(
      activeProject.members,
      currentUser.id,
      currentUser.color_hex
    );
    const newNote: FieldNote = {
      id: `note_${Date.now()}`,
      project_id: activeProject.id,
      author_id: currentUser.id,
      author_name: currentUser.full_name,
      author_color: authorColorInProject,
      author_initials: currentUser.initials,
      note_type: 'observasi',
      title: `Catatan ${now.slice(0, 10)}`,
      informant_name: '',
      informant_code: `Informan ${projectNotes.length + 1}`,
      is_anonymized: false,
      location_detail: activeProject.location,
      observed_at: now.slice(0, 16),
      observation_text: '',
      interpretation_text: '',
      followup_text: '',
      cells: [{ id: `cell_text_${Date.now()}`, type: 'text', content: '' }],
      footnotes_theory: '',
      tags: [],
      sync_status: 'local_only',
      created_at: now,
      updated_at: now,
    };

    await db.notes.add(newNote);
    await db.projects.update(activeProject.id, { updated_at: now });
    notifyWorkspaceChange('NOTE_CREATED', activeProject.id);
    await loadAllFromDb();
    setActiveNoteId(newNote.id);
    setActiveTab('notes');
    setMobileNotesView('editor');
  };

  const handleDeleteNote = async (noteId: string) => {
    await db.transaction(
      'rw',
      [db.notes, db.attachments, db.themes, db.links],
      async () => {
        await db.notes.delete(noteId);
        await db.attachments.where('note_id').equals(noteId).delete();
        await db.themes.where('note_id').equals(noteId).delete();
        await db.links
          .filter(
            (l) => l.source_note_id === noteId || l.target_note_id === noteId
          )
          .delete();
      }
    );
    clearEmergencyDraft(noteId);
    notifyWorkspaceChange('NOTE_DELETED', activeProjectId || undefined);
    await loadAllFromDb();
    setMobileNotesView('list');
  };

  const handleForkTeamFolderToPersonal = async () => {
    if (!activeProject || !currentUser) return;
    const personalCopy = await cloneTeamProjectToPersonal(
      activeProject.id,
      currentUser
    );
    await loadAllFromDb();
    setActiveVault('personal');
    setActiveProjectId(personalCopy.id);
    setActiveTab('notes');
    showToast(`Salinan "${personalCopy.title}" tersimpan di Vault Pribadi.`);
  };

  const tourSteps = useMemo(
    () =>
      buildFieldnotesTourSteps(
        {
          openSidebarOnMobile: () => {
            if (window.innerWidth < 1024) {
              setIsMobileSidebarOpen(true);
            }
          },
          closeSidebarOnMobile: () => {
            setIsMobileSidebarOpen(false);
          },
          ensureActiveFolder: () => {
            const target =
              activeProject || activeVaultProjects[0] || userFolders[0] || null;
            if (target) {
              setActiveVault(target.is_team_lobby ? 'team' : 'personal');
              setActiveProjectId(target.id);
              setShowPersonalGraph(false);
              setActiveTab('notes');
            }
          },
          switchToNotesEditor: () => {
            const target =
              activeProject || activeVaultProjects[0] || userFolders[0] || null;
            if (target) {
              setActiveVault(target.is_team_lobby ? 'team' : 'personal');
              setActiveProjectId(target.id);
              setShowPersonalGraph(false);
              const targetNote =
                allNotes.find(
                  (n) =>
                    n.id === activeNoteId &&
                    n.project_id === target.id &&
                    n.author_id === currentUser?.id
                ) ||
                allNotes.find(
                  (n) =>
                    n.project_id === target.id && n.author_id === currentUser?.id
                ) ||
                allNotes.find(
                  (n) => n.id === activeNoteId && n.project_id === target.id
                ) ||
                allNotes.find((n) => n.project_id === target.id);
              if (targetNote) setActiveNoteId(targetNote.id);
            }
            setActiveTab('notes');
            setMobileNotesView('editor');
          },
          switchToGraph: () => {
            const target =
              activeProject || activeVaultProjects[0] || userFolders[0] || null;
            if (target) {
              setActiveVault(target.is_team_lobby ? 'team' : 'personal');
              setActiveProjectId(target.id);
              setShowPersonalGraph(false);
            }
            setActiveTab('graph');
          },
          switchToAi: () => {
            const target =
              activeProject || activeVaultProjects[0] || userFolders[0] || null;
            if (target) {
              setActiveVault(target.is_team_lobby ? 'team' : 'personal');
              setActiveProjectId(target.id);
              setShowPersonalGraph(false);
            }
            setActiveTab('ai');
          },
        },
        isMobileViewport
      ),
    [
      activeProject,
      activeVaultProjects,
      userFolders,
      allNotes,
      activeNoteId,
      currentUser?.id,
      isMobileViewport,
    ]
  );

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F4F1EA] flex items-center justify-center text-sm font-ethno-mono text-[#3D3831]">
        Memuat Fieldnotes...
      </div>
    );
  }

  if (initError) {
    return (
      <div
        role="alert"
        className="min-h-screen bg-[#F4F1EA] text-[#221F1B] flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full bg-[#FAF8F3] border border-[#221F1B] rounded-lg p-6 shadow-md space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-[#F9E3E3] text-[#B83A3A] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-ethno-serif font-semibold text-[#221F1B]">
                Penyimpanan Lokal Tidak Dapat Diakses
              </h1>
              <p className="text-xs text-[#6E665B] mt-1 leading-relaxed">
                Fieldnotes menyimpan seluruh catatan lapangan secara lokal di IndexedDB browser Anda.
              </p>
            </div>
          </div>

          <div className="p-2.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-xs text-[#3D3831]">
            {initError}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => void initApp()}
              className="px-3.5 py-2 rounded border border-[#DCD5C7] text-xs font-medium text-[#3D3831] hover:bg-[#EAE5D9] cursor-pointer"
            >
              Coba Lagi
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded bg-[#221F1B] text-[#FAF8F3] hover:bg-[#3D3831] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Muat Ulang
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthGate
        researchers={researchers}
        onAuthenticated={handleAuthenticate}
      />
    );
  }

  return (
    <FieldnotesTourProvider
      steps={tourSteps}
      onFinishTour={() => {
        setIsMobileSidebarOpen(false);
      }}
    >
      <div className="min-h-screen bg-[#F4F1EA] text-[#221F1B] flex flex-col">
      {/* ================================================================== */}
      {/* TOP GLOBAL HEADER BAR                                              */}
      {/* ================================================================== */}
      <header className="bg-[#FAF8F3] border-b border-[#221F1B] px-3 sm:px-6 py-2.5 sticky top-0 z-30">
        <div className="flex items-center justify-between gap-2">
          {/* Left: Mobile Drawer Button + Brand + Active Vault Breadcrumb */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B]"
              aria-label="Buka Sidebar Vault"
            >
              <Menu className="w-4 h-4" />
            </button>

            <button
              type="button"
              data-tour="header-brand"
              onClick={() => {
                setActiveProjectId(null);
                setShowPersonalGraph(false);
                setSelectedTagFilter(null);
              }}
              className="flex items-center gap-2 text-left hover:opacity-80 transition cursor-pointer shrink-0"
            >
              <div className="w-7 h-7 rounded bg-[#221F1B] text-[#FAF8F3] flex items-center justify-center">
                <BookOpen className="w-4 h-4" />
              </div>
              <span className="font-ethno-serif font-semibold text-base sm:text-lg tracking-tight">
                Fieldnotes
              </span>
            </button>

            <span className="text-[#DCD5C7] hidden sm:inline">/</span>
            <span className="hidden sm:inline text-xs font-ethno-mono text-[#6E665B]">
              {activeVault === 'personal' ? 'Vault Pribadi' : 'Vault Tim'}
            </span>

            {activeProject && (
              <>
                <span className="text-[#DCD5C7]">/</span>
                <span className="text-xs font-semibold text-[#221F1B] truncate max-w-[140px] sm:max-w-[260px]">
                  {activeProject.title}
                </span>
              </>
            )}
          </div>

          {/* Right: Tour Guide, User Profile & Settings */}
          <div className="flex items-center gap-1.5 shrink-0">
            <TourLauncherAndAutoStart enabled={Boolean(currentUser)} />

            <button
              type="button"
              data-tour="settings-btn"
              onClick={() => setShowSettingsModal(true)}
              className="flex items-center gap-2 bg-[#F4F1EA] hover:bg-[#EAE5D9] border border-[#DCD5C7] rounded-md px-2.5 py-1.5 text-xs transition cursor-pointer"
              title="Pengaturan"
            >
              <span
                className="w-5 h-5 rounded-full text-[10px] font-ethno-mono font-bold text-white flex items-center justify-center"
                style={{ backgroundColor: currentUser.color_hex }}
              >
                {currentUser.initials}
              </span>
              <span className="font-medium text-[#221F1B] hidden md:inline">
                {currentUser.full_name}
              </span>
              <Settings className="w-3.5 h-3.5 text-[#6E665B]" />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="p-1.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] hover:bg-[#F9E3E3] hover:text-[#B83A3A] text-[#6E665B] transition cursor-pointer"
              title="Keluar"
              aria-label="Keluar dari akun"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="bg-[#221F1B] text-[#FAF8F3] px-4 py-2 text-xs font-medium text-center flex items-center justify-center gap-2"
        >
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="underline ml-2 text-[#DCD5C7] cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* ================================================================== */}
      {/* ZOTERO + OBSIDIAN 2-COLUMN SHELL (LEFT VAULT SIDEBAR + MAIN PANE)  */}
      {/* ================================================================== */}
      <div className="flex flex-1 min-h-0">
        <ZoteroSidebar
          activeVault={activeVault}
          onSwitchVault={handleSwitchVault}
          personalProjects={personalProjects}
          teamProjects={teamProjects}
          allNotes={allNotes}
          activeProjectId={activeProjectId}
          activeNoteId={activeNoteId}
          showPersonalGraph={showPersonalGraph}
          selectedTagFilter={selectedTagFilter}
          onSelectProject={(projId) => {
            setActiveProjectId(projId);
            setShowPersonalGraph(false);
            setActiveTab('notes');
            setMobileNotesView('list');
            const firstNote = allNotes.find((n) => n.project_id === projId);
            setActiveNoteId(firstNote?.id || null);
          }}
          onSelectNoteInProject={(projId, noteId) => {
            setActiveProjectId(projId);
            setShowPersonalGraph(false);
            setActiveNoteId(noteId);
            setActiveTab('notes');
            setMobileNotesView('editor');
          }}
          onSelectPersonalGraph={() => {
            setActiveVault('personal');
            setActiveProjectId(null);
            setShowPersonalGraph(true);
          }}
          onSelectTagFilter={(tag) => {
            setSelectedTagFilter(tag);
            if (!activeProjectId && activeVaultProjects[0]) {
              setActiveProjectId(activeVaultProjects[0].id);
              setActiveTab('notes');
            }
          }}
          onOpenCreateProject={(mode) => setShowCreateModal(mode)}
          onOpenJoinLobby={() => {
            setJoinError(null);
            setShowJoinModal(true);
          }}
          isMobileDrawerOpen={isMobileSidebarOpen}
          onCloseMobileDrawer={() => setIsMobileSidebarOpen(false)}
        />

        {/* MAIN RIGHT CONTENT WORKSPACE */}
        <div className="flex-1 min-w-0 flex flex-col">
          {!activeProject ? (
            <main className="max-w-6xl w-full mx-auto px-3.5 sm:px-6 py-5 flex-1 space-y-6">
              {showPersonalGraph && activeVault === 'personal' ? (
                <PersonalGlobalGraph
                  currentUser={currentUser}
                  userFolders={userFolders}
                  allNotes={allNotes}
                  allLinks={allLinks}
                  onNavigateToNote={(projectId, noteId) => {
                    const target = projects.find((p) => p.id === projectId);
                    if (target) {
                      setActiveVault(target.is_team_lobby ? 'team' : 'personal');
                    }
                    setActiveProjectId(projectId);
                    setActiveNoteId(noteId);
                    setActiveTab('notes');
                    setMobileNotesView('editor');
                  }}
                  onRefreshData={loadAllFromDb}
                />
              ) : (
                <>
                  {/* Vault Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-[#DCD5C7]">
                    <div className="flex items-center gap-2">
                      {activeVault === 'personal' ? (
                        <Folder className="w-5 h-5 text-[#2B5B84]" />
                      ) : (
                        <Users className="w-5 h-5 text-[#C85A32]" />
                      )}
                      <h1 className="text-lg sm:text-xl font-ethno-serif font-semibold text-[#221F1B]">
                        {activeVault === 'personal'
                          ? 'Vault Pribadi'
                          : 'Vault Tim (Sharing)'}
                      </h1>
                    </div>

                    <div className="flex items-center gap-2">
                      {activeVault === 'personal' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setShowPersonalGraph(true)}
                            className="px-3 py-1.5 rounded bg-[#FAF8F3] text-[#221F1B] border border-[#DCD5C7] hover:bg-[#EAE5D9] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                          >
                            <Network className="w-3.5 h-3.5 text-[#C85A32]" />
                            Graph Pribadi
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowCreateModal('solo')}
                            className="px-3 py-1.5 rounded bg-[#221F1B] text-[#FAF8F3] hover:bg-[#3D3831] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <FolderPlus className="w-3.5 h-3.5" />
                            Folder Baru
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setJoinError(null);
                              setShowJoinModal(true);
                            }}
                            className="px-3 py-1.5 rounded bg-[#A8431F] text-[#FAF8F3] hover:bg-[#8F3718] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Gabung Kode
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowCreateModal('team')}
                            className="px-3 py-1.5 rounded bg-[#221F1B] text-[#FAF8F3] hover:bg-[#3D3831] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5" />
                            Lobby Baru
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Folder Cards for Active Vault ONLY */}
                  {activeVaultProjects.length === 0 ? (
                    <div className="p-8 rounded-lg bg-[#FAF8F3] border border-[#DCD5C7] text-xs text-[#6E665B] text-center">
                      {activeVault === 'personal'
                        ? 'Belum ada folder di Vault Pribadi.'
                        : 'Belum ada Lobby Tim di Vault Tim.'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {activeVaultProjects.map((proj) => {
                        const pNotes = allNotes.filter((n) => n.project_id === proj.id);
                        const pLinks = allLinks.filter(
                          (l) => l.project_id === proj.id && l.status !== 'rejected'
                        );
                        return (
                          <button
                            key={proj.id}
                            type="button"
                            onClick={() => {
                              setActiveProjectId(proj.id);
                              setActiveTab('notes');
                              setActiveNoteId(pNotes[0]?.id || null);
                              setMobileNotesView('list');
                            }}
                            className="w-full text-left bg-[#FAF8F3] border border-[#DCD5C7] hover:border-[#221F1B] rounded-lg p-4 sm:p-5 transition cursor-pointer flex flex-col justify-between gap-4 group"
                          >
                            <div className="space-y-1.5 w-full">
                              <div className="flex items-center justify-between gap-2">
                                {proj.is_team_lobby ? (
                                  <span className="px-2 py-0.5 rounded bg-[#F5E3DC] text-[#A8431F] text-[11px] font-ethno-mono font-semibold">
                                    Kode: {proj.lobby_code}
                                  </span>
                                ) : proj.is_personal_archive_from_team ? (
                                  <span className="px-2 py-0.5 rounded bg-[#E1EFE7] text-[#2F6F4E] text-[11px] font-ethno-mono font-medium">
                                    Arsip ({proj.forked_from_code})
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded bg-[#E2ECF5] text-[#2B5B84] text-[11px] font-ethno-mono font-medium">
                                    Mandiri
                                  </span>
                                )}
                                <span className="text-xs font-ethno-mono text-[#6E665B]">
                                  {proj.fieldwork_start}
                                </span>
                              </div>

                              <h2 className="text-base font-ethno-serif font-semibold text-[#221F1B] group-hover:text-[#A8431F] transition">
                                {proj.title}
                              </h2>
                              <div className="text-xs font-ethno-mono text-[#6E665B]">
                                {proj.location}
                              </div>
                              {proj.description && (
                                <p className="text-xs text-[#3D3831] line-clamp-2">
                                  {proj.description}
                                </p>
                              )}
                            </div>

                            <div className="pt-2.5 border-t border-[#DCD5C7] w-full flex items-center justify-between">
                              {proj.is_team_lobby ? (
                                <div className="flex -space-x-1.5">
                                  {proj.members.map((m) => (
                                    <span
                                      key={m.user_id}
                                      className="w-6 h-6 rounded-full text-[10px] font-ethno-mono font-bold text-white flex items-center justify-center ring-2 ring-[#FAF8F3]"
                                      style={{
                                        backgroundColor: getMemberColorInProject(
                                          proj.members,
                                          m.user_id,
                                          m.color_hex
                                        ),
                                      }}
                                      title={m.full_name}
                                    >
                                      {m.initials}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-xs font-ethno-mono text-[#6E665B]">
                                  {pNotes.length} catatan
                                </span>
                              )}

                              <div className="flex items-center gap-2 text-xs font-ethno-mono text-[#221F1B]">
                                {proj.is_team_lobby && <span>{pNotes.length} catatan</span>}
                                {proj.is_team_lobby && <span>·</span>}
                                <span>{pLinks.length} tautan</span>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </main>
          ) : (
            /* ============================================================ */
            /* ACTIVE FOLDER VIEW (CATATAN / GRAPH VIEW / AI & PUSTAKA / TIM) */
            /* ============================================================ */
            <main className="max-w-6xl w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-5 pb-20 md:pb-6 flex-1 flex flex-col gap-4">
              {/* Compact Project Header */}
              <div className="bg-[#FAF8F3] border border-[#DCD5C7] rounded-lg p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {activeProject.is_team_lobby && (
                      <button
                        type="button"
                        onClick={() => {
                          if (activeProject.lobby_code) {
                            navigator.clipboard?.writeText(activeProject.lobby_code);
                            setCopiedCode(activeProject.lobby_code);
                            setTimeout(() => setCopiedCode(null), 2000);
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-[#F5E3DC] text-[#C85A32] text-xs font-ethno-mono font-semibold flex items-center gap-1 cursor-pointer"
                        title="Salin kode lobby"
                      >
                        <span>Kode: {activeProject.lobby_code}</span>
                        {copiedCode === activeProject.lobby_code ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    )}
                    <span className="text-xs font-ethno-mono text-[#6E665B]">
                      {activeProject.location}
                    </span>
                  </div>

                  <h1 className="text-lg sm:text-xl font-ethno-serif font-semibold text-[#221F1B]">
                    {activeProject.title}
                  </h1>

                  {activeProject.is_team_lobby && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {activeProject.members.map((m) => (
                        <span
                          key={m.user_id}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] bg-[#F4F1EA] border border-[#DCD5C7]"
                        >
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{
                              backgroundColor: getMemberColorInProject(
                                activeProject.members,
                                m.user_id,
                                m.color_hex
                              ),
                            }}
                          />
                          <span className="font-medium text-[#221F1B]">
                            {m.full_name}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {activeProject.is_team_lobby && (
                    <button
                      type="button"
                      onClick={handleForkTeamFolderToPersonal}
                      className="px-2.5 py-1.5 rounded bg-[#2F6F4E] text-white hover:bg-[#24583D] text-xs font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <ArchiveRestore className="w-3.5 h-3.5" />
                      Simpan ke Pribadi
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      exportProjectToObsidianMarkdown(
                        activeProject,
                        projectNotes,
                        allThemes.filter((t) => t.project_id === activeProject.id),
                        allLinks.filter((l) => l.project_id === activeProject.id)
                      )
                    }
                    className="px-2.5 py-1.5 rounded bg-[#F4F1EA] text-[#221F1B] border border-[#DCD5C7] hover:bg-[#EAE5D9] text-xs font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#2B5B84]" />
                    .md
                  </button>

                  <button
                    type="button"
                    onClick={() => exportProjectToCsv(activeProject, projectNotes)}
                    className="px-2.5 py-1.5 rounded bg-[#F4F1EA] text-[#221F1B] border border-[#DCD5C7] hover:bg-[#EAE5D9] text-xs font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#2F6F4E]" />
                    CSV
                  </button>
                </div>
              </div>

              {/* Clean Folder Navigation Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCD5C7] pb-2">
                <div data-tour="folder-tabs" className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('notes')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                      activeTab === 'notes'
                        ? 'bg-[#221F1B] text-[#FAF8F3]'
                        : 'bg-[#FAF8F3] text-[#3D3831] border border-[#DCD5C7] hover:bg-[#EAE5D9]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Catatan ({projectNotes.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('graph')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                      activeTab === 'graph'
                        ? 'bg-[#221F1B] text-[#FAF8F3]'
                        : 'bg-[#FAF8F3] text-[#3D3831] border border-[#DCD5C7] hover:bg-[#EAE5D9]'
                    }`}
                  >
                    <Network className="w-3.5 h-3.5 text-[#C85A32]" />
                    Graph View
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('ai')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                      activeTab === 'ai'
                        ? 'bg-[#221F1B] text-[#FAF8F3]'
                        : 'bg-[#FAF8F3] text-[#3D3831] border border-[#DCD5C7] hover:bg-[#EAE5D9]'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#C85A32]" />
                    AI & Pustaka
                  </button>

                  {activeProject.is_team_lobby && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('digest')}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                        activeTab === 'digest'
                          ? 'bg-[#221F1B] text-[#FAF8F3]'
                          : 'bg-[#FAF8F3] text-[#3D3831] border border-[#DCD5C7] hover:bg-[#EAE5D9]'
                      }`}
                    >
                      <Compass className="w-3.5 h-3.5 text-[#2F6F4E]" />
                      Ringkasan Tim
                    </button>
                  )}
                </div>

                {!activeProject.is_personal_archive_from_team && (
                  <button
                    type="button"
                    onClick={handleCreateNewNote}
                    className="px-3 py-1.5 rounded-md bg-[#C85A32] text-[#FAF8F3] hover:bg-[#B04B25] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Catatan Baru
                  </button>
                )}
              </div>

              {/* Active Tag Filter Pill */}
              {selectedTagFilter && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#6E665B]">Filter Tag:</span>
                  <span className="px-2 py-0.5 rounded bg-[#221F1B] text-[#FAF8F3] font-ethno-mono flex items-center gap-1.5">
                    #{selectedTagFilter}
                    <button
                      type="button"
                      onClick={() => setSelectedTagFilter(null)}
                      className="text-[#DCD5C7] hover:text-white cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                </div>
              )}

              {/* TAB 1: NOTES LIST + GOOGLE COLAB CELL EDITOR */}
              {activeTab === 'notes' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  {/* Notes List (Hidden on mobile while editing) */}
                  <div
                    className={`${
                      mobileNotesView === 'editor' ? 'hidden lg:block' : 'block'
                    } lg:col-span-4 bg-[#FAF8F3] border border-[#DCD5C7] rounded-lg p-3 space-y-2.5`}
                  >
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#6E665B] absolute left-2.5 top-2.5" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari..."
                        className="w-full pl-8 pr-3 py-1.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-xs text-[#221F1B] focus:border-[#221F1B] focus:ring-2 focus:ring-[#221F1B]/25"
                      />
                    </div>

                    {activeProject.members.length > 1 && (
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => setAuthorFilter('ALL')}
                          className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                            authorFilter === 'ALL'
                              ? 'bg-[#221F1B] text-[#FAF8F3]'
                              : 'bg-[#F4F1EA] text-[#3D3831]'
                          }`}
                        >
                          Semua ({projectNotes.length})
                        </button>
                        {activeProject.members.map((m) => (
                          <button
                            key={m.user_id}
                            type="button"
                            onClick={() => setAuthorFilter(m.user_id)}
                            className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                              authorFilter === m.user_id
                                ? 'bg-[#221F1B] text-[#FAF8F3]'
                                : 'bg-[#F4F1EA] text-[#3D3831]'
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{
                                backgroundColor: getMemberColorInProject(
                                  activeProject.members,
                                  m.user_id,
                                  m.color_hex
                                ),
                              }}
                            />
                            {m.full_name.split(' ')[0]}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="space-y-2 max-h-[65vh] lg:max-h-[640px] overflow-y-auto pr-0.5">
                      {filteredProjectNotes.map((n) => {
                        const isSelected = activeNote?.id === n.id;
                        const noteColor = getMemberColorInProject(
                          activeProject.members,
                          n.author_id,
                          n.author_color
                        );
                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              setActiveNoteId(n.id);
                              setMobileNotesView('editor');
                            }}
                            className={`w-full text-left p-2.5 rounded-md border transition cursor-pointer ${
                              isSelected
                                ? 'bg-[#EAE5D9] border-[#221F1B]'
                                : 'bg-[#F4F1EA] border-[#DCD5C7] hover:bg-[#EAE5D9]/60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-white"
                                style={{ backgroundColor: noteColor }}
                              >
                                {n.author_name.split(' ')[0]}
                              </span>
                              <span className="text-[10px] font-ethno-mono text-[#6E665B]">
                                {n.observed_at.slice(0, 10)}
                              </span>
                            </div>
                            <h4 className="text-xs font-semibold text-[#221F1B] line-clamp-2 leading-snug">
                              {n.title}
                            </h4>
                            {n.observation_text && (
                              <p className="text-[11px] font-ethno-serif text-[#3D3831] line-clamp-2 mt-1">
                                {n.observation_text}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Colab-Style Cell Editor */}
                  <div
                    className={`${
                      mobileNotesView === 'list' ? 'hidden lg:block' : 'block'
                    } lg:col-span-8`}
                  >
                    {activeNote ? (
                      <FieldnoteEditor
                        key={activeNote.id}
                        note={activeNote}
                        attachments={allAttachments.filter(
                          (a) => a.note_id === activeNote.id
                        )}
                        relatedNotes={activeNoteRelatedRefs}
                        currentUser={currentUser}
                        isPersonalArchive={activeProject.is_personal_archive_from_team}
                        onNoteUpdated={loadAllFromDb}
                        onDeleteNote={handleDeleteNote}
                        onNavigateToRelatedNote={(noteId) => {
                          const target = allNotes.find((n) => n.id === noteId);
                          if (target) {
                            const targetProj = projects.find(
                              (p) => p.id === target.project_id
                            );
                            if (targetProj) {
                              setActiveVault(
                                targetProj.is_team_lobby ? 'team' : 'personal'
                              );
                            }
                            setActiveProjectId(target.project_id);
                            setActiveNoteId(target.id);
                            setMobileNotesView('editor');
                          }
                        }}
                        onBackToMobileList={() => setMobileNotesView('list')}
                      />
                    ) : (
                      <div className="bg-[#FAF8F3] border border-[#DCD5C7] rounded-lg p-8 text-center text-xs text-[#6E665B]">
                        Pilih catatan atau klik <strong>Catatan Baru</strong>.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: GRAPH VIEW */}
              {activeTab === 'graph' && (
                <GraphWorkspaceView
                  project={activeProject}
                  projectNotes={projectNotes}
                  allUserNotes={allNotes.filter((n) => n.author_id === currentUser.id)}
                  links={allLinks}
                  currentUser={currentUser}
                  onSelectNoteToRead={(noteId) => {
                    const target = allNotes.find((n) => n.id === noteId);
                    if (target) {
                      const targetProj = projects.find(
                        (p) => p.id === target.project_id
                      );
                      if (targetProj) {
                        setActiveVault(
                          targetProj.is_team_lobby ? 'team' : 'personal'
                        );
                      }
                      setActiveProjectId(target.project_id);
                    }
                    setActiveNoteId(noteId);
                    setActiveTab('notes');
                    setMobileNotesView('editor');
                  }}
                  onRefreshData={loadAllFromDb}
                />
              )}

              {/* TAB 3: FOLDER AI SUMMARY & BIBLIOGRAPHY */}
              {activeTab === 'ai' && (
                <FolderAiPanel project={activeProject} notes={projectNotes} />
              )}

              {/* TAB 4: RINGKASAN TIM (TEAM DIGEST) */}
              {activeTab === 'digest' && (
                <TeamDigestView
                  project={activeProject}
                  notes={projectNotes}
                  links={allLinks.filter((l) => l.project_id === activeProject.id)}
                  onOpenNote={(noteId) => {
                    setActiveNoteId(noteId);
                    setActiveTab('notes');
                    setMobileNotesView('editor');
                  }}
                />
              )}

              {/* STICKY MOBILE BOTTOM BAR */}
              <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FAF8F3]/95 backdrop-blur-xs border-t border-[#221F1B] px-2 pt-1.5 pb-safe grid grid-cols-4 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('notes');
                    setMobileNotesView('list');
                  }}
                  className={`py-2 rounded flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                    activeTab === 'notes'
                      ? 'bg-[#221F1B] text-[#FAF8F3]'
                      : 'text-[#3D3831]'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  <span>Catatan</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('graph')}
                  className={`py-2 rounded flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                    activeTab === 'graph'
                      ? 'bg-[#221F1B] text-[#FAF8F3]'
                      : 'text-[#3D3831]'
                  }`}
                >
                  <Network className="w-4 h-4" />
                  <span>Graph</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('ai')}
                  className={`py-2 rounded flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                    activeTab === 'ai'
                      ? 'bg-[#221F1B] text-[#FAF8F3]'
                      : 'text-[#3D3831]'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>AI Pustaka</span>
                </button>

                {!activeProject.is_personal_archive_from_team && (
                  <button
                    type="button"
                    onClick={handleCreateNewNote}
                    className="py-2 rounded bg-[#A8431F] text-[#FAF8F3] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold"
                  >
                    <Plus className="w-4 h-4" />
                    <span>+ Baru</span>
                  </button>
                )}
              </nav>
            </main>
          )}
        </div>
      </div>

      {/* MODAL 1: CREATE FOLDER / LOBBY */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-folder-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreateModal(null);
          }}
        >
          <div className="bg-[#FAF8F3] border-t sm:border border-[#221F1B] rounded-t-xl sm:rounded-lg max-w-md w-full p-5 sm:p-6 pb-safe shadow-xl">
            <h3
              id="create-folder-modal-title"
              className="text-base sm:text-lg font-ethno-serif font-semibold text-[#221F1B] mb-2"
            >
              {showCreateModal === 'team' ? 'Buat Lobby Tim (Lokal Browser)' : 'Buat Folder Pribadi'}
            </h3>
            {showCreateModal === 'team' && (
              <p className="text-[11px] text-[#6E665B] mb-3 leading-relaxed">
                Mode prototipe lokal: kode lobby ini hanya berlaku di profil browser ini (mendukung sinkronisasi antar-tab via BroadcastChannel, belum sinkronisasi cloud antar-perangkat).
              </p>
            )}

            <form onSubmit={handleCreateProject} className="space-y-3.5 text-xs">
              <div>
                <label
                  htmlFor="new-proj-title"
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Nama Folder
                </label>
                <input
                  id="new-proj-title"
                  type="text"
                  required
                  value={newProjTitle}
                  onChange={(e) => setNewProjTitle(e.target.value)}
                  placeholder="Nama folder"
                  className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B]"
                />
              </div>

              <div>
                <label
                  htmlFor="new-proj-location"
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Lokasi
                </label>
                <input
                  id="new-proj-location"
                  type="text"
                  required
                  value={newProjLocation}
                  onChange={(e) => setNewProjLocation(e.target.value)}
                  placeholder="Lokasi"
                  className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B]"
                />
              </div>

              <div>
                <label
                  htmlFor="new-proj-desc"
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Deskripsi
                </label>
                <textarea
                  id="new-proj-desc"
                  rows={2}
                  value={newProjDesc}
                  onChange={(e) => setNewProjDesc(e.target.value)}
                  placeholder="Deskripsi"
                  className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B] font-ethno-serif"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(null)}
                  className="px-3.5 py-2 rounded border border-[#DCD5C7] text-[#3D3831] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-[#221F1B] text-[#FAF8F3] font-semibold cursor-pointer"
                >
                  {showCreateModal === 'team' ? 'Buat Lobby' : 'Buat Folder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: JOIN LOBBY VIA CODE */}
      {showJoinModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="join-lobby-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowJoinModal(false);
          }}
        >
          <div className="bg-[#FAF8F3] border-t sm:border border-[#221F1B] rounded-t-xl sm:rounded-lg max-w-md w-full p-5 sm:p-6 pb-safe shadow-xl">
            <h3
              id="join-lobby-modal-title"
              className="text-base sm:text-lg font-ethno-serif font-semibold text-[#221F1B] mb-2"
            >
              Gabung Lobby via Kode
            </h3>
            <p className="text-[11px] text-[#6E665B] mb-3 leading-relaxed">
              Masukkan kode lobby yang tersimpan di browser ini (contoh demo: <span className="font-ethno-mono font-semibold text-[#221F1B]">KRGK-26</span> atau <span className="font-ethno-mono font-semibold text-[#221F1B]">PASR-09</span>).
            </p>

            <form onSubmit={handleJoinLobbyByCode} className="space-y-3.5 text-xs">
              <div>
                <label
                  htmlFor="join-lobby-code"
                  className="block font-medium text-[#3D3831] mb-1"
                >
                  Kode Lobby
                </label>
                <input
                  id="join-lobby-code"
                  type="text"
                  required
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="Kode"
                  className="w-full px-3 py-2.5 rounded bg-[#F4F1EA] border border-[#221F1B] text-base font-ethno-mono uppercase tracking-widest text-center text-[#221F1B]"
                />
              </div>

              {joinError && (
                <div role="alert" className="p-2.5 rounded bg-[#F9E3E3] text-[#B83A3A] text-xs">
                  {joinError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowJoinModal(false)}
                  className="px-3.5 py-2 rounded border border-[#DCD5C7] text-[#3D3831] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-[#A8431F] hover:bg-[#8F3718] text-[#FAF8F3] font-semibold cursor-pointer"
                >
                  Gabung
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: SETTINGS */}
      {showSettingsModal && (
        <SettingsModal
          currentUser={currentUser}
          onClose={() => setShowSettingsModal(false)}
          onProfileUpdated={async (updated) => {
            setCurrentUser(updated);
            await loadAllFromDb();
          }}
          onDataRestored={async () => {
            await loadAllFromDb();
            showToast('Cadangan JSON berhasil dipulihkan.');
          }}
          onResetDemoData={async () => {
            clearAllEmergencyDrafts();
            clearGeminiKey();
            clearExternalAiConsent();
            await ensureSeedData(true);
            await loadAllFromDb();
            setActiveProjectId(null);
            setActiveNoteId(null);
            setShowSettingsModal(false);
            showToast('Data awal dipulihkan & kunci sesi dibersihkan.');
          }}
          onLogout={handleLogout}
        />
      )}
    </div>
    </FieldnotesTourProvider>
  );
};
