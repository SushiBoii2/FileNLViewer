import { baseName, parentOf } from '../utils/path';
import type { FilterState, FsEntry, ListingState, SortMode } from '../types';
import type { GEdge, GNode, Graph, GraphInput } from './types';
import { filterIsActive, matchesFilter } from '../utils/fileTypes';

export const NODE_WIDTH = 184;
export const ROOT_WIDTH = 208;
export const NODE_HEIGHT = 46;
export const COLUMN_WIDTH = 272;

function makeRootEntry(input: GraphInput): FsEntry {
  const listing = input.listings[input.rootPath];
  const parent = parentOf(input.rootPath);
  const parentListing = parent ? input.listings[parent] : undefined;
  const known = parentListing?.entries.find((entry) => entry.path === input.rootPath);
  if (known) return known;
  return {
    path: input.rootPath,
    name: baseName(input.rootPath) || input.rootPath,
    isDir: true,
    isSymlink: false,
    size: 0,
    modified: listing?.status === 'ready' ? Date.now() : null,
    created: null,
    extension: '',
    kind: 'folder',
    readonly: false,
    hidden: false,
  };
}

interface RawNode {
  node: GNode;
  children: RawNode[];
}

function compareEntries(a: FsEntry, b: FsEntry, sort: SortMode): number {
  if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
  switch (sort) {
    case 'size':
      return b.size - a.size || a.name.localeCompare(b.name, undefined, { numeric: true });
    case 'modified':
      return (b.modified ?? 0) - (a.modified ?? 0) || a.name.localeCompare(b.name, undefined, { numeric: true });
    case 'kind':
      return a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, undefined, { numeric: true });
    default:
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  }
}

/**
 * Build the visible graph from cached directory listings. Directories are only
 * expanded when their listings are already loaded, so this never triggers IO.
 */
export function buildGraph(input: GraphInput): Graph {
  const expanded = new Set(input.expanded);
  const hidden = new Set(input.hidden);
  const query = input.query.trim().toLowerCase();
  const filtering = filterIsActive(input.filter);

  const rootEntry = makeRootEntry(input);
  const rawRoot: RawNode = {
    node: {
      path: input.rootPath,
      entry: rootEntry,
      parentPath: null,
      depth: 0,
      isRoot: true,
      isExpanded: true,
      isLoading: false,
      error: null,
      childCount: 0,
      context: false,
      matchesSearch: false,
      dimmed: false,
      x: 0,
      y: 0,
      w: ROOT_WIDTH,
      h: NODE_HEIGHT,
      manual: false,
    },
    children: [],
  };

  const buildChildren = (parent: RawNode): void => {
    const listing = input.listings[parent.node.path];
    if (!listing) return;
    if (listing.status === 'error') {
      parent.node.error = listing.error;
      parent.node.isLoading = false;
      return;
    }
    if (listing.status === 'idle') return;
    if (listing.status === 'loading' && listing.entries.length === 0) return;
    parent.node.childCount = listing.total;
    parent.node.isLoading = listing.status === 'loading';
    const visible = listing.entries.filter((entry) => !hidden.has(entry.path));
    visible.sort((a, b) => compareEntries(a, b, input.sort));
    for (const entry of visible) {
      const node: GNode = {
        path: entry.path,
        entry,
        parentPath: parent.node.path,
        depth: parent.node.depth + 1,
        isRoot: false,
        isExpanded: expanded.has(entry.path) && entry.isDir,
        isLoading: entry.isDir && expanded.has(entry.path) && !input.listings[entry.path],
        error: null,
        childCount: 0,
        context: false,
        matchesSearch: false,
        dimmed: false,
        x: 0,
        y: 0,
        w: NODE_WIDTH,
        h: NODE_HEIGHT,
        manual: false,
      };
      const child: RawNode = { node, children: [] };
      parent.children.push(child);
      if (node.isExpanded) buildChildren(child);
      else if (node.isLoading) {
        const listing = input.listings[entry.path];
        if (listing?.status === 'error') {
          node.error = listing.error;
          node.isLoading = false;
        }
      }
    }
  };
  buildChildren(rawRoot);

  // Isolation keeps only the selected node, its ancestors, and its subtree.
  if (input.isolated) {
    const all = new Map<string, RawNode>();
    const index = (raw: RawNode) => {
      all.set(raw.node.path, raw);
      raw.children.forEach(index);
    };
    index(rawRoot);
    if (all.has(input.isolated)) {
      const allowed = new Set<string>();
      let cursor: RawNode | undefined = all.get(input.isolated);
      while (cursor) {
        allowed.add(cursor.node.path);
        cursor = cursor.node.parentPath ? all.get(cursor.node.parentPath) : undefined;
      }
      const collect = (raw: RawNode) => {
        allowed.add(raw.node.path);
        raw.children.forEach(collect);
      };
      collect(all.get(input.isolated)!);
      const prune = (raw: RawNode) => {
        raw.children = raw.children.filter((child) => allowed.has(child.node.path));
        raw.children.forEach(prune);
      };
      prune(rawRoot);
    }
  }

  // Filtering hides non-matches but keeps ancestor folders as quiet context.
  const keep = new Set<string>();
  const visit = (raw: RawNode): boolean => {
    let childKept = false;
    for (const child of raw.children) {
      if (visit(child)) childKept = true;
    }
    const selfMatches = raw.node.isRoot || !filtering || matchesFilter(raw.node.entry, input.filter);
    const keepSelf = selfMatches || childKept;
    if (keepSelf) {
      keep.add(raw.node.path);
      raw.node.context = filtering && !selfMatches;
    }
    return keepSelf;
  };
  visit(rawRoot);

  const nodes: GNode[] = [];
  const edges: GEdge[] = [];
  let matches = 0;
  const flatten = (raw: RawNode, depth: number, parentPath: string | null) => {
    if (!keep.has(raw.node.path)) return;
    raw.node.depth = depth;
    raw.node.parentPath = parentPath;
    if (query) {
      raw.node.matchesSearch = raw.node.entry.name.toLowerCase().includes(query);
      if (raw.node.matchesSearch) matches += 1;
      raw.node.dimmed = !raw.node.matchesSearch;
    } else {
      raw.node.matchesSearch = false;
      raw.node.dimmed = false;
    }
    nodes.push(raw.node);
    if (parentPath) {
      edges.push({ id: `${parentPath}->${raw.node.path}`, from: parentPath, to: raw.node.path, custom: false });
    }
    raw.children.forEach((child) => flatten(child, depth + 1, raw.node.path));
  };
  flatten(rawRoot, 0, null);

  const byPath = new Map(nodes.map((node) => [node.path, node]));
  for (const custom of input.customEdges) {
    if (byPath.has(custom.from) && byPath.has(custom.to)) {
      edges.push({ id: custom.id, from: custom.from, to: custom.to, custom: true });
    }
  }

  return {
    nodes,
    byPath,
    edges,
    matches,
    hasQuery: query.length > 0,
    rect: { x: 0, y: 0, w: 0, h: 0 },
    root: byPath.get(input.rootPath) ?? null,
    manualCount: 0,
  };
}

/** Build graph input from the active tab, its saved view and the search query. */
export function graphInputFor(
  state: {
    listings: Record<string, ListingState>;
  },
  tab: {
    rootPath: string;
    hidden: string[];
    isolated: string | null;
    filter: FilterState;
    sort: SortMode;
  },
  view: { expanded: string[]; customEdges: { id: string; from: string; to: string }[] },
  query: string,
): GraphInput {
  return {
    rootPath: tab.rootPath,
    expanded: view.expanded,
    hidden: tab.hidden,
    isolated: tab.isolated,
    filter: tab.filter,
    sort: tab.sort,
    query,
    customEdges: view.customEdges,
    listings: state.listings,
  };
}
