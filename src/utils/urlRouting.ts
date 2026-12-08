import type { ActiveVaultType } from '../components/ZoteroSidebar';

export type WorkspaceTab = 'notes' | 'graph' | 'ai' | 'digest';

export interface RouteState {
  vault: ActiveVaultType;
  projectId: string | null;
  tab: WorkspaceTab;
  noteId: string | null;
  showPersonalGraph: boolean;
}

const VALID_TABS = new Set<WorkspaceTab>(['notes', 'graph', 'ai', 'digest']);

export function parseRoutePath(pathname: string): RouteState {
  const segments = pathname
    .split('/')
    .map((s) => decodeURIComponent(s.trim()))
    .filter(Boolean);

  const defaultState: RouteState = {
    vault: 'team',
    projectId: null,
    tab: 'notes',
    noteId: null,
    showPersonalGraph: false,
  };

  if (segments.length === 0) return defaultState;

  const vaultSeg = segments[0];
  if (vaultSeg !== 'personal' && vaultSeg !== 'team') {
    return defaultState;
  }

  const vault: ActiveVaultType = vaultSeg;

  // /personal/graph
  if (vault === 'personal' && segments[1] === 'graph') {
    return {
      vault: 'personal',
      projectId: null,
      tab: 'notes',
      noteId: null,
      showPersonalGraph: true,
    };
  }

  // /:vault/project/:projectId(/:tab(/:noteId))
  if (segments[1] === 'project' && segments[2]) {
    const projectId = segments[2];
    const maybeTab = segments[3] as WorkspaceTab | undefined;
    const tab: WorkspaceTab =
      maybeTab && VALID_TABS.has(maybeTab) ? maybeTab : 'notes';
    const noteId = tab === 'notes' && segments[4] ? segments[4] : null;

    return {
      vault,
      projectId,
      tab,
      noteId,
      showPersonalGraph: false,
    };
  }

  return {
    vault,
    projectId: null,
    tab: 'notes',
    noteId: null,
    showPersonalGraph: false,
  };
}

export function buildRoutePath(state: RouteState): string {
  const vault = state.vault === 'personal' ? 'personal' : 'team';

  if (!state.projectId) {
    if (vault === 'personal' && state.showPersonalGraph) {
      return '/personal/graph';
    }
    return `/${vault}`;
  }

  const encodedProj = encodeURIComponent(state.projectId);
  if (state.tab === 'notes') {
    if (state.noteId) {
      return `/${vault}/project/${encodedProj}/notes/${encodeURIComponent(state.noteId)}`;
    }
    return `/${vault}/project/${encodedProj}/notes`;
  }

  return `/${vault}/project/${encodedProj}/${state.tab}`;
}
