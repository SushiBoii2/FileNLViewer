import { getBackend, backendMode } from '../backend';
import { describeError } from '../backend/api';
import { classify, canEdit, defaultFilter, previewKind } from '../utils/fileTypes';
import { baseName, isWithin, joinPath, parentOf, samePath, sanitizeName } from '../utils/path';
import type {
  BackendInfo,
  Bookmark,
  ContextMenuState,
  Drive,
  EditorTab,
  FileKind,
  FilterState,
  FolderView,
  FsChangeEvent,
  FsEntry,
  GraphTab,
  LayoutSnapshot,
  ListingState,
  ModalState,
  PreviewTab,
  QuickLocation,
  RecentFolder,
  Settings,
  SortMode,
  Tab,
  Toast,
  Viewport,
} from '../types';
import { DEFAULT_SETTINGS, emptyView, loadPersisted, savePersisted, type PersistedState } from './persistence';
import { clearDraft, loadDraft, renameDraft } from './drafts';

export interface FocusRequest {
  path: string;
  tick: number;
}

export interface AppState {
  phase: 'boot' | 'ready' | 'unsupported' | 'error';
  backendMode: 'desktop' | 'preview' | 'unavailable';
  info: BackendInfo | null;
  bootError: string | null;
  drives: Drive[];
  quick: QuickLocation[];
  tabs: Tab[];
  activeTabId: string;
  /** Last graph tab in front; keeps graph actions usable while a file is open. */
  activeGraphTabId: string;
  views: Record<string, FolderView>;
  listings: Record<string, ListingState>;
  layoutSnapshots: Record<string, LayoutSnapshot[]>;
  bookmarks: Bookmark[];
  recents: RecentFolder[];
  recentFiles: string[];
  settings: Settings;
  clipboard: { paths: string[]; mode: 'copy' | 'cut' } | null;
  inspectorOpen: boolean;
  inspectorWidth: number;
  sidebarOpen: boolean;
  search: string;
  focus: FocusRequest | null;
  linkSource: string | null;
  modal: ModalState | null;
  contextMenu: ContextMenuState | null;
  toasts: Toast[];
  diskChanges: Record<string, number>;
  saveAsRequest: { tabId: string; tick: number } | null;
  watcherCount: number;
  loadingCount: number;
}

function uid(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now().toString(36)}${random}`;
}

function initialState(): AppState {
  const persisted = loadPersisted();
  const mode = backendMode();
  return {
    phase: mode === 'unavailable' ? 'unsupported' : 'boot',
    backendMode: mode,
    info: null,
    bootError: null,
    drives: [],
    quick: [],
    tabs: persisted?.tabs ?? [],
    activeTabId: persisted?.activeTabId ?? '',
    activeGraphTabId:
      persisted?.tabs.find((tab) => tab.id === persisted.activeTabId && tab.type === 'graph')?.id ??
      persisted?.tabs.find((tab) => tab.type === 'graph')?.id ??
      '',
    views: persisted?.views ?? {},
    listings: {},
    layoutSnapshots: persisted?.layoutSnapshots ?? {},
    bookmarks: persisted?.bookmarks ?? [],
    recents: persisted?.recents ?? [],
    recentFiles: persisted?.recentFiles ?? [],
    settings: persisted?.settings ?? { ...DEFAULT_SETTINGS },
    clipboard: null,
    inspectorOpen: persisted?.inspectorOpen ?? true,
    inspectorWidth: persisted?.inspectorWidth ?? 320,
    sidebarOpen: persisted?.sidebarOpen ?? true,
    search: '',
    focus: null,
    linkSource: null,
    modal: null,
    contextMenu: null,
    toasts: [],
    diskChanges: {},
    saveAsRequest: null,
    watcherCount: 0,
    loadingCount: 0,
  };
}

const emptyListing = (): ListingState => ({
  status: 'idle',
  entries: [],
  parent: null,
  canonical: null,
  truncated: false,
  total: 0,
  error: null,
});

function makeGraphTab(path: string): GraphTab {
  return {
    id: uid('graph'),
    type: 'graph',
    rootPath: path,
    title: baseName(path) || path,
    history: [path],
    historyIndex: 0,
    viewport: { x: 90, y: 70, zoom: 1 },
    selection: [],
    hidden: [],
    filter: defaultFilter(),
    isolated: null,
    sort: 'name',
  };
}

function remapValue(value: string, oldPath: string, newPath: string): string {
  if (value === oldPath) return newPath;
  if (isWithin(value, oldPath)) return `${newPath}${value.slice(oldPath.length)}`;
  return value;
}

function remapMap<T>(record: Record<string, T>, oldPath: string, newPath: string): Record<string, T> {
  const next: Record<string, T> = {};
  for (const [key, value] of Object.entries(record)) {
    if (isWithin(key, oldPath)) next[remapValue(key, oldPath, newPath)] = value;
    else next[key] = value;
  }
  return next;
}

function remapPositions(
  positions: Record<string, { x: number; y: number }>,
  oldPath: string,
  newPath: string,
): Record<string, { x: number; y: number }> {
  const next: Record<string, { x: number; y: number }> = {};
  for (const [key, value] of Object.entries(positions)) {
    next[remapValue(key, oldPath, newPath)] = value;
  }
  return next;
}

function updateRecentList(recents: RecentFolder[], path: string): RecentFolder[] {
  const next = recents.filter((recent) => !samePath(recent.path, path));
  next.unshift({ path, name: baseName(path) || path, at: Date.now() });
  return next.slice(0, 16);
}

export class Store {
  private state: AppState = initialState();
  private listeners = new Set<() => void>();
  private booted = false;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private watchTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private watchDirs = new Set<string>();
  private pendingRefresh = new Set<string>();
  private loadingTokens = new Map<string, number>();
  private unlisten: (() => void) | null = null;
  private contextSeq = 0;

  getState = (): AppState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  private setState(patch: Partial<AppState>): void {
    this.state = { ...this.state, ...patch };
    this.emit();
    this.schedulePersist();
  }

  private backend() {
    return getBackend();
  }

  private schedulePersist(): void {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => this.flushPersist(), 350);
  }

  flushPersist(): void {
    if (this.state.phase !== 'ready') return;
    const payload: PersistedState = {
      version: 4,
      tabs: this.state.tabs,
      activeTabId: this.state.activeTabId,
      views: this.state.views,
      layoutSnapshots: this.state.layoutSnapshots,
      bookmarks: this.state.bookmarks,
      recents: this.state.recents,
      recentFiles: this.state.recentFiles,
      settings: this.state.settings,
      inspectorOpen: this.state.inspectorOpen,
      inspectorWidth: this.state.inspectorWidth,
      sidebarOpen: this.state.sidebarOpen,
    };
    savePersisted(payload);
  }

  activeTab(): Tab | null {
    return this.state.tabs.find((tab) => tab.id === this.state.activeTabId) ?? null;
  }

  activeGraphTab(): GraphTab | null {
    const tab = this.activeTab();
    if (tab?.type === 'graph') return tab;
    return (
      this.state.tabs.find(
        (candidate): candidate is GraphTab =>
          candidate.type === 'graph' && candidate.id === this.state.activeGraphTabId,
      ) ??
      this.state.tabs.find((candidate): candidate is GraphTab => candidate.type === 'graph') ??
      null
    );
  }

  view(rootPath: string): FolderView {
    return this.state.views[rootPath] ?? emptyView();
  }

  private patchTab(tabId: string, patch: Partial<GraphTab>): void {
    this.setState({
      tabs: this.state.tabs.map((tab) =>
        tab.id === tabId && tab.type === 'graph' ? { ...tab, ...patch } : tab,
      ),
    });
  }

  private patchView(rootPath: string, updater: (view: FolderView) => FolderView): void {
    const next = updater(this.view(rootPath));
    this.setState({ views: { ...this.state.views, [rootPath]: next } });
  }

  notify(message: string, tone: Toast['tone'] = 'info'): void {
    this.toast(message, tone);
  }

  private toast(message: string, tone: Toast['tone'] = 'info'): void {
    const id = Date.now() + Math.round(Math.random() * 1000);
    this.setState({ toasts: [...this.state.toasts.slice(-3), { id, message, tone }] });
    setTimeout(() => {
      this.setState({ toasts: this.state.toasts.filter((toast) => toast.id !== id) });
    }, 5200);
  }

  private fail(error: unknown, fallback = 'The operation failed.'): void {
    const message = describeError(error);
    this.toast(message === 'Unknown filesystem error' ? fallback : message, 'error');
  }

  // ---------------------------------------------------------------- boot

  async boot(): Promise<void> {
    if (this.booted || this.state.phase !== 'boot') return;
    this.booted = true;
    const backend = this.backend();
    try {
      const [info, drives, quick] = await Promise.all([
        backend.info(),
        backend.drives().catch(() => []),
        backend.quickLocations().catch(() => []),
      ]);
      await backend.authorize(info.home).catch(() => info.home);

      let tabs = [...this.state.tabs];
      for (const tab of tabs) {
        if (tab.type === 'graph') await backend.authorize(tab.rootPath).catch(() => tab.rootPath);
      }

      const hasGraph = tabs.some((tab) => tab.type === 'graph');
      if (!hasGraph || tabs.length === 0) {
        tabs.push(makeGraphTab(info.home));
      }
      const activeId = tabs.some((tab) => tab.id === this.state.activeTabId)
        ? this.state.activeTabId
        : tabs[0].id;

      const activeTab = tabs.find((tab) => tab.id === activeId);
      const activeGraphTabId =
        (activeTab?.type === 'graph' ? activeTab.id : tabs.find((tab) => tab.type === 'graph')?.id) ?? '';
      this.setState({
        phase: 'ready',
        info,
        drives,
        quick,
        tabs,
        activeTabId: activeId,
        activeGraphTabId,
      });
      const graphTab = this.activeGraphTab();
      if (graphTab) {
        await this.ensureListing(graphTab.rootPath);
        const listing = this.state.listings[graphTab.rootPath];
        if (!listing || listing.status === 'error') {
          const fallback = makeGraphTab(info.home);
          const nextTabs = [...this.state.tabs, fallback];
          this.setState({ tabs: nextTabs, activeTabId: fallback.id, activeGraphTabId: fallback.id });
          await this.ensureListing(info.home);
        }
        this.hydrateExpanded(graphTab.id).catch(() => {});
      }
      this.recentsAddFromState();
      this.syncWatch();
      this.unlisten = await backend.onFsChange((event) => this.handleFsChange(event));
    } catch (error) {
      this.setState({ phase: 'error', bootError: describeError(error) });
    }
  }

  retryBoot(): void {
    this.booted = false;
    this.setState({ phase: 'boot', bootError: null });
    void this.boot();
  }

  private recentsAddFromState(): void {
    const info = this.state.info;
    if (!info) return;
    const recents = updateRecentList(this.state.recents, info.home);
    this.setState({ recents });
  }

  // ------------------------------------------------------------ loading

  private setLoadingCount(): void {
    this.setState({ loadingCount: this.loadingTokens.size });
  }

  async ensureListing(path: string, force = false, quiet = true): Promise<ListingState> {
    const current = this.state.listings[path];
    if (!force && current && (current.status === 'ready' || current.status === 'loading')) return current;
    const token = (this.loadingTokens.get(path) ?? 0) + 1;
    this.loadingTokens.set(path, token);
    this.setLoadingCount();
    const base = current ?? emptyListing();
    this.setState({
      listings: {
        ...this.state.listings,
        [path]: { ...base, status: 'loading', error: null },
      },
    });
    try {
      const listing = await this.backend().listDir(path, this.state.settings.showHidden);
      if (this.loadingTokens.get(path) !== token) return this.state.listings[path] ?? base;
      const next: ListingState = {
        status: 'ready',
        entries: listing.entries,
        parent: listing.parent,
        canonical: listing.canonical,
        truncated: listing.truncated,
        total: listing.total,
        error: null,
      };
      this.loadingTokens.delete(path);
      this.setState({ listings: { ...this.state.listings, [path]: next } });
      this.setLoadingCount();
      return next;
    } catch (error) {
      const message = describeError(error);
      if (this.loadingTokens.get(path) !== token) return this.state.listings[path] ?? base;
      this.loadingTokens.delete(path);
      this.setState({
        listings: {
          ...this.state.listings,
          [path]: { ...base, status: 'error', error: message },
        },
      });
      this.setLoadingCount();
      if (!quiet) this.toast(message, 'error');
      return this.state.listings[path];
    }
  }

  async refreshListing(path: string): Promise<void> {
    if (!this.state.listings[path]) return;
    await this.ensureListing(path, true, true);
  }

  async refreshAll(): Promise<void> {
    const tab = this.activeGraphTab();
    if (!tab) return;
    const view = this.view(tab.rootPath);
    const paths = new Set<string>([tab.rootPath, ...view.expanded.filter((p) => isWithin(p, tab.rootPath))]);
    await Promise.all([...paths].slice(0, 200).map((path) => this.ensureListing(path, true, true)));
    this.toast('Filesystem refreshed', 'success');
  }

  private async hydrateExpanded(tabId: string): Promise<void> {
    const tab = this.state.tabs.find((candidate) => candidate.id === tabId);
    if (!tab || tab.type !== 'graph') return;
    const root = this.view(tab.rootPath);
    const paths = root.expanded.filter((path) => isWithin(path, tab.rootPath)).slice(0, 120);
    const chunks: string[][] = [];
    for (let i = 0; i < paths.length; i += 8) chunks.push(paths.slice(i, i + 8));
    for (const chunk of chunks) {
      await Promise.all(chunk.map((path) => this.ensureListing(path)));
    }
  }

  // ------------------------------------------------------------- watching

  private syncWatch(): void {
    if (this.watchTimer) clearTimeout(this.watchTimer);
    this.watchTimer = setTimeout(() => {
      const backend = this.backend();
      const tab = this.activeGraphTab();
      if (!tab || this.state.phase !== 'ready') return;
      const view = this.view(tab.rootPath);
      const dirs = new Set<string>([tab.rootPath]);
      for (const path of view.expanded) {
        if (isWithin(path, tab.rootPath) && this.state.listings[path]?.status === 'ready') dirs.add(path);
      }
      const next = [...dirs].slice(0, 400);
      this.watchDirs = new Set(next);
      this.setState({ watcherCount: next.length });
      backend.setWatched(next).catch(() => {});
    }, 300);
  }

  private handleFsChange(event: FsChangeEvent): void {
    const dirs = Array.isArray(event?.dirs) ? event.dirs : [];
    const paths = Array.isArray(event?.paths) ? event.paths : [];
    if (dirs.length === 0 && paths.length === 0) return;
    const diskChanges = { ...this.state.diskChanges };
    let changed = false;
    for (const tab of this.state.tabs) {
      if (tab.type !== 'editor' && tab.type !== 'preview') continue;
      const parent = parentOf(tab.path);
      const direct = paths.some((path) => samePath(path, tab.path));
      const viaDir = dirs.some((dir) => parent && samePath(dir, parent));
      if (direct || viaDir) {
        diskChanges[tab.path] = Date.now();
        changed = true;
      }
    }
    if (changed) this.setState({ diskChanges });
    for (const dir of dirs) {
      if (this.state.listings[dir]) this.pendingRefresh.add(dir);
    }
    if (this.pendingRefresh.size === 0) return;
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => {
      const queued = [...this.pendingRefresh];
      this.pendingRefresh.clear();
      for (const dir of queued) {
        void this.ensureListing(dir, true, true);
      }
    }, 160);
  }

  // ----------------------------------------------------------- navigation

  async openGraphTab(path: string): Promise<void> {
    try {
      await this.backend().authorize(path);
    } catch (error) {
      this.fail(error, 'This location cannot be opened.');
      return;
    }
    const listing = await this.ensureListing(path);
    if (listing.status === 'error') {
      this.toast(listing.error ?? 'This folder cannot be opened.', 'error');
      return;
    }
    const tab = makeGraphTab(path);
    const views = this.state.views[path] ? this.state.views : { ...this.state.views, [path]: emptyView() };
    const tabs = [...this.state.tabs, tab];
    this.setState({ tabs, views, activeTabId: tab.id, activeGraphTabId: tab.id, search: '', linkSource: null });
    this.setState({ recents: updateRecentList(this.state.recents, path) });
    this.hydrateExpanded(tab.id).catch(() => {});
    this.syncWatch();
  }

  async navigate(tabId: string, rawPath: string): Promise<boolean> {
    const path = rawPath.trim();
    if (!path) return false;
    const tab = this.state.tabs.find((candidate) => candidate.id === tabId);
    if (!tab || tab.type !== 'graph') return false;
    try {
      await this.backend().authorize(path);
    } catch (error) {
      this.fail(error, 'This location cannot be opened.');
      return false;
    }
    const listing = await this.ensureListing(path);
    if (listing.status === 'error') {
      this.toast(listing.error ?? 'This folder cannot be opened.', 'error');
      return false;
    }
    const history = [...tab.history.slice(0, tab.historyIndex + 1), path].slice(-100);
    this.patchTab(tabId, {
      rootPath: path,
      title: baseName(path) || path,
      history,
      historyIndex: history.length - 1,
      selection: [],
      hidden: [],
      isolated: null,
    });
    this.setState({
      recents: updateRecentList(this.state.recents, path),
      search: '',
      linkSource: null,
      activeGraphTabId: tabId,
    });
    this.hydrateExpanded(tabId).catch(() => {});
    this.syncWatch();
    return true;
  }

  async openInNewTab(path: string): Promise<void> {
    await this.openGraphTab(path);
  }

  async goBack(tabId?: string): Promise<void> {
    const tab = this.state.tabs.find((candidate) => candidate.id === (tabId ?? this.state.activeTabId));
    if (!tab || tab.type !== 'graph' || tab.historyIndex <= 0) return;
    const index = tab.historyIndex - 1;
    const path = tab.history[index];
    try {
      await this.backend().authorize(path);
    } catch {
      return;
    }
    const listing = await this.ensureListing(path);
    if (listing.status === 'error') {
      this.toast(listing.error ?? 'This folder is no longer available.', 'error');
      return;
    }
    this.patchTab(tab.id, {
      rootPath: path,
      title: baseName(path) || path,
      historyIndex: index,
      selection: [],
      isolated: null,
    });
    this.setState({ recents: updateRecentList(this.state.recents, path), search: '' });
    this.hydrateExpanded(tab.id).catch(() => {});
    this.syncWatch();
  }

  async goForward(tabId?: string): Promise<void> {
    const tab = this.state.tabs.find((candidate) => candidate.id === (tabId ?? this.state.activeTabId));
    if (!tab || tab.type !== 'graph' || tab.historyIndex >= tab.history.length - 1) return;
    const index = tab.historyIndex + 1;
    const path = tab.history[index];
    try {
      await this.backend().authorize(path);
    } catch {
      return;
    }
    const listing = await this.ensureListing(path);
    if (listing.status === 'error') {
      this.toast(listing.error ?? 'This folder is no longer available.', 'error');
      return;
    }
    this.patchTab(tab.id, {
      rootPath: path,
      title: baseName(path) || path,
      historyIndex: index,
      selection: [],
      isolated: null,
    });
    this.setState({ recents: updateRecentList(this.state.recents, path), search: '' });
    this.hydrateExpanded(tab.id).catch(() => {});
    this.syncWatch();
  }

  async goUp(): Promise<void> {
    const tab = this.activeGraphTab();
    if (!tab) return;
    const parent = parentOf(tab.rootPath);
    if (!parent) return;
    if (this.state.activeTabId !== tab.id) this.activateTab(tab.id);
    await this.navigate(tab.id, parent);
  }

  async openDrive(drive: Drive): Promise<void> {
    await this.openGraphTab(drive.path);
  }

  async addLocation(): Promise<void> {
    try {
      const path = await this.backend().pickFolder();
      if (!path) return;
      const canonical = await this.backend().authorize(path);
      await this.openGraphTab(canonical);
    } catch (error) {
      this.fail(error, 'The folder picker could not be opened.');
    }
  }

  activateTab(tabId: string): void {
    const tab = this.state.tabs.find((candidate) => candidate.id === tabId);
    if (!tab) return;
    this.setState({
      activeTabId: tabId,
      activeGraphTabId: tab.type === 'graph' ? tab.id : this.state.activeGraphTabId,
      search: '',
      linkSource: null,
      contextMenu: null,
    });
    if (tab.type === 'graph') {
      void this.ensureListing(tab.rootPath);
      void this.hydrateExpanded(tab.id);
      this.syncWatch();
    }
  }

  closeTab(tabId: string): void {
    const tab = this.state.tabs.find((candidate) => candidate.id === tabId);
    if (!tab) return;
    if (tab.type === 'editor' && tab.dirty) {
      this.setState({ modal: { kind: 'closeEditor', tabId, path: tab.path, name: tab.name } });
      return;
    }
    this.removeTab(tabId);
  }

  removeTab(tabId: string): void {
    const tab = this.state.tabs.find((candidate) => candidate.id === tabId);
    if (!tab) return;
    const remaining = this.state.tabs.filter((candidate) => candidate.id !== tabId);
    let activeTabId = this.state.activeTabId;
    let activeGraphTabId = this.state.activeGraphTabId;
    if (activeTabId === tabId) {
      const index = this.state.tabs.findIndex((candidate) => candidate.id === tabId);
      const next = remaining[Math.min(index, remaining.length - 1)];
      activeTabId = next?.id ?? '';
      if (next?.type === 'graph') activeGraphTabId = next.id;
    }
    if (remaining.length === 0) {
      const home = this.state.info?.home;
      if (home) {
        const tabFallback = makeGraphTab(home);
        remaining.push(tabFallback);
        activeTabId = tabFallback.id;
        activeGraphTabId = tabFallback.id;
        void this.ensureListing(home);
      }
    }
    if (tab.type === 'graph' && activeGraphTabId === tabId) {
      activeGraphTabId = remaining.find((candidate) => candidate.type === 'graph')?.id ?? '';
    }
    if (tab.type === 'editor') {
      const stillOpen = remaining.some(
        (candidate) => candidate.type === 'editor' && samePath(candidate.path, tab.path),
      );
      if (!stillOpen) clearDraft(tab.path);
    }
    this.setState({ tabs: remaining, activeTabId, activeGraphTabId });
    if (tab.type === 'editor') {
      window.dispatchEvent(new CustomEvent('graph-explorer:editor-closed', { detail: { path: tab.path } }));
    }
    this.syncWatch();
  }

  async closeAllEditors(): Promise<void> {
    const dirty = this.state.tabs.filter((tab): tab is EditorTab => tab.type === 'editor' && tab.dirty);
    if (dirty.length > 0) {
      this.setState({ modal: { kind: 'confirmDiscardAll' } });
      return;
    }
    this.discardAllEditors();
  }

  discardAllEditors(): void {
    let tabs = this.state.tabs.filter((tab) => tab.type !== 'editor');
    for (const tab of this.state.tabs) {
      if (tab.type === 'editor') clearDraft(tab.path);
    }
    if (tabs.length === 0) {
      const home = this.state.info?.home;
      if (home) {
        tabs = [makeGraphTab(home)];
        void this.ensureListing(home);
      }
    }
    const activeTabId = tabs.some((tab) => tab.id === this.state.activeTabId)
      ? this.state.activeTabId
      : tabs[0]?.id ?? '';
    const activeGraph = tabs.find((tab) => tab.type === 'graph');
    this.setState({
      tabs,
      activeTabId,
      activeGraphTabId: activeGraph?.id ?? '',
      modal: null,
    });
    window.dispatchEvent(new CustomEvent('graph-explorer:editors-discarded'));
    this.syncWatch();
  }

  // --------------------------------------------------------------- nodes

  selectPaths(paths: string[], mode: 'replace' | 'toggle' | 'add' = 'replace'): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    let selection: string[];
    if (mode === 'replace') selection = paths;
    else if (mode === 'add') selection = [...new Set([...tab.selection, ...paths])];
    else {
      const set = new Set(tab.selection);
      for (const path of paths) {
        if (set.has(path)) set.delete(path);
        else set.add(path);
      }
      selection = [...set];
    }
    this.patchTab(tab.id, { selection });
    if (this.state.linkSource) {
      const target = paths[0];
      if (target) this.finishLink(target);
    }
  }

  clearSelection(): void {
    const tab = this.activeGraphTab();
    if (tab) this.patchTab(tab.id, { selection: [] });
  }

  focusPath(path: string): void {
    this.contextSeq += 1;
    this.setState({ focus: { path, tick: this.contextSeq } });
  }

  async expandFolder(path: string): Promise<void> {
    const tab = this.activeGraphTab();
    if (!tab) return;
    this.patchView(tab.rootPath, (view) => ({
      ...view,
      expanded: view.expanded.includes(path) ? view.expanded : [...view.expanded, path],
    }));
    await this.ensureListing(path, false, false);
    this.syncWatch();
  }

  collapseFolder(path: string): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    this.patchView(tab.rootPath, (view) => ({
      ...view,
      expanded: view.expanded.filter((candidate) => candidate !== path),
    }));
    this.syncWatch();
  }

  toggleFolder(path: string): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    const expanded = this.view(tab.rootPath).expanded.includes(path);
    if (expanded) this.collapseFolder(path);
    else void this.expandFolder(path);
  }

  collapseAll(): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    this.patchView(tab.rootPath, (view) => ({ ...view, expanded: [] }));
    this.syncWatch();
  }

  async expandAllVisible(): Promise<void> {
    const tab = this.activeGraphTab();
    if (!tab) return;
    const folders = new Set<string>();
    for (const listing of Object.values(this.state.listings)) {
      if (listing.status !== 'ready') continue;
      for (const entry of listing.entries) if (entry.isDir) folders.add(entry.path);
    }
    const paths = [...folders].filter((path) => isWithin(path, tab.rootPath)).slice(0, 120);
    this.patchView(tab.rootPath, (view) => ({
      ...view,
      expanded: [...new Set([...view.expanded, ...paths])],
    }));
    for (const path of paths) await this.ensureListing(path);
    this.syncWatch();
  }

  setViewport(tabId: string, viewport: Viewport): void {
    this.patchTab(tabId, { viewport });
  }

  commitPositions(tabId: string, positions: Record<string, { x: number; y: number }>): void {
    const tab = this.state.tabs.find((candidate) => candidate.id === tabId);
    if (!tab || tab.type !== 'graph' || Object.keys(positions).length === 0) return;
    this.patchView(tab.rootPath, (view) => ({
      ...view,
      positions: { ...view.positions, ...positions },
    }));
  }

  resetLayout(): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    this.patchView(tab.rootPath, (view) => ({ ...view, positions: {} }));
    this.toast('Auto arrangement restored', 'success');
  }

  saveLayoutSnapshot(name: string): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    const snapshot: LayoutSnapshot = {
      id: uid('layout'),
      name: trimmed,
      at: Date.now(),
      positions: { ...this.view(tab.rootPath).positions },
      expanded: [...this.view(tab.rootPath).expanded],
      customEdges: [...this.view(tab.rootPath).customEdges],
    };
    const existing = this.state.layoutSnapshots[tab.rootPath] ?? [];
    this.setState({
      layoutSnapshots: {
        ...this.state.layoutSnapshots,
        [tab.rootPath]: [snapshot, ...existing].slice(0, 12),
      },
      modal: null,
    });
    this.toast(`Layout “${trimmed}” saved`, 'success');
  }

  applyLayoutSnapshot(id: string): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    const snapshot = (this.state.layoutSnapshots[tab.rootPath] ?? []).find((item) => item.id === id);
    if (!snapshot) return;
    this.patchView(tab.rootPath, (view) => ({
      ...view,
      positions: { ...snapshot.positions },
      expanded: [...(snapshot.expanded ?? [])],
      customEdges: [...(snapshot.customEdges ?? [])],
    }));
    void this.hydrateExpanded(tab.id);
    this.toast(`Layout “${snapshot.name}” restored`, 'success');
    this.setState({ contextMenu: null });
  }

  deleteLayoutSnapshot(id: string): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    const remaining = (this.state.layoutSnapshots[tab.rootPath] ?? []).filter((item) => item.id !== id);
    this.setState({
      layoutSnapshots: { ...this.state.layoutSnapshots, [tab.rootPath]: remaining },
    });
  }

  setSort(sort: SortMode): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    this.patchTab(tab.id, { sort });
    this.toast(`Sorted by ${sort}`, 'info');
  }

  hidePaths(paths: string[]): void {
    const tab = this.activeGraphTab();
    if (!tab || paths.length === 0) return;
    const hidden = [...new Set([...tab.hidden, ...paths])];
    const isolated = tab.isolated && paths.some((path) => isWithin(tab.isolated!, path)) ? null : tab.isolated;
    this.patchTab(tab.id, { hidden, isolated, selection: [] });
    this.toast(`${paths.length} node${paths.length === 1 ? '' : 's'} hidden`, 'info');
  }

  unhideAll(): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    this.patchTab(tab.id, { hidden: [] });
  }

  isolatePath(path: string): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    this.patchTab(tab.id, { isolated: path, selection: [path] });
    this.focusPath(path);
  }

  clearIsolation(): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    this.patchTab(tab.id, { isolated: null });
  }

  startLink(path: string): void {
    this.setState({ linkSource: path, contextMenu: null });
    this.toast('Select another node to link. Press Esc to cancel.', 'info');
  }

  cancelLink(): void {
    if (this.state.linkSource) this.setState({ linkSource: null });
  }

  finishLink(target: string): void {
    const tab = this.activeGraphTab();
    const source = this.state.linkSource;
    if (!tab || !source) return;
    this.setState({ linkSource: null });
    if (samePath(source, target)) return;
    this.patchView(tab.rootPath, (view) => {
      if (view.customEdges.some((edge) => samePath(edge.from, source) && samePath(edge.to, target))) return view;
      return {
        ...view,
        customEdges: [...view.customEdges, { id: uid('link'), from: source, to: target }],
      };
    });
    this.toast('Visual link added', 'success');
  }

  removeLink(id: string): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    this.patchView(tab.rootPath, (view) => ({
      ...view,
      customEdges: view.customEdges.filter((edge) => edge.id !== id),
    }));
  }

  // ------------------------------------------------------------- filters

  setFilter(patch: Partial<FilterState>): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    this.patchTab(tab.id, { filter: { ...tab.filter, ...patch } });
  }

  resetFilter(): void {
    const tab = this.activeGraphTab();
    if (!tab) return;
    this.patchTab(tab.id, { filter: defaultFilter() });
  }

  setSearch(query: string): void {
    this.setState({ search: query });
  }

  async revealPath(path: string): Promise<void> {
    let tab = this.activeGraphTab();
    if (tab && this.state.activeTabId !== tab.id) {
      this.activateTab(tab.id);
      tab = this.activeGraphTab();
    }
    if (!tab) {
      await this.openGraphTab(parentOf(path) ?? path);
      tab = this.activeGraphTab();
      if (!tab) return;
    }
    const parent = parentOf(path);
    if (!parent) return;
    try {
      await this.backend().authorize(path);
      await this.ensureListing(parent, false, true);
    } catch (error) {
      this.fail(error, 'This file cannot be reached.');
      return;
    }
    if (!isWithin(path, tab.rootPath)) {
      const ok = await this.navigate(tab.id, parent);
      if (!ok) return;
      tab = this.activeGraphTab();
      if (!tab) return;
    }
    // Expand every folder between the root and the target's parent.
    const parts = parent.slice(tab.rootPath.length).split(/[\\/]/).filter(Boolean);
    let cursor = tab.rootPath;
    for (const part of parts) {
      cursor = joinPath(cursor, part, this.state.info?.sep ?? '\\');
      await this.expandFolder(cursor);
      await this.ensureListing(cursor);
    }
    if (!this.view(tab.rootPath).expanded.includes(parent) && !samePath(parent, tab.rootPath)) {
      await this.expandFolder(parent);
    }
    await this.ensureListing(parent);
    this.selectPaths([path]);
    this.focusPath(path);
  }

  // ------------------------------------------------------------ bookmarks

  toggleBookmark(path: string, explicitName?: string): void {
    const existing = this.state.bookmarks.find((bookmark) => samePath(bookmark.path, path));
    if (existing) {
      this.setState({ bookmarks: this.state.bookmarks.filter((bookmark) => bookmark.id !== existing.id) });
      this.toast('Bookmark removed', 'info');
      return;
    }
    const tab = this.activeGraphTab();
    const view = tab && samePath(tab.rootPath, path) ? this.view(path) : null;
    const bookmark: Bookmark = {
      id: uid('bm'),
      name: explicitName?.trim() || baseName(path) || path,
      path,
      at: Date.now(),
      arrangement: view
        ? {
            expanded: [...view.expanded],
            positions: { ...view.positions },
            customEdges: [...view.customEdges],
          }
        : undefined,
    };
    this.setState({
      bookmarks: [bookmark, ...this.state.bookmarks].slice(0, 50),
      modal: null,
    });
    this.toast(`Bookmarked “${bookmark.name}”`, 'success');
  }

  addBookmark(path: string, name: string): void {
    const tab = this.activeGraphTab();
    const view = tab && samePath(tab.rootPath, path) ? this.view(path) : null;
    const bookmark: Bookmark = {
      id: uid('bm'),
      name: name.trim() || baseName(path) || path,
      path,
      at: Date.now(),
      arrangement: view
        ? {
            expanded: [...view.expanded],
            positions: { ...view.positions },
            customEdges: [...view.customEdges],
          }
        : undefined,
    };
    this.setState({
      bookmarks: [bookmark, ...this.state.bookmarks.filter((item) => !samePath(item.path, path))].slice(0, 50),
      modal: null,
    });
    this.toast(`Bookmarked “${bookmark.name}”`, 'success');
  }

  removeBookmark(id: string): void {
    this.setState({ bookmarks: this.state.bookmarks.filter((bookmark) => bookmark.id !== id) });
  }

  removeLinksFor(paths: string[]): void {
    const tab = this.activeGraphTab();
    if (!tab || paths.length === 0) return;
    this.patchView(tab.rootPath, (view) => ({
      ...view,
      customEdges: view.customEdges.filter(
        (edge) => !paths.some((path) => samePath(edge.from, path) || samePath(edge.to, path)),
      ),
    }));
    this.setState({ contextMenu: null });
    this.toast('Visual links removed', 'info');
  }

  async openBookmark(bookmark: Bookmark): Promise<void> {
    if (bookmark.arrangement) {
      this.setState({
        views: {
          ...this.state.views,
          [bookmark.path]: {
            expanded: bookmark.arrangement.expanded,
            positions: bookmark.arrangement.positions,
            customEdges: bookmark.arrangement.customEdges,
          },
        },
      });
    }
    const tab = this.activeTab();
    if (tab?.type === 'graph') {
      await this.navigate(tab.id, bookmark.path);
      if (bookmark.arrangement) await this.hydrateExpanded(tab.id);
    } else {
      await this.openGraphTab(bookmark.path);
    }
  }

  addRecent(path: string): void {
    this.setState({ recents: updateRecentList(this.state.recents, path) });
  }

  clearRecents(): void {
    this.setState({ recents: [] });
  }

  // --------------------------------------------------------------- files

  async openEntry(entry: FsEntry): Promise<void> {
    if (entry.isDir) {
      const tab = this.activeGraphTab();
      if (tab) {
        if (this.state.activeTabId !== tab.id) this.activateTab(tab.id);
        await this.navigate(tab.id, entry.path);
      } else {
        await this.openGraphTab(entry.path);
      }
      return;
    }
    if (canEdit(entry)) {
      this.openEditor(entry.path, entry.name);
      return;
    }
    const kind = previewKind(entry);
    if (kind === 'image' || kind === 'video' || kind === 'audio') {
      this.openPreview(entry.path, entry.name, entry.kind);
      return;
    }
    this.selectPaths([entry.path]);
    this.toast('No built-in viewer for this file. Use “Open externally”.', 'info');
  }

  openEditor(path: string, name?: string): void {
    const existing = this.state.tabs.find(
      (tab): tab is EditorTab => tab.type === 'editor' && samePath(tab.path, path),
    );
    if (existing) {
      this.activateTab(existing.id);
      return;
    }
    const tab: EditorTab = {
      id: uid('doc'),
      type: 'editor',
      path,
      name: name ?? baseName(path),
      dirty: false,
      truncated: false,
      readOnly: false,
    };
    const recentFiles = [path, ...this.state.recentFiles.filter((item) => !samePath(item, path))].slice(0, 20);
    this.setState({ tabs: [...this.state.tabs, tab], activeTabId: tab.id, recentFiles });
  }

  openPreview(path: string, name: string | undefined, kind: FileKind): void {
    const existing = this.state.tabs.find(
      (tab): tab is PreviewTab => tab.type === 'preview' && samePath(tab.path, path),
    );
    if (existing) {
      this.activateTab(existing.id);
      return;
    }
    const tab: PreviewTab = {
      id: uid('view'),
      type: 'preview',
      path,
      name: name ?? baseName(path),
      kind,
    };
    this.setState({ tabs: [...this.state.tabs, tab], activeTabId: tab.id });
  }

  markDirty(tabId: string, dirty: boolean): void {
    this.setState({
      tabs: this.state.tabs.map((tab) =>
        tab.id === tabId && tab.type === 'editor' ? { ...tab, dirty } : tab,
      ),
    });
  }

  markEditorLoaded(tabId: string, truncated: boolean, readOnly: boolean): void {
    this.setState({
      tabs: this.state.tabs.map((tab) =>
        tab.id === tabId && tab.type === 'editor' ? { ...tab, truncated, readOnly } : tab,
      ),
    });
  }

  async saveEditor(tabId: string, content: string): Promise<boolean> {
    const tab = this.state.tabs.find((candidate) => candidate.id === tabId);
    if (!tab || tab.type !== 'editor') return false;
    if (tab.readOnly) {
      this.toast('This file is read-only.', 'error');
      return false;
    }
    try {
      const entry = await this.backend().writeText(tab.path, content);
      this.markDirty(tabId, false);
      clearDraft(tab.path);
      this.setState({
        tabs: this.state.tabs.map((candidate) =>
          candidate.id === tabId && candidate.type === 'editor'
            ? { ...candidate, name: entry.name, path: entry.path }
            : candidate,
        ),
      });
      window.dispatchEvent(
        new CustomEvent('graph-explorer:editor-saved', { detail: { path: entry.path, content } }),
      );
      const parent = parentOf(tab.path);
      if (parent) void this.refreshListing(parent);
      this.toast(`Saved ${entry.name}`, 'success');
      return true;
    } catch (error) {
      this.fail(error, 'The file could not be saved.');
      return false;
    }
  }

  async saveEditorAs(tabId: string, dir: string, name: string, content: string): Promise<boolean> {
    const tab = this.state.tabs.find((candidate) => candidate.id === tabId);
    if (!tab || tab.type !== 'editor') return false;
    const clean = sanitizeName(name);
    if (!clean) {
      this.toast('Enter a valid file name.', 'error');
      return false;
    }
    const sep = this.state.info?.sep ?? '\\';
    const target = joinPath(dir, clean, sep);
    if (samePath(target, tab.path)) return this.saveEditor(tabId, content);
    try {
      await this.backend().authorize(dir);
      const entry = await this.backend().createFile(dir, clean, content);
      renameDraft(tab.path, entry.path);
      clearDraft(entry.path);
      const previousPath = tab.path;
      this.setState({
        tabs: this.state.tabs.map((candidate) =>
          candidate.id === tabId && candidate.type === 'editor'
            ? { ...candidate, path: entry.path, name: entry.name, dirty: false }
            : candidate,
        ),
        saveAsRequest: null,
      });
      void this.refreshListing(dir);
      window.dispatchEvent(
        new CustomEvent('graph-explorer:editor-saved', { detail: { path: entry.path, content } }),
      );
      window.dispatchEvent(
        new CustomEvent('graph-explorer:editor-closed', { detail: { path: previousPath } }),
      );
      this.toast(`Saved as ${entry.name}`, 'success');
      return true;
    } catch (error) {
      this.fail(error, 'The file could not be saved.');
      return false;
    }
  }

  requestSaveAs(tabId: string): void {
    this.contextSeq += 1;
    this.setState({ saveAsRequest: { tabId, tick: this.contextSeq } });
  }

  // -------------------------------------------------------- file manager

  targetFolder(): string | null {
    const tab = this.activeGraphTab();
    if (!tab) return null;
    for (const path of [...tab.selection].reverse()) {
      const entry = this.findEntry(path);
      if (entry?.isDir) return entry.path;
    }
    return tab.rootPath;
  }

  findEntry(path: string): FsEntry | null {
    for (const listing of Object.values(this.state.listings)) {
      const entry = listing.entries.find((candidate) => samePath(candidate.path, path));
      if (entry) return entry;
    }
    return null;
  }

  requestRename(path: string): void {
    const entry = this.findEntry(path);
    this.setState({
      modal: {
        kind: 'rename',
        path,
        name: entry?.name ?? baseName(path),
        isDir: entry?.isDir ?? false,
      },
      contextMenu: null,
    });
  }

  requestCreate(dir: string, type: 'file' | 'folder'): void {
    this.setState({
      modal: { kind: 'create', dir, type, name: type === 'folder' ? 'New folder' : 'untitled.txt' },
      contextMenu: null,
    });
  }

  requestDelete(paths: string[], permanent = false): void {
    if (paths.length === 0) return;
    this.setState({ modal: { kind: 'delete', paths, permanent }, contextMenu: null });
  }

  async performRename(path: string, rawName: string): Promise<boolean> {
    const clean = sanitizeName(rawName);
    if (!clean) {
      this.toast('Enter a valid name.', 'error');
      return false;
    }
    if (clean === baseName(path)) {
      this.setState({ modal: null });
      return true;
    }
    const dirtyEditor = this.state.tabs.find(
      (tab): tab is EditorTab => tab.type === 'editor' && tab.dirty && isWithin(tab.path, path),
    );
    if (dirtyEditor) {
      this.setState({ modal: null });
      this.activateTab(dirtyEditor.id);
      this.toast('Save or close the unsaved file before renaming this item.', 'error');
      return false;
    }
    try {
      const entry = await this.backend().rename(path, clean);
      this.remapPaths(path, entry.path);
      const parent = parentOf(path);
      if (parent) await this.ensureListing(parent, true, true);
      this.selectPaths([entry.path]);
      this.setState({ modal: null });
      this.toast(`Renamed to ${entry.name}`, 'success');
      return true;
    } catch (error) {
      this.fail(error, 'The item could not be renamed.');
      return false;
    }
  }

  async createEntry(dir: string, type: 'file' | 'folder', rawName: string): Promise<boolean> {
    const clean = sanitizeName(rawName);
    if (!clean) {
      this.toast('Enter a valid name.', 'error');
      return false;
    }
    try {
      const entry =
        type === 'folder'
          ? await this.backend().createFolder(dir, clean)
          : await this.backend().createFile(dir, clean, '');
      await this.ensureListing(dir, true, true);
      this.selectPaths([entry.path]);
      this.focusPath(entry.path);
      this.setState({ modal: null });
      this.toast(`${type === 'folder' ? 'Folder' : 'File'} created`, 'success');
      return true;
    } catch (error) {
      this.fail(error, 'The item could not be created.');
      return false;
    }
  }

  async performDelete(paths: string[], permanent: boolean): Promise<void> {
    this.setState({ modal: null });
    if (paths.length === 0) return;
    const dirtyEditor = this.state.tabs.find(
      (tab): tab is EditorTab =>
        tab.type === 'editor' && tab.dirty && paths.some((path) => isWithin(tab.path, path)),
    );
    if (dirtyEditor) {
      this.activateTab(dirtyEditor.id);
      this.toast('Save or close unsaved files before deleting them.', 'error');
      return;
    }
    try {
      const result = await this.backend().remove(paths, permanent);
      const parents = new Set<string>();
      for (const path of result.removed) {
        const parent = parentOf(path);
        if (parent) parents.add(parent);
        clearDraft(path);
      }
      const removedTabs = this.state.tabs.filter(
        (tab) => tab.type !== 'graph' && result.removed.some((path) => isWithin(tab.path, path)),
      );
      if (removedTabs.length > 0) {
        const removedIds = new Set(removedTabs.map((tab) => tab.id));
        const remaining = this.state.tabs.filter((tab) => !removedIds.has(tab.id));
        let activeTabId = this.state.activeTabId;
        if (removedIds.has(activeTabId)) {
          const graph = remaining.find((tab) => tab.type === 'graph');
          activeTabId = graph?.id ?? remaining[0]?.id ?? '';
        }
        this.setState({ tabs: remaining, activeTabId });
        for (const removed of removedTabs) {
          if (removed.type === 'editor') {
            window.dispatchEvent(
              new CustomEvent('graph-explorer:editor-closed', { detail: { path: removed.path } }),
            );
          }
        }
      }
      for (const path of result.removed) {
        const tab = this.activeGraphTab();
        if (tab && isWithin(tab.rootPath, path)) {
          const parent = parentOf(path) ?? this.state.info?.home;
          if (parent) await this.navigate(tab.id, parent);
        }
      }
      await Promise.all([...parents].map((parent) => this.ensureListing(parent, true, true)));
      const bookmarks = this.state.bookmarks.filter(
        (bookmark) => !result.removed.some((path) => isWithin(bookmark.path, path)),
      );
      const views = Object.fromEntries(
        Object.entries(this.state.views).filter(
          ([key]) => !result.removed.some((path) => isWithin(key, path)),
        ),
      );
      this.setState({ bookmarks, views });
      const tab = this.activeGraphTab();
      if (tab) {
        const selection = tab.selection.filter(
          (selected) => !result.removed.some((path) => isWithin(selected, path)),
        );
        this.patchTab(tab.id, { selection });
      }
      if (result.removed.length > 0) {
        this.toast(
          permanent
            ? `Permanently deleted ${result.removed.length} item${result.removed.length === 1 ? '' : 's'}`
            : `Moved ${result.removed.length} item${result.removed.length === 1 ? '' : 's'} to the Recycle Bin`,
          'success',
        );
      }
      for (const failure of result.errors.slice(0, 3)) this.toast(failure.message, 'error');
    } catch (error) {
      this.fail(error, 'The item could not be deleted.');
    }
  }

  async duplicateSelection(): Promise<void> {
    const tab = this.activeGraphTab();
    if (!tab || tab.selection.length === 0) return;
    const created: string[] = [];
    const dirs = new Set<string>();
    for (const path of tab.selection) {
      try {
        const entry = await this.backend().duplicate(path);
        created.push(entry.path);
        const parent = parentOf(entry.path);
        if (parent) dirs.add(parent);
      } catch (error) {
        this.fail(error, `“${baseName(path)}” could not be duplicated.`);
      }
    }
    await Promise.all([...dirs].map((dir) => this.ensureListing(dir, true, true)));
    if (created.length > 0) {
      this.selectPaths(created);
      this.toast(`Duplicated ${created.length} item${created.length === 1 ? '' : 's'}`, 'success');
    }
  }

  copySelection(mode: 'copy' | 'cut'): void {
    const tab = this.activeGraphTab();
    if (!tab || tab.selection.length === 0) {
      this.toast('Select items first.', 'info');
      return;
    }
    if (mode === 'cut') {
      const dirtyEditor = this.state.tabs.find(
        (candidate): candidate is EditorTab =>
          candidate.type === 'editor' &&
          candidate.dirty &&
          tab.selection.some((path) => isWithin(candidate.path, path)),
      );
      if (dirtyEditor) {
        this.activateTab(dirtyEditor.id);
        this.toast('Save or close unsaved files before moving them.', 'error');
        return;
      }
    }
    this.setState({ clipboard: { paths: [...tab.selection], mode } });
    this.toast(
      `${mode === 'copy' ? 'Copied' : 'Cut'} ${tab.selection.length} item${tab.selection.length === 1 ? '' : 's'}`,
      'info',
    );
  }

  async paste(overrideTarget?: string): Promise<void> {
    const clipboard = this.state.clipboard;
    const target = overrideTarget ?? this.targetFolder();
    if (!clipboard || !target) return;
    const created: string[] = [];
    const dirs = new Set<string>([target]);
    const errors: string[] = [];
    for (const src of clipboard.paths) {
      try {
        if (isWithin(target, src)) {
          errors.push('A folder cannot be pasted into itself.');
          continue;
        }
        const entry =
          clipboard.mode === 'copy'
            ? await this.backend().copy(src, target)
            : await this.backend().move(src, target);
        created.push(entry.path);
        const sourceParent = parentOf(src);
        if (sourceParent) dirs.add(sourceParent);
      } catch (error) {
        errors.push(describeError(error));
      }
    }
    await Promise.all([...dirs].map((dir) => this.ensureListing(dir, true, true)));
    if (created.length > 0) {
      this.selectPaths(created);
      this.toast(
        `${clipboard.mode === 'copy' ? 'Pasted' : 'Moved'} ${created.length} item${created.length === 1 ? '' : 's'}`,
        'success',
      );
      if (clipboard.mode === 'cut') this.setState({ clipboard: null });
    }
    for (const message of [...new Set(errors)].slice(0, 3)) this.toast(message, 'error');
  }

  async moveTo(srcs: string[], destDir: string): Promise<void> {
    const target = this.findEntry(destDir);
    if (!target?.isDir) {
      this.toast('Drop items onto a folder.', 'info');
      return;
    }
    const dirtyEditor = this.state.tabs.find(
      (tab): tab is EditorTab =>
        tab.type === 'editor' && tab.dirty && srcs.some((src) => isWithin(tab.path, src)),
    );
    if (dirtyEditor) {
      this.activateTab(dirtyEditor.id);
      this.toast('Save or close unsaved files before moving them.', 'error');
      return;
    }
    let moved = 0;
    const dirs = new Set<string>([destDir]);
    for (const src of srcs) {
      try {
        if (isWithin(destDir, src)) {
          this.toast('A folder cannot be moved into itself.', 'error');
          continue;
        }
        const parent = parentOf(src);
        if (parent && samePath(parent, destDir)) continue;
        await this.backend().move(src, destDir);
        moved += 1;
        if (parent) dirs.add(parent);
      } catch (error) {
        this.fail(error, `“${baseName(src)}” could not be moved.`);
      }
    }
    await Promise.all([...dirs].map((dir) => this.ensureListing(dir, true, true)));
    if (moved > 0) {
      this.selectPaths([]);
      this.toast(`Moved ${moved} item${moved === 1 ? '' : 's'} to ${baseName(destDir)}`, 'success');
    }
  }

  async openExternal(path: string): Promise<void> {
    try {
      await this.backend().openExternal(path);
    } catch (error) {
      this.fail(error, 'The file could not be opened.');
    }
  }

  async revealInOS(path: string): Promise<void> {
    try {
      await this.backend().reveal(path);
    } catch (error) {
      this.fail(error, 'The item could not be shown in Explorer.');
    }
  }

  private remapPaths(oldPath: string, newPath: string): void {
    const tabs: Tab[] = this.state.tabs.map((tab) => {
      if (tab.type === 'graph') {
        const rootPath = remapValue(tab.rootPath, oldPath, newPath);
        return {
          ...tab,
          rootPath,
          history: tab.history.map((entry) => remapValue(entry, oldPath, newPath)),
          selection: tab.selection.map((entry) => remapValue(entry, oldPath, newPath)),
          hidden: tab.hidden.map((entry) => remapValue(entry, oldPath, newPath)),
          isolated: tab.isolated ? remapValue(tab.isolated, oldPath, newPath) : null,
          title: baseName(rootPath) || rootPath,
        };
      }
      const path = remapValue(tab.path, oldPath, newPath);
      const changed = path !== tab.path;
      return {
        ...tab,
        path,
        name: changed ? baseName(path) : tab.name,
      };
    });
    for (const tab of this.state.tabs) {
      if (tab.type === 'graph') continue;
      const nextTab = tabs.find((candidate) => candidate.id === tab.id);
      if (nextTab && nextTab.type !== 'graph' && nextTab.path !== tab.path) {
        renameDraft(tab.path, nextTab.path);
      }
    }
    const views = remapMap(this.state.views, oldPath, newPath);
    for (const view of Object.values(views)) {
      view.positions = remapPositions(view.positions, oldPath, newPath);
      view.expanded = view.expanded.map((path) => remapValue(path, oldPath, newPath));
      view.customEdges = view.customEdges.map((edge) => ({
        ...edge,
        from: remapValue(edge.from, oldPath, newPath),
        to: remapValue(edge.to, oldPath, newPath),
      }));
    }
    const listings = Object.fromEntries(
      Object.entries(this.state.listings).filter(([key]) => !isWithin(key, oldPath)),
    );
    const bookmarks = this.state.bookmarks.map((bookmark) => ({
      ...bookmark,
      path: remapValue(bookmark.path, oldPath, newPath),
    }));
    const recents = this.state.recents.map((recent) => ({
      ...recent,
      path: remapValue(recent.path, oldPath, newPath),
    }));
    const recentFiles = this.state.recentFiles.map((path) => remapValue(path, oldPath, newPath));
    const closedPaths: string[] = [];
    for (const current of this.state.tabs) {
      if (current.type !== 'graph' && remapValue(current.path, oldPath, newPath) !== current.path) {
        closedPaths.push(current.path);
      }
    }
    this.setState({ tabs, views, listings, bookmarks, recents, recentFiles });
    for (const path of closedPaths) {
      window.dispatchEvent(new CustomEvent('graph-explorer:editor-closed', { detail: { path } }));
    }
    for (const tab of tabs) {
      if (tab.type === 'graph') void this.ensureListing(tab.rootPath, true, true);
    }
    void this.ensureListing(newPath, true, true);
  }

  // ------------------------------------------------------------ clipboard

  setClipboard(paths: string[], mode: 'copy' | 'cut'): void {
    this.setState({ clipboard: paths.length ? { paths, mode } : null });
  }

  // -------------------------------------------------------------- layout

  updateSettings(patch: Partial<Settings>): void {
    const next = { ...this.state.settings, ...patch };
    this.setState({ settings: next });
    if (patch.showHidden !== undefined && patch.showHidden !== this.state.settings.showHidden) {
      const paths = Object.keys(this.state.listings).slice(0, 200);
      for (const path of paths) void this.ensureListing(path, true, true);
    }
  }

  setInspector(width: number): void {
    this.setState({ inspectorWidth: Math.min(560, Math.max(264, Math.round(width))) });
  }

  toggleInspector(): void {
    this.setState({ inspectorOpen: !this.state.inspectorOpen });
  }

  toggleSidebar(): void {
    this.setState({ sidebarOpen: !this.state.sidebarOpen });
  }

  openModal(modal: ModalState): void {
    this.setState({ modal });
  }

  closeModal(): void {
    this.setState({ modal: null });
  }

  openContextMenu(menu: ContextMenuState): void {
    this.setState({ contextMenu: menu });
  }

  closeContextMenu(): void {
    if (this.state.contextMenu) this.setState({ contextMenu: null });
  }

  dismissToast(id: number): void {
    this.setState({ toasts: this.state.toasts.filter((toast) => toast.id !== id) });
  }

  setActiveSearch(): void {
    this.setState({ search: '' });
    window.dispatchEvent(new CustomEvent('graph-explorer:focus-search'));
  }

  getDraft(path: string) {
    return loadDraft(path);
  }

}

export const store = new Store();
