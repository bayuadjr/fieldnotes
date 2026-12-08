import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  Users,
  KeyRound,
  Network,
  Tag,
  FileText,
  X,
  Lock,
  Layers,
} from 'lucide-react';
import type { FieldNote, ProjectFolder } from '../types/fieldnotes';

export type ActiveVaultType = 'personal' | 'team';

interface ZoteroSidebarProps {
  activeVault: ActiveVaultType;
  onSwitchVault: (vault: ActiveVaultType) => void;
  personalProjects: ProjectFolder[];
  teamProjects: ProjectFolder[];
  allNotes: FieldNote[];
  activeProjectId: string | null;
  activeNoteId: string | null;
  showPersonalGraph: boolean;
  selectedTagFilter: string | null;
  onSelectProject: (projectId: string) => void;
  onSelectNoteInProject: (projectId: string, noteId: string) => void;
  onSelectPersonalGraph: () => void;
  onSelectTagFilter: (tag: string | null) => void;
  onOpenCreateProject: (mode: 'solo' | 'team') => void;
  onOpenJoinLobby: () => void;
  isMobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
}

export const ZoteroSidebar: React.FC<ZoteroSidebarProps> = ({
  activeVault,
  onSwitchVault,
  personalProjects,
  teamProjects,
  allNotes,
  activeProjectId,
  activeNoteId,
  showPersonalGraph,
  selectedTagFilter,
  onSelectProject,
  onSelectNoteInProject,
  onSelectPersonalGraph,
  onSelectTagFilter,
  onOpenCreateProject,
  onOpenJoinLobby,
  isMobileDrawerOpen,
  onCloseMobileDrawer,
}) => {
  const [vaultMenuOpen, setVaultMenuOpen] = useState(false);
  const [expandedFolderIds, setExpandedFolderIds] = useState<Record<string, boolean>>({});
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(min-width: 1024px)').matches
      : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!isMobileDrawerOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobileDrawer();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileDrawerOpen, onCloseMobileDrawer]);

  const visibleProjects =
    activeVault === 'personal' ? personalProjects : teamProjects;

  const visibleProjectIds = useMemo(
    () => new Set(visibleProjects.map((p) => p.id)),
    [visibleProjects]
  );

  // Zotero-style Tag Selector scoped strictly to the active Vault
  const vaultTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of allNotes) {
      if (!visibleProjectIds.has(n.project_id)) continue;
      for (const t of n.tags) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20);
  }, [allNotes, visibleProjectIds]);

  const toggleExpandFolder = (projId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedFolderIds((prev) => ({ ...prev, [projId]: !prev[projId] }));
  };

  const sidebarContent = (
    <aside className="w-72 lg:w-64 shrink-0 bg-[#FAF8F3] border-r border-[#DCD5C7] flex flex-col h-full select-none">
      {/* ================================================================ */}
      {/* OBSIDIAN-STYLE SEPARATE VAULT SWITCHER (VAULT PRIBADI vs TIM)    */}
      {/* ================================================================ */}
      <div className="p-3 border-b border-[#DCD5C7] bg-[#F4F1EA] relative">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            data-tour="vault-switcher"
            aria-expanded={vaultMenuOpen}
            aria-haspopup="menu"
            onClick={() => setVaultMenuOpen((o) => !o)}
            className="flex-1 px-2.5 py-2 rounded-md bg-[#FAF8F3] border border-[#221F1B] hover:bg-white text-left flex items-center justify-between gap-2 cursor-pointer transition"
          >
            <div className="flex items-center gap-2 min-w-0">
              {activeVault === 'personal' ? (
                <Lock className="w-3.5 h-3.5 text-[#2B5B84] shrink-0" />
              ) : (
                <Users className="w-3.5 h-3.5 text-[#A8431F] shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#221F1B] truncate">
                  {activeVault === 'personal' ? 'Vault Pribadi' : 'Vault Tim'}
                </div>
                <div className="text-[10px] font-ethno-mono text-[#6E665B]">
                  {visibleProjects.length} folder
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#6E665B] shrink-0 transition-transform ${
                vaultMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={onCloseMobileDrawer}
            className="lg:hidden p-1.5 rounded text-[#6E665B] hover:text-[#221F1B]"
            aria-label="Tutup menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Vault Switcher Dropdown (Completely Separate Vaults) */}
        {vaultMenuOpen && (
          <div className="absolute left-3 right-3 top-[62px] z-40 bg-[#FAF8F3] border border-[#221F1B] rounded-md shadow-lg p-1.5 space-y-1">
            <button
              type="button"
              onClick={() => {
                onSwitchVault('personal');
                setVaultMenuOpen(false);
              }}
              className={`w-full px-2.5 py-2 rounded text-left text-xs flex items-center justify-between cursor-pointer ${
                activeVault === 'personal'
                  ? 'bg-[#221F1B] text-[#FAF8F3] font-semibold'
                  : 'text-[#221F1B] hover:bg-[#EAE5D9]'
              }`}
            >
              <span className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5" />
                Vault Pribadi
              </span>
              <span className="text-[10px] font-ethno-mono opacity-80">
                {personalProjects.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSwitchVault('team');
                setVaultMenuOpen(false);
              }}
              className={`w-full px-2.5 py-2 rounded text-left text-xs flex items-center justify-between cursor-pointer ${
                activeVault === 'team'
                  ? 'bg-[#221F1B] text-[#FAF8F3] font-semibold'
                  : 'text-[#221F1B] hover:bg-[#EAE5D9]'
              }`}
            >
              <span className="flex items-center gap-2">
                <Users className="w-3.5 h-3.5" />
                Vault Tim (Sharing)
              </span>
              <span className="text-[10px] font-ethno-mono opacity-80">
                {teamProjects.length}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* ================================================================ */}
      {/* VAULT QUICK ACTIONS (ONLY FOR ACTIVE VAULT)                      */}
      {/* ================================================================ */}
      <div className="px-3 py-2.5 border-b border-[#DCD5C7] flex flex-wrap gap-1.5">
        {activeVault === 'personal' ? (
          <>
            <button
              type="button"
              onClick={() => {
                onOpenCreateProject('solo');
                onCloseMobileDrawer();
              }}
              className="flex-1 px-2.5 py-1.5 rounded bg-[#221F1B] text-[#FAF8F3] hover:bg-[#3D3831] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Folder Baru
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectPersonalGraph();
                onCloseMobileDrawer();
              }}
              className={`px-2.5 py-1.5 rounded text-xs font-medium flex items-center gap-1 cursor-pointer border ${
                showPersonalGraph && !activeProjectId
                  ? 'bg-[#EAE5D9] border-[#221F1B] text-[#221F1B]'
                  : 'bg-[#F4F1EA] border-[#DCD5C7] text-[#3D3831] hover:bg-[#EAE5D9]'
              }`}
              title="Graph Lintas Folder Pribadi"
            >
              <Network className="w-3.5 h-3.5 text-[#C85A32]" />
              Graph
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                onOpenCreateProject('team');
                onCloseMobileDrawer();
              }}
              className="flex-1 px-2 py-1.5 rounded bg-[#221F1B] text-[#FAF8F3] hover:bg-[#3D3831] text-xs font-medium flex items-center justify-center gap-1 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Lobby Baru
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenJoinLobby();
                onCloseMobileDrawer();
              }}
              className="px-2.5 py-1.5 rounded bg-[#A8431F] text-[#FAF8F3] hover:bg-[#8F3718] text-xs font-medium flex items-center gap-1 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Kode
            </button>
          </>
        )}
      </div>

      {/* ================================================================ */}
      {/* ZOTERO / OBSIDIAN EXPANDABLE FOLDER TREE                         */}
      {/* ================================================================ */}
      <div data-tour="sidebar-tree" className="flex-1 overflow-y-auto p-2 space-y-1">
        <div className="px-2 py-1 text-[10px] font-ethno-mono uppercase tracking-wider text-[#6E665B] flex items-center gap-1.5">
          <Layers className="w-3 h-3" />
          {activeVault === 'personal' ? 'Koleksi Pribadi' : 'Koleksi Lobby Tim'}
        </div>

        {visibleProjects.length === 0 ? (
          <div className="px-3 py-4 text-xs text-[#6E665B] text-center">
            {activeVault === 'personal'
              ? 'Belum ada folder di Vault Pribadi.'
              : 'Belum tergabung di Lobby Tim.'}
          </div>
        ) : (
          visibleProjects.map((proj) => {
            const pNotes = allNotes.filter((n) => n.project_id === proj.id);
            const isActiveProj = activeProjectId === proj.id;
            const isExpanded = expandedFolderIds[proj.id] ?? isActiveProj;

            return (
              <div key={proj.id} className="space-y-0.5">
                <div
                  className={`w-full px-1.5 py-1 rounded-md text-xs flex items-center justify-between gap-1 transition ${
                    isActiveProj
                      ? 'bg-[#EAE5D9] text-[#221F1B] font-semibold'
                      : 'text-[#3D3831] hover:bg-[#F4F1EA]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => toggleExpandFolder(proj.id, e)}
                    aria-label={isExpanded ? `Ciutkan ${proj.title}` : `Buka daftar catatan ${proj.title}`}
                    aria-expanded={isExpanded}
                    className="p-1 rounded hover:bg-[#DCD5C7]/60 text-[#6E665B] shrink-0 cursor-pointer"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onSelectProject(proj.id);
                      setExpandedFolderIds((prev) => ({ ...prev, [proj.id]: true }));
                      onCloseMobileDrawer();
                    }}
                    className="flex-1 min-w-0 py-0.5 text-left flex items-center justify-between gap-1.5 cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <Folder
                        className={`w-3.5 h-3.5 shrink-0 ${
                          proj.is_team_lobby ? 'text-[#A8431F]' : 'text-[#2B5B84]'
                        }`}
                      />
                      <span className="truncate">{proj.title}</span>
                    </span>

                    <span className="flex items-center gap-1 shrink-0">
                      {proj.lobby_code && (
                        <span className="text-[10px] font-ethno-mono px-1 py-0.2 rounded bg-[#F5E3DC] text-[#A8431F] font-semibold">
                          {proj.lobby_code}
                        </span>
                      )}
                      <span className="text-[10px] font-ethno-mono text-[#6E665B]">
                        {pNotes.length}
                      </span>
                    </span>
                  </button>
                </div>

                {/* Nested Notes inside Folder (Obsidian/Zotero Tree) */}
                {isExpanded && pNotes.length > 0 && (
                  <div className="ml-4 pl-2 border-l border-[#DCD5C7] space-y-0.5 py-0.5">
                    {pNotes.map((n) => {
                      const isNoteActive = isActiveProj && activeNoteId === n.id;
                      return (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            onSelectNoteInProject(proj.id, n.id);
                            onCloseMobileDrawer();
                          }}
                          className={`w-full text-left px-2 py-1 rounded text-[11px] flex items-center gap-1.5 cursor-pointer transition ${
                            isNoteActive
                              ? 'bg-[#221F1B] text-[#FAF8F3] font-medium'
                              : 'text-[#3D3831] hover:bg-[#F4F1EA]'
                          }`}
                        >
                          <FileText className="w-3 h-3 shrink-0 opacity-70" />
                          <span className="truncate">{n.title}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* ================================================================ */}
      {/* ZOTERO-STYLE BOTTOM TAG SELECTOR                                 */}
      {/* ================================================================ */}
      <div data-tour="sidebar-tags" className="p-3 border-t border-[#DCD5C7] bg-[#F4F1EA]/80 max-h-40 overflow-y-auto">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[10px] font-ethno-mono uppercase tracking-wider text-[#6E665B] flex items-center gap-1">
            <Tag className="w-3 h-3" />
            Tag Vault
          </span>
          {selectedTagFilter && (
            <button
              type="button"
              onClick={() => onSelectTagFilter(null)}
              className="text-[10px] underline text-[#A8431F] font-medium cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>

        {vaultTags.length === 0 ? (
          <div className="text-[11px] text-[#6E665B]">Belum ada tag.</div>
        ) : (
          <div className="flex flex-wrap gap-1">
            {vaultTags.map(([tag, count]) => {
              const isSelected = selectedTagFilter === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    onSelectTagFilter(isSelected ? null : tag);
                    onCloseMobileDrawer();
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] font-ethno-mono transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#221F1B] text-[#FAF8F3]'
                      : 'bg-[#FAF8F3] border border-[#DCD5C7] text-[#3D3831] hover:bg-[#EAE5D9]'
                  }`}
                >
                  #{tag} <span className="opacity-60">{count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );

  // Render only one sidebar instance at a time so hidden desktop nodes never
  // shadow document.querySelector() for @reactour/tour on mobile.
  if (isDesktop) {
    return (
      <div className="hidden lg:flex h-[calc(100vh-53px)] sticky top-[53px]">
        {sidebarContent}
      </div>
    );
  }

  return isMobileDrawerOpen ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Navigasi Vault dan Folder"
      className="lg:hidden fixed inset-0 z-50 flex"
    >
      <div
        className="fixed inset-0 bg-black/45"
        onClick={onCloseMobileDrawer}
      />
      <div className="relative z-10 h-full">{sidebarContent}</div>
    </div>
  ) : null;
};
