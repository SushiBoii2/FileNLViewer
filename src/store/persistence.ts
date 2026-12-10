import type {
  Bookmark,
  FolderView,
  LayoutSnapshot,
  RecentFolder,
  Settings,
  Tab,
} from '../types';
import { defaultFilter } from '../utils/fileTypes';

export const STORAGE_KEY = 'graph-explorer.state.v4';

export const DEFAULT_SETTINGS: Settings = {
  showHidden: false,
  animate: true,
  thumbnails: true,
  snapToGrid: false,
  gridSize: 20,
  spacing: 'comfortable',
  wordWrap: false,
  minimap: true,
};

export interface PersistedState {
  version: 4;
  tabs: Tab[];
  activeTabId: string;
  views: Record<string, FolderView>;
  layoutSnapshots: Record<string, LayoutSnapshot[]>;
  bookmarks: Bookmark[];
  recents: RecentFolder[];
  recentFiles: string[];
  settings: Settings;
  inspectorOpen: boolean;
  inspectorWidth: number;
  sidebarOpen: boolean;
}

export function emptyView(): FolderView {
  return { expanded: [], positions: {}, customEdges: [] };
}

function validTab(tab: unknown): tab is Tab {
  if (!tab || typeof tab !== 'object') return false;
  const candidate = tab as Tab;
  return (
    typeof candidate.id === 'string' &&
    (candidate.type === 'graph' || candidate.type === 'editor' || candidate.type === 'preview')
  );
}

/** Read the last session. Corrupt or outdated data is ignored, never fatal. */
export function loadPersisted(): PersistedState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedState;
    if (!parsed || parsed.version !== 4) return null;
    const tabs = Array.isArray(parsed.tabs) ? parsed.tabs.filter(validTab) : [];
    return {
      version: 4,
      tabs: tabs.map((tab) => {
        if (tab.type === 'editor') return { ...tab, dirty: false };
        if (tab.type === 'graph') return { ...tab, filter: { ...defaultFilter(), ...(tab.filter ?? {}) } };
        return tab;
      }),
      activeTabId: typeof parsed.activeTabId === 'string' ? parsed.activeTabId : '',
      views: parsed.views && typeof parsed.views === 'object' ? parsed.views : {},
      layoutSnapshots:
        parsed.layoutSnapshots && typeof parsed.layoutSnapshots === 'object' ? parsed.layoutSnapshots : {},
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
      recents: Array.isArray(parsed.recents) ? parsed.recents.slice(0, 20) : [],
      recentFiles: Array.isArray(parsed.recentFiles) ? parsed.recentFiles.slice(0, 20) : [],
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      inspectorOpen: parsed.inspectorOpen !== false,
      inspectorWidth:
        typeof parsed.inspectorWidth === 'number' ? Math.min(640, Math.max(260, parsed.inspectorWidth)) : 320,
      sidebarOpen: parsed.sidebarOpen !== false,
    };
  } catch {
    return null;
  }
}

function pruneViews(state: PersistedState): Record<string, FolderView> {
  const keep = new Set<string>([
    ...state.recents.slice(0, 12).map((recent) => recent.path),
    ...state.bookmarks.map((bookmark) => bookmark.path),
    ...state.tabs.filter((tab) => tab.type === 'graph').map((tab) => tab.rootPath),
  ]);
  const entries = Object.entries(state.views);
  const selected: [string, FolderView][] = [];
  for (const entry of entries) {
    if (keep.has(entry[0])) selected.push(entry);
  }
  const trimmed: Record<string, FolderView> = {};
  for (const [key, view] of selected) {
    const positions = Object.fromEntries(Object.entries(view.positions).slice(0, 2000));
    trimmed[key] = {
      expanded: view.expanded.slice(0, 500),
      positions,
      customEdges: view.customEdges.slice(0, 200),
    };
  }
  return trimmed;
}

export function savePersisted(state: PersistedState): void {
  try {
    const views = pruneViews(state);
    const payload = JSON.stringify({ ...state, views });
    localStorage.setItem(STORAGE_KEY, payload);
  } catch {
    // Storage can be full or disabled. The app keeps working without it.
    try {
      const views = pruneViews(state);
      const trimmed = Object.fromEntries(
        Object.entries(views)
          .slice(0, 24)
          .map(([key, view]) => [
            key,
            { ...view, positions: Object.fromEntries(Object.entries(view.positions).slice(0, 400)) },
          ]),
      );
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, views: trimmed }));
    } catch {
      /* ignore */
    }
  }
}

export function clearPersisted(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
