import type { FileKind, FilterState, FsEntry, ListingState, SortMode } from '../types';

export interface GraphInput {
  rootPath: string;
  expanded: string[];
  hidden: string[];
  isolated: string | null;
  filter: FilterState;
  sort: SortMode;
  query: string;
  customEdges: { id: string; from: string; to: string }[];
  listings: Record<string, ListingState>;
}

export interface GNode {
  path: string;
  entry: FsEntry;
  parentPath: string | null;
  depth: number;
  isRoot: boolean;
  isExpanded: boolean;
  isLoading: boolean;
  error: string | null;
  childCount: number;
  context: boolean;
  matchesSearch: boolean;
  dimmed: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  manual: boolean;
}

export interface GEdge {
  id: string;
  from: string;
  to: string;
  custom: boolean;
}

export interface Graph {
  nodes: GNode[];
  byPath: Map<string, GNode>;
  edges: GEdge[];
  matches: number;
  hasQuery: boolean;
  rect: { x: number; y: number; w: number; h: number };
  root: GNode | null;
  manualCount: number;
}
