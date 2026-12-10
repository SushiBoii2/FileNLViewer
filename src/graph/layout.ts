import { NODE_HEIGHT, ROOT_WIDTH, NODE_WIDTH, COLUMN_WIDTH } from './model';
import type { GNode, Graph } from './types';

export const GAP_X = COLUMN_WIDTH - ROOT_WIDTH;
export const H_GAP = 16;

export interface LayoutOptions {
  positions: Record<string, { x: number; y: number }>;
  spacing: 'compact' | 'comfortable';
  snapToGrid: boolean;
  gridSize: number;
}

/**
 * Tidy horizontal tree layout. Leaves stack vertically; a parent sits at the
 * vertical centre of its children. Saved manual positions win over the result.
 */
export function layoutGraph(graph: Graph, options: LayoutOptions): Graph {
  const gapY = options.spacing === 'compact' ? 10 : 16;
  const children = new Map<string, GNode[]>();
  for (const node of graph.nodes) {
    if (!node.parentPath) continue;
    const list = children.get(node.parentPath);
    if (list) list.push(node);
    else children.set(node.parentPath, [node]);
  }

  let cursor = 0;
  const placed = new Set<string>();
  const place = (node: GNode, depth: number) => {
    if (placed.has(node.path)) return;
    placed.add(node.path);
    const kids = (children.get(node.path) ?? []).filter((child) => !placed.has(child.path));
    node.depth = depth;
    if (kids.length === 0) {
      node.x = depth * COLUMN_WIDTH;
      node.y = cursor;
      cursor += NODE_HEIGHT + gapY;
    } else {
      for (const child of kids) place(child, depth + 1);
      node.x = depth * COLUMN_WIDTH;
      const first = kids[0];
      const last = kids[kids.length - 1];
      node.y = (first.y + last.y) / 2;
    }
  };

  if (graph.root) place(graph.root, 0);
  for (const node of graph.nodes) {
    if (!placed.has(node.path)) place(node, node.depth);
  }

  let manualCount = 0;
  for (const node of graph.nodes) {
    const manual = options.positions[node.path];
    if (manual && Number.isFinite(manual.x) && Number.isFinite(manual.y)) {
      node.x = options.snapToGrid
        ? Math.round(manual.x / options.gridSize) * options.gridSize
        : manual.x;
      node.y = options.snapToGrid
        ? Math.round(manual.y / options.gridSize) * options.gridSize
        : manual.y;
      node.manual = true;
      manualCount += 1;
    } else {
      node.manual = false;
    }
    if (node.isRoot) node.w = ROOT_WIDTH;
    else node.w = NODE_WIDTH;
    node.h = NODE_HEIGHT;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of graph.nodes) {
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
    maxX = Math.max(maxX, node.x + node.w);
    maxY = Math.max(maxY, node.y + node.h);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 600;
    maxY = 400;
  }
  graph.rect = {
    x: minX,
    y: minY,
    w: Math.max(1, maxX - minX),
    h: Math.max(1, maxY - minY),
  };
  graph.manualCount = manualCount;
  return graph;
}
