import { useEffect, useRef, useState } from 'react';
import type { PreviewTab } from '../types';
import { getBackend } from '../backend';
import { store } from '../store/store';
import { useApp } from '../store/useStore';
import { clamp, formatBytes, formatDate } from '../utils/format';
import { extensionOf } from '../utils/path';
import { Icon } from '../components/Icon';
import { ViewerHeader } from './ViewerHeader';

interface Point {
  x: number;
  y: number;
}

export function ImageViewer({ tab }: { tab: PreviewTab }) {
  const state = useApp();
  const entry = store.findEntry(tab.path);
  const viewportRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [showInfo, setShowInfo] = useState(true);
  const [error, setError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const dragRef = useRef<{ start: Point; offset: Point } | null>(null);
  const media = getBackend().mediaUrl(tab.path);

  const fit = () => {
    const container = viewportRef.current;
    if (!container || !natural) return;
    const rect = container.getBoundingClientRect();
    const rotate = rotation % 180 !== 0;
    const width = rotate ? natural.h : natural.w;
    const height = rotate ? natural.w : natural.h;
    const pad = 48;
    const next = Math.min((rect.width - pad) / width, (rect.height - pad) / height, 1);
    setScale(Math.max(0.02, next));
    setOffset({ x: 0, y: 0 });
    setLoaded(true);
  };

  useEffect(() => {
    setNatural(null);
    setLoaded(false);
    setError(false);
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setRotation(0);
  }, [tab.path]);

  useEffect(() => {
    if (!natural) return;
    fit();
  }, [natural]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      const img = imgRef.current;
      if (!img || !img.complete || !natural) return;
      fit();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [natural, rotation]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = container.getBoundingClientRect();
      const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.045 : 0.0015));
      setScale((current) => {
        const next = clamp(current * factor, 0.02, 16);
        const ratio = next / current;
        const px = event.clientX - rect.left - rect.width / 2 - offset.x;
        const py = event.clientY - rect.top - rect.height / 2 - offset.y;
        setOffset((currentOffset) => ({
          x: currentOffset.x - px * (ratio - 1),
          y: currentOffset.y - py * (ratio - 1),
        }));
        return next;
      });
    };
    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, [offset]);

  const zoom = (factor: number) => {
    setScale((current) => clamp(current * factor, 0.02, 16));
  };

  const actualSize = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const rotate = (direction: 1 | -1) => {
    setRotation((current) => (current + direction * 90 + 360) % 360);
    setOffset({ x: 0, y: 0 });
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { start: { x: event.clientX, y: event.clientY }, offset };
    setDragging(true);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setOffset({
      x: dragRef.current.offset.x + (event.clientX - dragRef.current.start.x),
      y: dragRef.current.offset.y + (event.clientY - dragRef.current.start.y),
    });
  };

  const endDrag = () => {
    dragRef.current = null;
    setDragging(false);
  };

  const rotationStyle = rotation % 180 !== 0 ? `rotate(${rotation}deg)` : rotation ? `rotate(${rotation}deg)` : undefined;
  const fitLocked = loaded && scale === 1 && offset.x === 0 && offset.y === 0;

  return (
    <div className="file-view">
      <ViewerHeader tab={tab}>
        <button
          className={`icon-btn ${showInfo ? 'is-active' : ''}`}
          title="Image information"
          aria-label="Image information"
          onClick={() => setShowInfo(!showInfo)}
        >
          <Icon name="info" size={15} />
        </button>
        <button className="icon-btn" title="Rotate left (R)" aria-label="Rotate left" onClick={() => rotate(-1)}>
          <Icon name="rotateLeft" size={15} />
        </button>
        <button className="icon-btn" title="Rotate right" aria-label="Rotate right" onClick={() => rotate(1)}>
          <Icon name="rotateRight" size={15} />
        </button>
        <span className="divider" />
        <button className="icon-btn" title="Fit to screen (0)" aria-label="Fit to screen" onClick={fit}>
          <Icon name="fit" size={15} />
        </button>
        <button className="icon-btn" title="Original size (1)" aria-label="Original size" onClick={actualSize} style={{ fontSize: 9, fontFamily: 'var(--font-mono)' }}>
          1:1
        </button>
      </ViewerHeader>

      <div className="media-stage" style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.035) 1px, transparent 1px)', backgroundSize: '16px 16px' }}>
        <div
          ref={viewportRef}
          className={`image-viewport ${dragging ? 'dragging' : ''}`}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDoubleClick={fit}
          onKeyDown={(event) => {
            if (event.key === '+' || event.key === '=') zoom(1.2);
            else if (event.key === '-') zoom(1 / 1.2);
            else if (event.key === '0') fit();
            else if (event.key === '1') actualSize();
            else if (event.key === 'r') rotate(-1);
            else return;
            event.preventDefault();
          }}
          aria-label={`Image ${tab.name}`}
          style={{ cursor: dragging ? 'grabbing' : 'grab' }}
        >
          {!error && media && (
            <img
              ref={imgRef}
              key={tab.path}
              src={media}
              alt={tab.name}
              draggable={false}
              onLoad={(event) => {
                setNatural({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight });
              }}
              onError={() => setError(true)}
              style={{
                transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale}) ${rotationStyle ?? ''}`,
                transition: dragging ? 'none' : 'transform 130ms cubic-bezier(0.2,0.8,0.2,1)',
                opacity: loaded ? 1 : 0,
              }}
            />
          )}
        </div>

        {error && (
          <div className="media-error">
            <div className="graph-message-card">
              <div className="glyph">
                <Icon name="alert" size={18} />
              </div>
              <h3>This image cannot be shown</h3>
              <p>The file may be damaged or use a format the new Windows WebView does not decode.</p>
              <div className="graph-message-actions">
                <button className="btn" onClick={() => void store.openExternal(tab.path)}>
                  <Icon name="external" size={13} /> Open with default app
                </button>
                <button className="btn ghost" onClick={() => store.revealInOS(tab.path)}>
                  Show in Explorer
                </button>
              </div>
            </div>
          </div>
        )}

        {showInfo && !error && (
          <div className="media-info-card">
            <div className="row">
              <span>Dimensions</span>
              <span>{natural ? `${natural.w} × ${natural.h}` : '…'}</span>
            </div>
            <div className="row">
              <span>File size</span>
              <span>{entry ? formatBytes(entry.size) : '…'}</span>
            </div>
            <div className="row">
              <span>Format</span>
              <span>{(entry?.extension || extensionOf(tab.name) || 'image').toUpperCase()}</span>
            </div>
            <div className="row">
              <span>Modified</span>
              <span>{entry ? formatDate(entry.modified) : '—'}</span>
            </div>
          </div>
        )}

        <div className="zoom-controls">
          <button className="zoom-btn" title="Zoom out" aria-label="Zoom out" onClick={() => zoom(1 / 1.2)}>
            <Icon name="zoomOut" size={14} />
          </button>
          <span className="zoom-level">{Math.round(scale * 100)}%</span>
          <button className="zoom-btn" title="Zoom in" aria-label="Zoom in" onClick={() => zoom(1.2)}>
            <Icon name="zoomIn" size={14} />
          </button>
          <span className="zoom-sep" />
          <button className="zoom-btn" title="Fit to screen" aria-label="Fit to screen" onClick={fit}>
            <Icon name="fit" size={13} />
          </button>
          <button className="zoom-btn" title="Original size" aria-label="Original size" onClick={actualSize}>
            1:1
          </button>
        </div>
      </div>

      <div className="editor-status">
        <span>{entry?.extension?.toUpperCase() || 'IMAGE'}</span>
        <span>{natural ? `${natural.w} × ${natural.h}` : 'loading'}</span>
        <span>{Math.round(scale * 100)}%</span>
        {rotation !== 0 && <span>rotated {rotation}°</span>}
        <span>{fitLocked ? 'fit' : 'custom zoom'}</span>
        <span className="spacer" />
        <span>{state.backendMode === 'preview' ? 'sample image' : 'local file'}</span>
      </div>
    </div>
  );
}
