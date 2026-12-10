import { useEffect, useRef } from 'react';
import type { Viewport } from '../types';
import type { Graph } from './types';

interface Props {
  graph: Graph;
  viewport: Viewport;
  width: number;
  height: number;
  onCenter: (worldX: number, worldY: number) => void;
}

/** Small overview of the graph with a draggable viewport rectangle. */
export function Minimap({ graph, viewport, width, height, onCenter }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mappingRef = useRef({ scale: 1, offsetX: 0, offsetY: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const left = Math.min(graph.rect.x, (0 - viewport.x) / viewport.zoom);
    const top = Math.min(graph.rect.y, (0 - viewport.y) / viewport.zoom);
    const right = Math.max(
      graph.rect.x + graph.rect.w,
      (width - viewport.x) / viewport.zoom,
    );
    const bottom = Math.max(
      graph.rect.y + graph.rect.h,
      (height - viewport.y) / viewport.zoom,
    );
    const worldW = Math.max(1, right - left);
    const worldH = Math.max(1, bottom - top);
    const pad = 12;
    const scale = Math.min((width - pad * 2) / worldW, (height - pad * 2) / worldH);
    const offsetX = pad + (width - pad * 2 - worldW * scale) / 2 - left * scale;
    const offsetY = pad + (height - pad * 2 - worldH * scale) / 2 - top * scale;
    mappingRef.current = { scale, offsetX, offsetY };

    const selected = new Set(graph.nodes.filter((node) => node.manual).map((node) => node.path));

    for (const node of graph.nodes) {
      const x = node.x * scale + offsetX;
      const y = node.y * scale + offsetY;
      const w = Math.max(2, node.w * scale);
      const h = Math.max(1.5, node.h * scale);
      ctx.fillStyle = node.isRoot
        ? 'rgba(233,233,237,0.55)'
        : selected.has(node.path)
          ? 'rgba(233,233,237,0.32)'
          : 'rgba(233,233,237,0.2)';
      ctx.fillRect(x, y, w, h);
    }

    const vx = viewport.x * scale + offsetX;
    const vy = viewport.y * scale + offsetY;
    const vw = width * scale;
    const vh = height * scale;
    ctx.fillStyle = 'rgba(233,233,237,0.045)';
    ctx.fillRect(vx, vy, vw, vh);
    ctx.strokeStyle = 'rgba(233,233,237,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(vx + 0.5, vy + 0.5, Math.max(1, vw - 1), Math.max(1, vh - 1));
  }, [graph, viewport, width, height]);

  const centerFromEvent = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const { scale, offsetX, offsetY } = mappingRef.current;
    const worldX = (event.clientX - rect.left - offsetX) / scale;
    const worldY = (event.clientY - rect.top - offsetY) / scale;
    onCenter(worldX, worldY);
  };

  return (
    <canvas
      ref={canvasRef}
      style={{ width, height }}
      aria-label="Graph minimap"
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        centerFromEvent(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId) && event.buttons === 1) {
          centerFromEvent(event);
        }
      }}
    />
  );
}
