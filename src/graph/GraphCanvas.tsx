import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { store, type AppState } from '../store/store';
import { useApp } from '../store/useStore';
import { emptyView } from '../store/persistence';
import type { GraphTab, Viewport } from '../types';
import { getBackend } from '../backend';
import { KIND_TINTS, filterIsActive } from '../utils/fileTypes';
import { baseName, isWithin, parentOf } from '../utils/path';
import { clamp } from '../utils/format';
import { Icon } from '../components/Icon';
import { buildGraph, graphInputFor } from './model';
import { layoutGraph } from './layout';
import type { GNode, Graph } from './types';
import { drawChevron, drawKindIcon, fitText, roundRect } from './draw';
import { Minimap } from './Minimap';

interface DragState {
  mode: 'pan' | 'drag' | 'marquee';
  pointerId: number;
  startX: number;
  startY: number;
  startViewport: Viewport;
  moved: boolean;
  selection: string[];
  dragged: Set<string>;
  startPositions: Map<string, { x: number; y: number }>;
  additive: boolean;
}

interface ThumbEntry {
  img: HTMLImageElement | null;
  modified: number | null;
  loading: boolean;
}

const MIN_ZOOM = 0.12;
const MAX_ZOOM = 3;
const NODE_FONT = '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';

function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('.monaco-editor')) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function GraphCanvas() {
  const state = useApp();
  const tab = state.tabs.find((candidate) => candidate.id === state.activeTabId);
  if (!tab || tab.type !== 'graph') return null;
  return <GraphCanvasInner tab={tab} state={state} />;
}

function GraphCanvasInner({ tab, state }: { tab: GraphTab; state: AppState }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const graphRef = useRef<Graph | null>(null);
  const sizeRef = useRef({ w: 800, h: 600, dpr: 1 });
  const viewportRef = useRef<Viewport>({ ...tab.viewport });
  const [viewportState, setViewportState] = useState<Viewport>({ ...tab.viewport });
  const [sizeVersion, setSizeVersion] = useState(0);
  const [focused, setFocused] = useState(false);
  const hoverRef = useRef<{ path: string; part: 'body' | 'chevron' } | null>(null);
  const dropRef = useRef<string | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const marqueeRef = useRef<{ x0: number; y0: number; x1: number; y1: number; additive: boolean } | null>(null);
  const displayRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const paintRef = useRef<() => void>(() => {});
  const rafRef = useRef(0);
  const animRafRef = useRef(0);
  const commitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spaceRef = useRef(false);
  const fittedRef = useRef('');
  const viewportUpdateAt = useRef(0);

  const thumbsRef = useRef<Map<string, ThumbEntry>>(new Map());
  const thumbQueueRef = useRef<{ path: string; modified: number | null }[]>([]);
  const thumbLoadingRef = useRef(0);
  const thumbPendingRef = useRef<Set<string>>(new Set());
  const thumbFailedRef = useRef<Set<string>>(new Set());

  const view = state.views[tab.rootPath] ?? emptyView();
  const settings = state.settings;
  const graph = useMemo(() => {
    const built = buildGraph(graphInputFor(state, tab, view, state.search));
    return layoutGraph(built, {
      positions: view.positions,
      spacing: settings.spacing,
      snapToGrid: settings.snapToGrid,
      gridSize: settings.gridSize,
    });
  }, [
    state.listings,
    state.search,
    tab.rootPath,
    tab.hidden,
    tab.isolated,
    tab.filter,
    tab.sort,
    view,
    settings.spacing,
    settings.snapToGrid,
    settings.gridSize,
  ]);

  graphRef.current = graph;
  const rootListing = state.listings[tab.rootPath];

  const requestDraw = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      paintRef.current();
    });
  }, []);

  const commitViewport = useCallback(
    (immediate = false) => {
      const fire = () => {
        store.setViewport(tab.id, { ...viewportRef.current });
      };
      if (commitTimer.current) clearTimeout(commitTimer.current);
      if (immediate) fire();
      else commitTimer.current = setTimeout(fire, 260);
    },
    [tab.id],
  );

  const applyViewport = useCallback(
    (next: Viewport, immediate = false) => {
      viewportRef.current = next;
      const now = performance.now();
      if (immediate || now - viewportUpdateAt.current > 55) {
        viewportUpdateAt.current = now;
        setViewportState({ ...next });
      }
      requestDraw();
      commitViewport(immediate);
    },
    [commitViewport, requestDraw],
  );

  const screenPos = (event: { clientX: number; clientY: number }) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const nodeAt = useCallback(
    (screenX: number, screenY: number): { node: GNode; part: 'body' | 'chevron' } | null => {
      const current = graphRef.current;
      if (!current) return null;
      const v = viewportRef.current;
      for (let i = current.nodes.length - 1; i >= 0; i -= 1) {
        const node = current.nodes[i];
        const position = displayRef.current.get(node.path) ?? node;
        const x = position.x * v.zoom + v.x;
        const y = position.y * v.zoom + v.y;
        const w = node.w * v.zoom;
        const h = node.h * v.zoom;
        if (screenX < x || screenY < y || screenX > x + w || screenY > y + h) continue;
        if (node.entry.isDir && v.zoom >= 0.5) {
          const cx = x + w - 15 * v.zoom;
          const cy = y + h / 2;
          if (Math.hypot(screenX - cx, screenY - cy) <= Math.max(8, 10 * v.zoom)) {
            return { node, part: 'chevron' };
          }
        }
        return { node, part: 'body' };
      }
      return null;
    },
    [],
  );

  const centerOn = (worldX: number, worldY: number) => {
    const v = viewportRef.current;
    const { w, h } = sizeRef.current;
    applyViewport({ zoom: v.zoom, x: w / 2 - worldX * v.zoom, y: h / 2 - worldY * v.zoom }, true);
  };

  const fitToBounds = useCallback(() => {
    const current = graphRef.current;
    if (!current) return;
    const { w, h } = sizeRef.current;
    const pad = Math.min(76, Math.max(34, Math.min(w, h) * 0.09));
    const rect = current.rect;
    const zoom = clamp(Math.min((w - pad * 2) / Math.max(rect.w, 1), (h - pad * 2) / Math.max(rect.h, 1)), MIN_ZOOM, 1.15);
    const vx = (w - rect.w * zoom) / 2 - rect.x * zoom;
    const vy = (h - rect.h * zoom) / 2 - rect.y * zoom;
    applyViewport({ zoom, x: vx, y: vy }, true);
  }, [applyViewport]);

  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    const v = viewportRef.current;
    const { w, h } = sizeRef.current;
    const mx = cx ?? w / 2;
    const my = cy ?? h / 2;
    const nextZoom = clamp(v.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    const worldX = (mx - v.x) / v.zoom;
    const worldY = (my - v.y) / v.zoom;
    applyViewport({ zoom: nextZoom, x: mx - worldX * nextZoom, y: my - worldY * nextZoom });
  };

  // --------------------------------------------------------------- sizing
  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    const resize = () => {
      const rect = parent.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      sizeRef.current = { w: Math.max(1, rect.width), h: Math.max(1, rect.height), dpr };
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      setSizeVersion((version) => version + 1);
      requestDraw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(parent);
    resize();
    return () => observer.disconnect();
  }, [requestDraw]);

  // Sync viewport on root or tab change.
  useEffect(() => {
    viewportRef.current = { ...tab.viewport };
    setViewportState({ ...tab.viewport });
    fittedRef.current = '';
    requestDraw();
  }, [tab.id, tab.rootPath, requestDraw]);

  // Fit once the first listing is ready.
  useEffect(() => {
    if (rootListing?.status !== 'ready' && rootListing?.status !== 'error') return;
    if (fittedRef.current === tab.rootPath) return;
    fittedRef.current = tab.rootPath;
    fitToBounds();
  }, [rootListing?.status, tab.rootPath, sizeVersion, fitToBounds, graph.nodes.length]);

  // Focus requests from search and reveal actions.
  useEffect(() => {
    const focus = state.focus;
    if (!focus) return;
    const current = graphRef.current;
    const node = current?.byPath.get(focus.path);
    if (!current || !node) return;
    const v = viewportRef.current;
    const { w, h } = sizeRef.current;
    const cx = node.x + node.w / 2;
    const cy = node.y + node.h / 2;
    const sx = cx * v.zoom + v.x;
    const sy = cy * v.zoom + v.y;
    if (sx > 60 && sx < w - 60 && sy > 60 && sy < h - 60) {
      requestDraw();
      return;
    }
    applyViewport({ zoom: v.zoom, x: w / 2 - cx * v.zoom, y: h / 2 - cy * v.zoom }, true);
  }, [state.focus?.tick]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------- thumbnails
  const pumpThumbs = () => {
    while (thumbLoadingRef.current < 3 && thumbQueueRef.current.length > 0) {
      const next = thumbQueueRef.current.shift()!;
      if (thumbsRef.current.has(next.path) || thumbPendingRef.current.has(next.path)) continue;
      thumbLoadingRef.current += 1;
      thumbPendingRef.current.add(next.path);
      getBackend()
        .thumbnail(next.path, 112, next.modified)
        .then((url) => {
          if (!url) throw new Error('no thumbnail');
          const img = new Image();
          img.decoding = 'async';
          img.onload = () => {
            thumbsRef.current.set(next.path, { img, modified: next.modified, loading: false });
            thumbLoadingRef.current -= 1;
            thumbPendingRef.current.delete(next.path);
            if (thumbsRef.current.size > 400) thumbsRef.current.clear();
            requestDraw();
            pumpThumbs();
          };
          img.onerror = () => {
            thumbFailedRef.current.add(next.path);
            thumbLoadingRef.current -= 1;
            thumbPendingRef.current.delete(next.path);
            thumbsRef.current.set(next.path, { img: null, modified: next.modified, loading: false });
            pumpThumbs();
          };
          img.src = url;
        })
        .catch(() => {
          thumbFailedRef.current.add(next.path);
          thumbLoadingRef.current -= 1;
          thumbPendingRef.current.delete(next.path);
          thumbsRef.current.set(next.path, { img: null, modified: next.modified, loading: false });
          pumpThumbs();
        });
    }
  };

  const ensureThumb = (node: GNode) => {
    if (!settings.thumbnails || node.entry.kind !== 'image') return;
    const key = node.path;
    const cached = thumbsRef.current.get(key);
    if (cached) {
      if (cached.loading || cached.modified === node.entry.modified || thumbFailedRef.current.has(key)) return;
      thumbsRef.current.delete(key);
    }
    if (thumbPendingRef.current.has(key) || thumbFailedRef.current.has(key)) return;
    thumbQueueRef.current.push({ path: key, modified: node.entry.modified });
    pumpThumbs();
  };

  // ------------------------------------------------------------ animation
  useEffect(() => {
    if (animRafRef.current) cancelAnimationFrame(animRafRef.current);
    const display = displayRef.current;
    const visible = new Set(graph.nodes.map((node) => node.path));
    for (const key of [...display.keys()]) {
      if (!visible.has(key)) display.delete(key);
    }
    const targets = new Map<string, { x: number; y: number }>();
    for (const node of graph.nodes) {
      targets.set(node.path, { x: node.x, y: node.y });
      if (!display.has(node.path)) {
        const parent = node.parentPath ? display.get(node.parentPath) : null;
        display.set(node.path, parent ? { x: parent.x, y: parent.y } : { x: node.x - 26, y: node.y });
      }
    }
    if (!settings.animate) {
      for (const [path, target] of targets) display.set(path, target);
      requestDraw();
      return;
    }
    const from = new Map(display);
    const start = performance.now();
    const duration = 250;
    const step = (time: number) => {
      const progress = Math.min(1, (time - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      for (const [path, target] of targets) {
        const source = from.get(path) ?? target;
        display.set(path, {
          x: source.x + (target.x - source.x) * eased,
          y: source.y + (target.y - source.y) * eased,
        });
      }
      requestDraw();
      if (progress < 1) animRafRef.current = requestAnimationFrame(step);
    };
    animRafRef.current = requestAnimationFrame(step);
    return () => {
      if (animRafRef.current) cancelAnimationFrame(animRafRef.current);
    };
  }, [graph, settings.animate, requestDraw]);

  // Selection / thumbnail changes need a repaint.
  useEffect(() => {
    requestDraw();
  }, [tab.selection, tab.hidden, tab.isolated, state.search, settings, requestDraw]);

  // --------------------------------------------------------------- input
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const { x, y } = screenPos(event);
      const delta = event.deltaMode === 1 ? event.deltaY * 0.045 : event.deltaY * 0.0016;
      zoomAt(Math.exp(-delta), x, y);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || isTypingTarget(event.target)) return;
      if (store.getState().modal) return;
      if (!spaceRef.current) {
        spaceRef.current = true;
        const canvas = canvasRef.current;
        if (canvas) canvas.style.cursor = 'grab';
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return;
      spaceRef.current = false;
      const canvas = canvasRef.current;
      if (canvas) canvas.style.cursor = hoverRef.current ? 'pointer' : 'default';
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  useEffect(() => {
    const fit = () => fitToBounds();
    const selectAll = () => {
      const current = graphRef.current;
      if (current) store.selectPaths(current.nodes.map((node) => node.path));
    };
    window.addEventListener('graph-explorer:fit', fit);
    window.addEventListener('graph-explorer:select-all', selectAll);
    return () => {
      window.removeEventListener('graph-explorer:fit', fit);
      window.removeEventListener('graph-explorer:select-all', selectAll);
    };
  }, [fitToBounds]);

  useEffect(
    () => () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      if (animRafRef.current) {
        cancelAnimationFrame(animRafRef.current);
        animRafRef.current = 0;
      }
      if (commitTimer.current) {
        clearTimeout(commitTimer.current);
        store.setViewport(tab.id, { ...viewportRef.current });
      }
    },
    [tab.id],
  );

  const findDropTarget = (screenX: number, screenY: number, dragged: Set<string>): string | null => {
    const current = graphRef.current;
    if (!current) return null;
    const v = viewportRef.current;
    for (let i = current.nodes.length - 1; i >= 0; i -= 1) {
      const node = current.nodes[i];
      if (!node.entry.isDir || dragged.has(node.path)) continue;
      if ([...dragged].some((source) => isWithin(node.path, source))) continue;
      const position = displayRef.current.get(node.path) ?? node;
      const x = position.x * v.zoom + v.x;
      const y = position.y * v.zoom + v.y;
      const w = node.w * v.zoom;
      const h = node.h * v.zoom;
      if (screenX >= x && screenX <= x + w && screenY >= y && screenY <= y + h) return node.path;
    }
    return null;
  };

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 && event.button !== 1) return;
    const canvas = event.currentTarget;
    canvas.focus({ preventScroll: true });
    const { x, y } = screenPos(event);
    const v = viewportRef.current;
    if (event.button === 1 || spaceRef.current) {
      event.preventDefault();
      dragRef.current = {
        mode: 'pan',
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startViewport: { ...v },
        moved: false,
        selection: [],
        dragged: new Set(),
        startPositions: new Map(),
        additive: false,
      };
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = 'grabbing';
      return;
    }

    const hit = nodeAt(x, y);
    if (store.getState().linkSource) {
      if (hit) store.finishLink(hit.node.path);
      else store.cancelLink();
      return;
    }

    if (hit) {
      if (hit.part === 'chevron') {
        store.toggleFolder(hit.node.path);
        return;
      }
      const tabNow = store.getState().tabs.find((candidate) => candidate.id === tab.id);
      const currentSelection = tabNow && tabNow.type === 'graph' ? tabNow.selection : [];
      let selection = currentSelection;
      if (event.shiftKey || event.ctrlKey || event.metaKey) {
        store.selectPaths([hit.node.path], 'toggle');
        selection = currentSelection.includes(hit.node.path)
          ? currentSelection.filter((path) => path !== hit.node.path)
          : [...currentSelection, hit.node.path];
      } else if (!currentSelection.includes(hit.node.path)) {
        store.selectPaths([hit.node.path]);
        selection = [hit.node.path];
      }
      const dragged = new Set<string>();
      for (const node of graph.nodes) {
        if (selection.includes(node.path)) {
          dragged.add(node.path);
          continue;
        }
        let parent = node.parentPath;
        while (parent) {
          if (selection.includes(parent)) {
            dragged.add(node.path);
            break;
          }
          parent = graph.byPath.get(parent)?.parentPath ?? null;
        }
      }
      const startPositions = new Map<string, { x: number; y: number }>();
      for (const path of dragged) {
        const node = graph.byPath.get(path);
        if (!node) continue;
        const position = displayRef.current.get(path) ?? node;
        startPositions.set(path, { x: position.x, y: position.y });
      }
      dragRef.current = {
        mode: 'drag',
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startViewport: { ...v },
        moved: false,
        selection,
        dragged,
        startPositions,
        additive: false,
      };
      canvas.setPointerCapture(event.pointerId);
    } else {
      if (!event.shiftKey) store.clearSelection();
      marqueeRef.current = {
        x0: x,
        y0: y,
        x1: x,
        y1: y,
        additive: event.shiftKey,
      };
      dragRef.current = {
        mode: 'marquee',
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startViewport: { ...v },
        moved: false,
        selection: [],
        dragged: new Set(),
        startPositions: new Map(),
        additive: event.shiftKey,
      };
      canvas.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    const { x, y } = screenPos(event);
    if (!drag) {
      const hit = nodeAt(x, y);
      const changed =
        (hit?.node.path ?? null) !== (hoverRef.current?.path ?? null) ||
        (hit?.part ?? null) !== (hoverRef.current?.part ?? null);
      if (changed) {
        hoverRef.current = hit ? { path: hit.node.path, part: hit.part } : null;
        if (canvasRef.current) {
          canvasRef.current.style.cursor = spaceRef.current
            ? 'grab'
            : hit?.part === 'chevron'
              ? 'pointer'
              : hit
                ? 'pointer'
                : 'default';
        }
        requestDraw();
      }
      return;
    }
    if (event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;

    if (drag.mode === 'pan') {
      applyViewport({ ...drag.startViewport, x: drag.startViewport.x + dx, y: drag.startViewport.y + dy });
      return;
    }

    if (drag.mode === 'marquee') {
      if (marqueeRef.current) {
        marqueeRef.current.x1 = x;
        marqueeRef.current.y1 = y;
      }
      requestDraw();
      return;
    }

    if (event.altKey) {
      const target = findDropTarget(x, y, drag.dragged);
      if (dropRef.current !== target) {
        dropRef.current = target;
        requestDraw();
      }
      return;
    }
    if (dropRef.current) {
      dropRef.current = null;
      requestDraw();
    }

    const v = viewportRef.current;
    let worldDx = dx / v.zoom;
    let worldDy = dy / v.zoom;
    if (settings.snapToGrid) {
      const primaryPath = drag.selection[0];
      const primaryStart = primaryPath ? drag.startPositions.get(primaryPath) : null;
      if (primaryStart) {
        const grid = settings.gridSize;
        const targetX = Math.round((primaryStart.x + worldDx) / grid) * grid;
        const targetY = Math.round((primaryStart.y + worldDy) / grid) * grid;
        worldDx = targetX - primaryStart.x;
        worldDy = targetY - primaryStart.y;
      }
    }
    for (const [path, start] of drag.startPositions) {
      displayRef.current.set(path, { x: start.x + worldDx, y: start.y + worldDy });
    }
    requestDraw();
  };

  const finishPointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    const canvas = event.currentTarget;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (!drag || event.pointerId !== drag.pointerId) return;
    dragRef.current = null;

    if (drag.mode === 'pan') {
      commitViewport(true);
      setViewportState({ ...viewportRef.current });
      canvas.style.cursor = spaceRef.current ? 'grab' : 'default';
      return;
    }

    if (drag.mode === 'drag') {
      if (drag.moved) {
        if (dropRef.current) {
          const target = dropRef.current;
          dropRef.current = null;
          const sources = drag.selection.length > 0 ? drag.selection : [...drag.dragged];
          void store.moveTo(sources, target);
          for (const node of graph.nodes) {
            const position = displayRef.current.get(node.path);
            if (position) displayRef.current.set(node.path, { x: node.x, y: node.y });
          }
        } else {
          const positions: Record<string, { x: number; y: number }> = {};
          for (const path of drag.dragged) {
            const position = displayRef.current.get(path);
            if (position) positions[path] = { x: Math.round(position.x * 10) / 10, y: Math.round(position.y * 10) / 10 };
          }
          store.commitPositions(tab.id, positions);
        }
      }
      dropRef.current = null;
      requestDraw();
      return;
    }

    if (drag.mode === 'marquee') {
      const marquee = marqueeRef.current;
      marqueeRef.current = null;
      if (marquee && (Math.abs(marquee.x1 - marquee.x0) > 3 || Math.abs(marquee.y1 - marquee.y0) > 3)) {
        const v = viewportRef.current;
        const left = Math.min(marquee.x0, marquee.x1);
        const right = Math.max(marquee.x0, marquee.x1);
        const top = Math.min(marquee.y0, marquee.y1);
        const bottom = Math.max(marquee.y0, marquee.y1);
        const paths: string[] = [];
        for (const node of graph.nodes) {
          const position = displayRef.current.get(node.path) ?? node;
          const nx = position.x * v.zoom + v.x;
          const ny = position.y * v.zoom + v.y;
          const nw = node.w * v.zoom;
          const nh = node.h * v.zoom;
          if (nx < right && nx + nw > left && ny < bottom && ny + nh > top) paths.push(node.path);
        }
        if (paths.length > 0) {
          const current = store.getState().tabs.find((candidate) => candidate.id === tab.id);
          const previous = current && current.type === 'graph' ? current.selection : [];
          store.selectPaths(marquee.additive ? [...previous, ...paths] : paths);
        }
      }
      requestDraw();
    }
    canvas.style.cursor = spaceRef.current ? 'grab' : 'default';
  };

  const onDoubleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = screenPos(event);
    const hit = nodeAt(x, y);
    if (!hit) return;
    void store.openEntry(hit.node.entry);
  };

  const onContextMenu = (event: React.MouseEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const { x, y } = screenPos(event);
    const hit = nodeAt(x, y);
    const tabNow = store.getState().tabs.find((candidate) => candidate.id === tab.id);
    const selection = tabNow && tabNow.type === 'graph' ? tabNow.selection : [];
    let paths: string[] = [];
    if (hit) {
      if (!selection.includes(hit.node.path)) {
        store.selectPaths([hit.node.path]);
        paths = [hit.node.path];
      } else {
        paths = selection;
      }
    }
    store.openContextMenu({
      x: event.clientX,
      y: event.clientY,
      paths,
      target: tab.rootPath,
      source: 'graph',
    });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLCanvasElement>) => {
    const current = graphRef.current;
    if (!current) return;
    const tabNow = store.getState().tabs.find((candidate) => candidate.id === tab.id);
    const selection = tabNow && tabNow.type === 'graph' ? tabNow.selection : [];
    const selectedPath = selection[selection.length - 1] ?? current.root?.path ?? '';
    const selectedNode = selectedPath ? current.byPath.get(selectedPath) : undefined;
    const { w, h } = sizeRef.current;

    const selectNode = (node: GNode | undefined) => {
      if (!node) return;
      store.selectPaths([node.path]);
      store.focusPath(node.path);
    };

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (!selectedNode) return;
      if (selectedNode.entry.isDir && !view.expanded.includes(selectedNode.path)) {
        void store.expandFolder(selectedNode.path);
        return;
      }
      const child = current.nodes.find((node) => node.parentPath === selectedNode.path);
      selectNode(child);
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (!selectedNode) return;
      if (selectedNode.entry.isDir && view.expanded.includes(selectedNode.path)) {
        store.collapseFolder(selectedNode.path);
        return;
      }
      if (selectedNode.parentPath) {
        selectNode(current.byPath.get(selectedNode.parentPath));
      }
      return;
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      if (!selectedNode) return;
      const origin = displayRef.current.get(selectedNode.path) ?? selectedNode;
      const ox = origin.x + selectedNode.w / 2;
      const oy = origin.y + selectedNode.h / 2;
      let best: GNode | null = null;
      let bestScore = Infinity;
      for (const node of current.nodes) {
        if (node.path === selectedNode.path) continue;
        const position = displayRef.current.get(node.path) ?? node;
        const cx = position.x + node.w / 2;
        const cy = position.y + node.h / 2;
        const dy = cy - oy;
        if (event.key === 'ArrowDown' ? dy <= 12 : dy >= -12) continue;
        const score = Math.abs(dy) + Math.abs(cx - ox) * 0.35;
        if (score < bestScore) {
          bestScore = score;
          best = node;
        }
      }
      selectNode(best ?? undefined);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (selectedNode) void store.openEntry(selectedNode.entry);
      return;
    }
    if (event.key === 'Backspace') {
      event.preventDefault();
      void store.goUp();
      return;
    }
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      zoomAt(1.18, w / 2, h / 2);
      return;
    }
    if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      zoomAt(1 / 1.18, w / 2, h / 2);
      return;
    }
    if (event.key === '0') {
      event.preventDefault();
      fitToBounds();
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      selectNode(current.root ?? undefined);
      return;
    }
    if (event.key === 'Escape') {
      store.cancelLink();
      store.clearSelection();
    }
  };

  // ---------------------------------------------------------------- paint
  paintRef.current = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const current = graphRef.current;
    if (!current) return;
    const { w, h, dpr } = sizeRef.current;
    const v = viewportRef.current;
    const zoom = v.zoom;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const bg = ctx.createRadialGradient(w * 0.5, -h * 0.25, 40, w * 0.5, 0, Math.max(w, h) * 0.95);
    bg.addColorStop(0, '#111114');
    bg.addColorStop(0.55, '#0b0b0d');
    bg.addColorStop(1, '#08080a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    let spacing = 26;
    while (spacing * zoom < 15) spacing *= 2;
    while (spacing * zoom > 70) spacing /= 2;
    const worldLeft = (0 - v.x) / zoom;
    const worldTop = (0 - v.y) / zoom;
    const worldRight = (w - v.x) / zoom;
    const worldBottom = (h - v.y) / zoom;
    ctx.fillStyle = 'rgba(255,255,255,0.055)';
    const startX = Math.floor(worldLeft / spacing) * spacing;
    const startY = Math.floor(worldTop / spacing) * spacing;
    for (let wx = startX; wx <= worldRight; wx += spacing) {
      const px = wx * zoom + v.x;
      for (let wy = startY; wy <= worldBottom; wy += spacing) {
        const py = wy * zoom + v.y;
        ctx.fillRect(px, py, 1.2, 1.2);
      }
    }

    const display = displayRef.current;
    const selection = new Set(tab.selection);
    const edgeHighlight = new Set<string>();
    let chainNode: GNode | null = current.root;
    const primaryPath = tab.selection[0];
    if (primaryPath) {
      chainNode = current.byPath.get(primaryPath) ?? current.root;
    }
    while (chainNode?.parentPath) {
      edgeHighlight.add(`${chainNode.parentPath}->${chainNode.path}`);
      chainNode = current.byPath.get(chainNode.parentPath) ?? null;
    }

    const edgesToDraw: { sx: number; sy: number; ex: number; ey: number; custom: boolean; highlighted: boolean }[] = [];
    for (const edge of current.edges) {
      const from = current.byPath.get(edge.from);
      const to = current.byPath.get(edge.to);
      if (!from || !to) continue;
      const fromPos = display.get(edge.from) ?? from;
      const toPos = display.get(edge.to) ?? to;
      const sx = (fromPos.x + from.w) * zoom + v.x;
      const sy = (fromPos.y + from.h / 2) * zoom + v.y;
      const ex = toPos.x * zoom + v.x;
      const ey = (toPos.y + to.h / 2) * zoom + v.y;
      if (
        Math.max(sx, ex) < -40 ||
        Math.min(sx, ex) > w + 40 ||
        Math.max(sy, ey) < -40 ||
        Math.min(sy, ey) > h + 40
      ) {
        continue;
      }
      const highlighted =
        edge.custom
          ? selection.has(edge.from) || selection.has(edge.to)
          : edgeHighlight.has(edge.id) || selection.has(edge.from);
      edgesToDraw.push({ sx, sy, ex, ey, custom: edge.custom, highlighted });
    }

    const strokeEdge = (edge: (typeof edgesToDraw)[number]) => {
      const cursor = Math.max(28, Math.abs(edge.ex - edge.sx) * 0.45);
      ctx.beginPath();
      ctx.moveTo(edge.sx, edge.sy);
      ctx.bezierCurveTo(edge.sx + cursor, edge.sy, edge.ex - cursor, edge.ey, edge.ex, edge.ey);
      if (edge.custom) {
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = edge.highlighted ? 'rgba(233,233,237,0.5)' : 'rgba(233,233,237,0.2)';
        ctx.lineWidth = 1;
      } else {
        ctx.setLineDash([]);
        ctx.strokeStyle = edge.highlighted ? 'rgba(233,233,237,0.32)' : 'rgba(233,233,237,0.075)';
        ctx.lineWidth = edge.highlighted ? Math.max(1.2, 1.7 * zoom) : Math.max(0.75, 1.15 * zoom);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (!edge.custom) {
        ctx.beginPath();
        ctx.fillStyle = edge.highlighted ? 'rgba(233,233,237,0.55)' : 'rgba(233,233,237,0.2)';
        ctx.arc(edge.ex, edge.ey, edge.highlighted ? 2.2 : 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    for (const edge of edgesToDraw.filter((edge) => !edge.highlighted)) strokeEdge(edge);
    for (const edge of edgesToDraw.filter((edge) => edge.highlighted)) strokeEdge(edge);

    const query = state.search.trim();
    const dragging = dragRef.current?.mode === 'drag' ? dragRef.current.dragged : null;
    const primarySelected = tab.selection[tab.selection.length - 1] ?? null;

    const drawNode = (node: GNode) => {
      const position = display.get(node.path) ?? node;
      const x = position.x * zoom + v.x;
      const y = position.y * zoom + v.y;
      const nw = node.w * zoom;
      const nh = node.h * zoom;
      if (x + nw < -60 || y + nh < -60 || x > w + 60 || y > h + 60) return;

      const selected = selection.has(node.path);
      const hovered = hoverRef.current?.path === node.path;
      const isDrop = dropRef.current === node.path;
      const isDragging = dragging?.has(node.path) ?? false;
      const dim = (query ? (node.matchesSearch ? 1 : 0.4) : 1) * (node.context ? 0.6 : 1);
      ctx.globalAlpha = dim;

      if (selected) {
        ctx.save();
        ctx.shadowColor = 'rgba(233,233,237,0.18)';
        ctx.shadowBlur = 16;
      }
      roundRect(ctx, x, y, nw, nh, Math.max(3, 9 * zoom));
      const gradient = ctx.createLinearGradient(x, y, x, y + nh);
      if (selected) {
        gradient.addColorStop(0, '#1d1d22');
        gradient.addColorStop(1, '#17171b');
      } else if (node.isRoot) {
        gradient.addColorStop(0, '#18181c');
        gradient.addColorStop(1, '#121215');
      } else {
        gradient.addColorStop(0, '#151518');
        gradient.addColorStop(1, '#101013');
      }
      ctx.fillStyle = gradient;
      ctx.fill();
      if (selected) ctx.restore();

      ctx.lineWidth = selected ? 1.2 : 1;
      ctx.strokeStyle = isDrop
        ? 'rgba(233,233,237,0.9)'
        : selected
          ? 'rgba(233,233,237,0.78)'
          : hovered
            ? 'rgba(233,233,237,0.28)'
            : 'rgba(233,233,237,0.1)';
      if (isDrop) ctx.setLineDash([4, 3]);
      roundRect(ctx, x + 0.5, y + 0.5, nw - 1, nh - 1, Math.max(3, 9 * zoom));
      ctx.stroke();
      ctx.setLineDash([]);

      const tint = KIND_TINTS[node.entry.kind];
      if (zoom > 0.32) {
        ctx.fillStyle = withAlpha(tint, 0.7);
        roundRect(ctx, x + 6 * zoom, y + 10 * zoom, Math.max(1.5, 2.2 * zoom), nh - 20 * zoom, 1.5);
        ctx.fill();
      }

      const padding = 12 * zoom;
      const thumbSize = 30 * zoom;
      const canThumb = settings.thumbnails && node.entry.kind === 'image' && zoom >= 0.62 && nh > 30;
      let textX = x + padding + 15 * zoom;
      if (canThumb) {
        ensureThumb(node);
        const thumb = thumbsRef.current.get(node.path);
        if (thumb?.img) {
          ctx.save();
          roundRect(ctx, x + padding, y + (nh - thumbSize) / 2, thumbSize, thumbSize, 4 * zoom);
          ctx.clip();
          ctx.drawImage(thumb.img, x + padding, y + (nh - thumbSize) / 2, thumbSize, thumbSize);
          ctx.restore();
          ctx.strokeStyle = 'rgba(255,255,255,0.12)';
          ctx.lineWidth = 1;
          roundRect(ctx, x + padding, y + (nh - thumbSize) / 2, thumbSize, thumbSize, 4 * zoom);
          ctx.stroke();
        } else {
          drawKindIcon(ctx, node.entry.kind, x + padding + 4 * zoom, y + (nh - 16 * zoom) / 2, 16 * zoom, withAlpha(tint, 0.9));
        }
        textX = x + padding + thumbSize + 9 * zoom;
      } else {
        drawKindIcon(ctx, node.entry.kind, x + padding + 2 * zoom, y + (nh - 16 * zoom) / 2, 16 * zoom, withAlpha(tint, 0.95));
        textX = x + padding + 21 * zoom;
      }

      const showChevron = node.entry.isDir && zoom >= 0.48;
      const textRoom = x + nw - textX - (showChevron ? 24 * zoom : 10 * zoom);
      if (zoom >= 0.35 && textRoom > 16) {
        const nameSize = clamp(11.5 * zoom, 8.5, 15);
        ctx.font = `500 ${nameSize}px ${NODE_FONT}`;
        ctx.fillStyle = selected || node.matchesSearch ? '#f1f1f4' : node.context ? 'rgba(233,233,237,0.6)' : 'rgba(233,233,237,0.88)';
        ctx.textBaseline = 'alphabetic';
        const showMeta = nh >= 36;
        const nameY = showMeta ? y + nh * 0.45 : y + nh / 2 + nameSize * 0.35;
        const label = fitText(ctx, node.entry.name || node.path, Math.max(12, textRoom));
        ctx.fillText(label, textX, nameY);

        if (showMeta) {
          const metaSize = clamp(9 * zoom, 7.5, 10.5);
          ctx.font = `400 ${metaSize}px ${NODE_FONT}`;
          ctx.fillStyle = node.matchesSearch && query ? 'rgba(233,233,237,0.8)' : 'rgba(233,233,237,0.4)';
          let meta: string;
          if (node.error) meta = 'unavailable';
          else if (node.entry.isDir) {
            if (node.isLoading) meta = 'loading…';
            else if (node.isRoot) meta = `${node.childCount} item${node.childCount === 1 ? '' : 's'} · current folder`;
            else if (node.childCount > 0) meta = `${node.childCount} item${node.childCount === 1 ? '' : 's'}`;
            else if (node.isExpanded) meta = 'empty folder';
            else meta = 'folder';
          } else {
            const ext = node.entry.extension ? node.entry.extension.toUpperCase() : 'FILE';
            meta = `${ext} · ${formatNodeSize(node.entry.size)}`;
          }
          ctx.fillText(fitText(ctx, meta, Math.max(10, textRoom)), textX, y + nh * 0.7);
        }
      }

      if (showChevron) {
        const cx = x + nw - 15 * zoom;
        const cy = y + nh / 2;
        const radius = Math.max(7, 8.5 * zoom);
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = hovered || selected ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.035)';
        ctx.fill();
        drawChevron(
          ctx,
          cx,
          cy,
          7 * zoom,
          node.isExpanded,
          hovered || selected ? 'rgba(233,233,237,0.85)' : 'rgba(233,233,237,0.45)',
        );
      }

      if ((hovered || selected) && zoom >= 0.6) {
        ctx.strokeStyle = 'rgba(233,233,237,0.4)';
        ctx.fillStyle = '#0b0b0d';
        ctx.lineWidth = 1;
        for (const px of [x, x + nw]) {
          ctx.beginPath();
          ctx.arc(px, y + nh / 2, 2.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      if (query && node.matchesSearch && primarySelected === node.path) {
        ctx.strokeStyle = 'rgba(233,233,237,0.5)';
        ctx.lineWidth = 1;
        roundRect(ctx, x - 4, y - 4, nw + 8, nh + 8, 12 * zoom);
        ctx.stroke();
      }

      if (isDragging) {
        ctx.strokeStyle = 'rgba(233,233,237,0.22)';
        ctx.lineWidth = 1;
        roundRect(ctx, x + 2, y + 2, nw - 4, nh - 4, 7 * zoom);
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
    };

    for (const node of current.nodes) drawNode(node);

    if (dropRef.current) {
      const node = current.byPath.get(dropRef.current);
      if (node) {
        const position = display.get(node.path) ?? node;
        const x = position.x * zoom + v.x;
        const y = position.y * zoom + v.y;
        const nw = node.w * zoom;
        const nh = node.h * zoom;
        ctx.fillStyle = 'rgba(233,233,237,0.07)';
        roundRect(ctx, x - 3, y - 3, nw + 6, nh + 6, 11 * zoom);
        ctx.fill();
        ctx.font = `500 ${clamp(10 * zoom, 8, 12)}px ${NODE_FONT}`;
        const label = `Move into ${baseName(node.path)}`;
        const width = ctx.measureText(label).width + 16;
        const lx = x + nw / 2 - width / 2;
        const ly = y + nh + 8;
        ctx.fillStyle = 'rgba(233,233,237,0.92)';
        roundRect(ctx, lx, ly, width, 22, 4);
        ctx.fill();
        ctx.fillStyle = '#0b0b0d';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x + nw / 2, ly + 11.5);
        ctx.textAlign = 'left';
      }
    }

    const marquee = marqueeRef.current;
    if (marquee) {
      const left = Math.min(marquee.x0, marquee.x1);
      const top = Math.min(marquee.y0, marquee.y1);
      const mw = Math.abs(marquee.x1 - marquee.x0);
      const mh = Math.abs(marquee.y1 - marquee.y0);
      ctx.fillStyle = 'rgba(233,233,237,0.05)';
      ctx.fillRect(left, top, mw, mh);
      ctx.strokeStyle = 'rgba(233,233,237,0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(left + 0.5, top + 0.5, mw, mh);
      ctx.setLineDash([]);
    }

    if (state.linkSource) {
      const source = current.byPath.get(state.linkSource);
      if (source) {
        const position = display.get(source.path) ?? source;
        ctx.strokeStyle = 'rgba(233,233,237,0.35)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 4]);
        roundRect(
          ctx,
          position.x * zoom + v.x - 5,
          position.y * zoom + v.y - 5,
          source.w * zoom + 10,
          source.h * zoom + 10,
          12 * zoom,
        );
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    if (!focused) {
      ctx.strokeStyle = 'rgba(233,233,237,0.06)';
      ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    }
  };

  useEffect(() => {
    requestDraw();
  }, [graph, requestDraw]);

  const filterActive = filterIsActive(tab.filter);
  const showEmpty =
    rootListing?.status === 'ready' && rootListing.entries.length === 0 && graph.nodes.length <= 1;
  const showNoMatch =
    !!rootListing &&
    rootListing.status === 'ready' &&
    rootListing.entries.length > 0 &&
    graph.nodes.length <= 1 &&
    (filterActive || tab.hidden.length > 0 || !!tab.isolated || state.search.trim().length > 0);
  const showError = rootListing?.status === 'error';

  return (
    <>
      <canvas
        ref={canvasRef}
        className="graph-canvas"
        tabIndex={0}
        aria-label={`Filesystem graph of ${tab.rootPath}. ${graph.nodes.length} nodes. Use arrow keys to move, Enter to open.`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onPointerLeave={() => {
          if (!dragRef.current) {
            hoverRef.current = null;
            requestDraw();
          }
        }}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
        onKeyDown={onKeyDown}
        onFocus={() => {
          setFocused(true);
          requestDraw();
        }}
        onBlur={() => {
          setFocused(false);
          requestDraw();
        }}
      />

      <div className="graph-overlays">
        <div className="zoom-controls">
          <button className="zoom-btn" title="Zoom out (-)" aria-label="Zoom out" onClick={() => zoomAt(1 / 1.22)}>
            <Icon name="zoomOut" size={14} />
          </button>
          <button
            className="zoom-btn zoom-level"
            title="Fit graph (0)"
            aria-label="Fit graph"
            onClick={() => fitToBounds()}
          >
            {Math.round(viewportState.zoom * 100)}%
          </button>
          <button className="zoom-btn" title="Zoom in (+)" aria-label="Zoom in" onClick={() => zoomAt(1.22)}>
            <Icon name="zoomIn" size={14} />
          </button>
          <span className="zoom-sep" />
          <button className="zoom-btn" title="Fit to screen (0)" aria-label="Fit to screen" onClick={() => fitToBounds()}>
            <Icon name="fit" size={13} />
          </button>
        </div>

        {settings.minimap && graph.nodes.length > 2 && (
          <div className="minimap">
            <span className="minimap-label">Map</span>
            <Minimap
              graph={graph}
              viewport={viewportState}
              width={194}
              height={126}
              onCenter={(worldX, worldY) => centerOn(worldX, worldY)}
            />
          </div>
        )}

        {state.linkSource && (
          <div className="graph-hint">
            <Icon name="link" size={13} /> Visual link from{' '}
            <b style={{ fontWeight: 500, color: 'var(--text)' }}>
              {baseName(state.linkSource)}
            </b>
            <span className="key">Esc</span>
            <button aria-label="Cancel link" title="Cancel" onClick={() => store.cancelLink()}>
              <Icon name="x" size={12} />
            </button>
          </div>
        )}

        {state.loadingCount > 0 && graph.nodes.length <= 1 && (
          <div className="graph-hint" style={{ top: 12 }}>
            <span className="spinner" /> Reading folder…
          </div>
        )}

        {rootListing?.truncated && !showError && (
          <div className="graph-hint" style={{ top: 12, left: 12, transform: 'none' }}>
            <Icon name="info" size={13} /> Showing the first {rootListing.total.toLocaleString()} entries
          </div>
        )}

        {showError && (
          <div className="graph-message">
            <div className="graph-message-card">
              <div className="glyph">
                <Icon name="alert" size={18} />
              </div>
              <h3>This folder is unavailable</h3>
              <p>{rootListing?.error ?? 'Windows could not read this folder.'}</p>
              <div className="graph-message-actions">
                <button className="btn" onClick={() => void store.refreshListing(tab.rootPath)}>
                  <Icon name="refresh" size={13} /> Retry
                </button>
                <button className="btn" onClick={() => void store.goUp()} disabled={!parentOf(tab.rootPath)}>
                  <Icon name="arrowUp" size={13} /> Parent folder
                </button>
                <button className="btn ghost" onClick={() => void store.addLocation()}>
                  Add a location
                </button>
              </div>
            </div>
          </div>
        )}

        {!showError && showEmpty && (
          <div className="graph-message">
            <div className="graph-message-card">
              <div className="glyph">
                <Icon name="folder" size={18} />
              </div>
              <h3>This folder is empty</h3>
              <p>Create a file or folder here. Changes apply to the real filesystem.</p>
              <div className="graph-message-actions">
                <button className="btn primary" onClick={() => store.requestCreate(tab.rootPath, 'file')}>
                  <Icon name="plus" size={13} /> New file
                </button>
                <button className="btn" onClick={() => store.requestCreate(tab.rootPath, 'folder')}>
                  <Icon name="folder" size={13} /> New folder
                </button>
              </div>
            </div>
          </div>
        )}

        {!showError && showNoMatch && (
          <div className="graph-message">
            <div className="graph-message-card">
              <div className="glyph">
                <Icon name="sliders" size={18} />
              </div>
              <h3>No nodes match</h3>
              <p>
                The folder has {rootListing?.entries.length ?? 0} entries, but the current filter, search or hidden
                nodes hide them all.
              </p>
              <div className="graph-message-actions">
                {filterActive && (
                  <button className="btn" onClick={() => store.resetFilter()}>
                    Clear filters
                  </button>
                )}
                {state.search && (
                  <button className="btn" onClick={() => store.setSearch('')}>
                    Clear search
                  </button>
                )}
                {tab.hidden.length > 0 && (
                  <button className="btn" onClick={() => store.unhideAll()}>
                    Unhide {tab.hidden.length}
                  </button>
                )}
                {tab.isolated && (
                  <button className="btn" onClick={() => store.clearIsolation()}>
                    Stop isolation
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function formatNodeSize(size: number): string {
  if (size < 1024) return `${size} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = size / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${units[unit]}`;
}
