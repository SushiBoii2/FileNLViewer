/** Shared domain types for Graph Explorer. */

export type FileKind =
  | 'folder'
  | 'text'
  | 'code'
  | 'image'
  | 'video'
  | 'audio'
  | 'archive'
  | 'other';

export interface FsEntry {
  path: string;
  name: string;
  isDir: boolean;
  isSymlink: boolean;
  size: number;
  /** Milliseconds since the Unix epoch, or null when unavailable. */
  modified: number | null;
  created: number | null;
  /** Lowercase extension without the dot. Empty for folders. */
  extension: string;
  kind: FileKind;
  readonly: boolean;
  hidden: boolean;
}

export interface DirListing {
  path: string;
  parent: string | null;
  canonical: string;
  entries: FsEntry[];
  truncated: boolean;
  total: number;
}

export interface Drive {
  name: string;
  path: string;
  kind: string;
}

export interface QuickLocation {
  name: string;
  path: string;
  icon: string;
}

export interface BackendInfo {
  home: string;
  sep: string;
  platform: string;
  version: string;
}

export interface TextPayload {
  content: string;
  size: number;
  truncated: boolean;
  encoding: string;
  modified: number | null;
}

export interface SearchHit {
  path: string;
  name: string;
  isDir: boolean;
  kind: FileKind;
  parent: string;
  modified: number | null;
  size: number;
}

export interface FsChangeEvent {
  dirs: string[];
  paths?: string[];
}

export interface RemoveResult {
  removed: string[];
  errors: { path: string; message: string }[];
}

export type SortMode = 'name' | 'size' | 'modified' | 'kind';

export type QuickFilter = 'all' | 'folders' | 'documents' | 'code' | 'images' | 'video' | 'audio' | 'archives';

export interface FilterState {
  quick: QuickFilter;
  extensions: string;
  name: string;
  /** Show only entries inside this folder. Empty means every folder. */
  folder: string;
  modifiedWithin: 'any' | 'day' | 'week' | 'month' | 'year';
  minSizeKb: number | null;
  maxSizeKb: number | null;
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface CustomEdge {
  id: string;
  from: string;
  to: string;
}

/** Everything remembered about a folder when it is shown as a graph root. */
export interface FolderView {
  expanded: string[];
  positions: Record<string, { x: number; y: number }>;
  customEdges: CustomEdge[];
}

export interface LayoutSnapshot {
  id: string;
  name: string;
  at: number;
  positions: Record<string, { x: number; y: number }>;
  expanded?: string[];
  customEdges?: CustomEdge[];
}

export interface GraphTab {
  id: string;
  type: 'graph';
  rootPath: string;
  title: string;
  history: string[];
  historyIndex: number;
  viewport: Viewport;
  selection: string[];
  hidden: string[];
  filter: FilterState;
  isolated: string | null;
  sort: SortMode;
}

export interface EditorTab {
  id: string;
  type: 'editor';
  path: string;
  name: string;
  dirty: boolean;
  truncated: boolean;
  readOnly: boolean;
}

export interface PreviewTab {
  id: string;
  type: 'preview';
  path: string;
  name: string;
  kind: FileKind;
}

export type Tab = GraphTab | EditorTab | PreviewTab;

export interface Bookmark {
  id: string;
  name: string;
  path: string;
  at: number;
  arrangement?: {
    expanded: string[];
    positions: Record<string, { x: number; y: number }>;
    customEdges: CustomEdge[];
  };
}

export interface RecentFolder {
  path: string;
  name: string;
  at: number;
}

export interface Settings {
  showHidden: boolean;
  animate: boolean;
  thumbnails: boolean;
  snapToGrid: boolean;
  gridSize: number;
  spacing: 'compact' | 'comfortable';
  wordWrap: boolean;
  minimap: boolean;
}

export interface ListingState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  entries: FsEntry[];
  parent: string | null;
  canonical: string | null;
  truncated: boolean;
  total: number;
  error: string | null;
}

export type ModalState =
  | { kind: 'rename'; path: string; name: string; isDir: boolean }
  | { kind: 'create'; dir: string; type: 'file' | 'folder'; name: string }
  | { kind: 'delete'; paths: string[]; permanent: boolean }
  | { kind: 'closeEditor'; tabId: string; path: string; name: string }
  | { kind: 'saveAs'; tabId: string; dir: string; name: string }
  | { kind: 'bookmark'; path: string; name: string }
  | { kind: 'newTab'; path: string }
  | { kind: 'layoutName'; rootPath: string }
  | { kind: 'help' }
  | { kind: 'confirmDiscardAll' };

export interface ContextMenuState {
  x: number;
  y: number;
  paths: string[];
  target: string | null;
  source: 'graph' | 'inspector' | 'sidebar';
}

export interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'error' | 'success';
}

export interface Draft {
  content: string;
  at: number;
  baseModified: number | null;
}

export interface OpenRequest {
  path: string;
  name: string;
  kind: FileKind;
  isDir: boolean;
}
