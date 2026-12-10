import type { CSSProperties, ReactNode } from 'react';

const P = {
  chevronLeft: <polyline points="15 18 9 12 15 6" />,
  chevronRight: <polyline points="9 18 15 12 9 6" />,
  chevronUp: <polyline points="6 15 12 9 18 15" />,
  chevronDown: <polyline points="6 9 12 15 18 9" />,
  arrowLeft: (
    <>
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </>
  ),
  arrowRight: (
    <>
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </>
  ),
  arrowUp: (
    <>
      <line x1="12" y1="19" x2="12" y2="5" />
      <polyline points="5 12 12 5 19 12" />
    </>
  ),
  arrowDown: (
    <>
      <line x1="12" y1="5" x2="12" y2="19" />
      <polyline points="19 12 12 19 5 12" />
    </>
  ),
  x: (
    <>
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </>
  ),
  plus: (
    <>
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </>
  ),
  minus: <line x1="5" y1="12" x2="19" y2="12" />,
  folder: <path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4l2 2.2h8A1.5 1.5 0 0 1 20.5 8.7v8.8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z" />,
  folderOpen: <path d="M3.5 8V6.5A1.5 1.5 0 0 1 5 5h4l2 2.2h7.5A1.5 1.5 0 0 1 20 8.7V10M3.8 10h17l-1.6 7.4A1.5 1.5 0 0 1 17.7 19H5.2a1.5 1.5 0 0 1-1.5-1.2z" />,
  file: (
    <>
      <path d="M6 3.5h7l5 5V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z" />
      <polyline points="13 3.5 13 8.5 18 8.5" />
    </>
  ),
  code: (
    <>
      <polyline points="8 8 4.5 12 8 16" />
      <polyline points="16 8 19.5 12 16 16" />
      <line x1="13.5" y1="5" x2="10.5" y2="19" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.8" />
      <circle cx="8.5" cy="9.5" r="1.4" />
      <path d="M4.5 17l4.6-4.6a1.2 1.2 0 0 1 1.7 0l2.3 2.3 2.2-2.1a1.2 1.2 0 0 1 1.7 0l3 3" />
    </>
  ),
  video: (
    <>
      <rect x="3" y="5" width="13" height="14" rx="1.6" />
      <path d="M16 10.2l4.2-2.4a.6.6 0 0 1 .9.5v7.4a.6.6 0 0 1-.9.5L16 13.8z" />
    </>
  ),
  audio: (
    <>
      <path d="M9 18V6.2a1 1 0 0 1 .7-1l8.2-2.4a1 1 0 0 1 1.3 1v11.4" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="16.5" cy="15" r="2.5" />
    </>
  ),
  archive: (
    <>
      <rect x="3.5" y="4.5" width="17" height="4.5" rx="1" />
      <path d="M5 9v10.5h14V9" />
      <line x1="10" y1="13" x2="14" y2="13" />
    </>
  ),
  drive: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
      <line x1="3.5" y1="12" x2="20.5" y2="12" />
      <circle cx="8" cy="15" r="0.7" fill="currentColor" stroke="none" />
      <line x1="16.5" y1="15" x2="18" y2="15" />
    </>
  ),
  home: (
    <>
      <path d="M4 10.2L12 4l8 6.2V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" />
    </>
  ),
  desktop: (
    <>
      <rect x="3" y="4.5" width="18" height="12" rx="1.5" />
      <line x1="9" y1="20" x2="15" y2="20" />
      <line x1="12" y1="16.5" x2="12" y2="20" />
    </>
  ),
  document: (
    <>
      <path d="M6 3.5h7l5 5V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z" />
      <line x1="8.5" y1="12" x2="15.5" y2="12" />
      <line x1="8.5" y1="15.5" x2="15.5" y2="15.5" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v10" />
      <polyline points="7.5 10 12 14.5 16.5 10" />
      <path d="M4.5 18.5h15" />
    </>
  ),
  search: (
    <>
      <circle cx="10.8" cy="10.8" r="6.3" />
      <line x1="15.5" y1="15.5" x2="20" y2="20" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.64 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z" />
    </>
  ),
  sliders: (
    <>
      <line x1="4" y1="7" x2="20" y2="7" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="17" x2="20" y2="17" />
      <circle cx="9" cy="7" r="2" fill="#0d0d0f" />
      <circle cx="15" cy="12" r="2" fill="#0d0d0f" />
      <circle cx="8" cy="17" r="2" fill="#0d0d0f" />
    </>
  ),
  layout: (
    <>
      <rect x="3.5" y="4" width="7" height="7" rx="1.4" />
      <rect x="13.5" y="4" width="7" height="7" rx="1.4" />
      <rect x="3.5" y="14" width="7" height="6" rx="1.4" />
      <rect x="13.5" y="14" width="7" height="6" rx="1.4" />
    </>
  ),
  star: <polygon points="12 3.8 14.6 9.1 20.4 9.9 16.2 14 17.2 19.8 12 17.1 6.8 19.8 7.8 14 3.6 9.9 9.4 9.1" />,
  bookmark: <path d="M6.5 4.5A1.5 1.5 0 0 1 8 3h8a1.5 1.5 0 0 1 1.5 1.5V21L12 17l-5.5 4z" />,
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-13.8-5.5L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 13.8 5.5L20 16" />
      <path d="M20 20v-4h-4" />
    </>
  ),
  sidebar: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <line x1="9.5" y1="4.5" x2="9.5" y2="19.5" />
    </>
  ),
  inspector: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <line x1="14.5" y1="4.5" x2="14.5" y2="19.5" />
    </>
  ),
  zoomIn: (
    <>
      <circle cx="10.8" cy="10.8" r="6.3" />
      <line x1="15.5" y1="15.5" x2="20" y2="20" />
      <line x1="8" y1="10.8" x2="13.6" y2="10.8" />
      <line x1="10.8" y1="8" x2="10.8" y2="13.6" />
    </>
  ),
  zoomOut: (
    <>
      <circle cx="10.8" cy="10.8" r="6.3" />
      <line x1="15.5" y1="15.5" x2="20" y2="20" />
      <line x1="8" y1="10.8" x2="13.6" y2="10.8" />
    </>
  ),
  fit: (
    <>
      <path d="M4 9V4.5h4.5" />
      <path d="M20 9V4.5h-4.5" />
      <path d="M4 15v4.5h4.5" />
      <path d="M20 15v4.5h-4.5" />
    </>
  ),
  rotateLeft: (
    <>
      <path d="M4 9V4.5h4.5" />
      <path d="M4.4 9a8 8 0 1 1-.4 3" />
    </>
  ),
  rotateRight: (
    <>
      <path d="M20 9V4.5h-4.5" />
      <path d="M19.6 9a8 8 0 1 0 .4 3" />
    </>
  ),
  play: <polygon points="8 5 19 12 8 19" fill="currentColor" stroke="none" />,
  pause: (
    <>
      <rect x="7" y="5" width="3.4" height="14" rx="0.8" fill="currentColor" stroke="none" />
      <rect x="13.6" y="5" width="3.4" height="14" rx="0.8" fill="currentColor" stroke="none" />
    </>
  ),
  volume: (
    <>
      <polygon points="4 9.5 8 9.5 12.5 5.5 12.5 18.5 8 14.5 4 14.5" />
      <path d="M16 9a4.2 4.2 0 0 1 0 6" />
      <path d="M18.5 6.5a7.8 7.8 0 0 1 0 11" />
    </>
  ),
  volumeX: (
    <>
      <polygon points="4 9.5 8 9.5 12.5 5.5 12.5 18.5 8 14.5 4 14.5" />
      <line x1="16" y1="9" x2="21" y2="14" />
      <line x1="21" y1="9" x2="16" y2="14" />
    </>
  ),
  maximize: <path d="M8 3.5H3.5V8M16 3.5h4.5V8M8 20.5H3.5V16M16 20.5h4.5V16" />,
  minimize: <path d="M8 8H3.5M16 8h4.5M8 16H3.5M16 16h4.5" />,
  external: (
    <>
      <path d="M14 4h6v6" />
      <line x1="10" y1="14" x2="20" y2="4" />
      <path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />
    </>
  ),
  trash: (
    <>
      <polyline points="4 6.5 20 6.5" />
      <path d="M9 6.5V4.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <path d="M6 6.5l1 13.5a1 1 0 0 0 1 .9h8a1 1 0 0 0 1-.9l1-13.5" />
      <line x1="10" y1="10.5" x2="10" y2="17" />
      <line x1="14" y1="10.5" x2="14" y2="17" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20l1-5L16.5 3.5a2 2 0 0 1 3 3L8 18z" />
      <line x1="14" y1="6" x2="18" y2="10" />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="1.6" />
      <path d="M15.5 8.5v-3a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3" />
    </>
  ),
  scissors: (
    <>
      <circle cx="6.5" cy="7" r="2.5" />
      <circle cx="6.5" cy="17" r="2.5" />
      <line x1="8.5" y1="8.6" x2="20" y2="18" />
      <line x1="8.5" y1="15.4" x2="20" y2="6" />
    </>
  ),
  duplicate: (
    <>
      <rect x="4" y="4" width="11" height="11" rx="1.5" />
      <path d="M9 19h9a1.5 1.5 0 0 0 1.5-1.5V9" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M4 4l16 16" />
      <path d="M9.5 5.9A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.7 3.5" />
      <path d="M6.2 7.6A17.4 17.4 0 0 0 2.5 12S6 18.5 12 18.5a9.7 9.7 0 0 0 4.1-.9" />
      <path d="M10.2 10.3a2.5 2.5 0 0 0 3.4 3.4" />
    </>
  ),
  link: (
    <>
      <path d="M10 13.5a4 4 0 0 0 5.7.2l2.6-2.6a4 4 0 0 0-5.7-5.7L11.4 6.6" />
      <path d="M14 10.5a4 4 0 0 0-5.7-.2l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.2-1.2" />
    </>
  ),
  map: (
    <>
      <polygon points="3.5 6.5 9 4 15 6.5 20.5 4 20.5 17.5 15 20 9 17.5 3.5 20" />
      <line x1="9" y1="4" x2="9" y2="17.5" />
      <line x1="15" y1="6.5" x2="15" y2="20" />
    </>
  ),
  check: <polyline points="4.5 12.5 9.5 17.5 19.5 6.5" />,
  alert: (
    <>
      <path d="M12 3.8L21 20H3z" />
      <line x1="12" y1="9.5" x2="12" y2="14" />
      <circle cx="12" cy="17" r="0.6" fill="currentColor" stroke="none" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <line x1="12" y1="11" x2="12" y2="16.5" />
      <circle cx="12" cy="7.8" r="0.6" fill="currentColor" stroke="none" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  undo: (
    <>
      <path d="M9 7L4 12l5 5" />
      <path d="M4 12h9a6 6 0 0 1 0 12" />
    </>
  ),
  redo: (
    <>
      <path d="M15 7l5 5-5 5" />
      <path d="M20 12h-9a6 6 0 0 0 0 12" />
    </>
  ),
  replace: (
    <>
      <path d="M4 7h11a4 4 0 0 1 4 4" />
      <polyline points="12 4 15 7 12 10" />
      <path d="M20 17H9a4 4 0 0 1-4-4" />
      <polyline points="12 14 9 17 12 20" />
    </>
  ),
  wrap: (
    <>
      <line x1="4" y1="6" x2="20" y2="6" />
      <path d="M4 12h13a3 3 0 0 1 0 6h-3" />
      <polyline points="16 15 13 18 16 21" />
      <line x1="4" y1="18" x2="8" y2="18" />
    </>
  ),
  save: (
    <>
      <path d="M5 3.5h11L20.5 8v11.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z" />
      <path d="M7.5 3.5v6h8v-6" />
      <rect x="7.5" y="13" width="9" height="7.5" />
    </>
  ),
  saveAs: (
    <>
      <path d="M5 3.5h10L20.5 8v6" />
      <path d="M4 3.5v17h7" />
      <path d="M14 21l1-4 6-6 3 3-6 6z" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <line x1="6" y1="10" x2="6.5" y2="10" />
      <line x1="10" y1="10" x2="10.5" y2="10" />
      <line x1="14" y1="10" x2="14.5" y2="10" />
      <line x1="18" y1="10" x2="18.5" y2="10" />
      <line x1="7" y1="14" x2="17" y2="14" />
    </>
  ),
  graph: (
    <>
      <circle cx="5.5" cy="6" r="2.2" />
      <circle cx="18.5" cy="6" r="2.2" />
      <circle cx="12" cy="18" r="2.2" />
      <line x1="7.7" y1="6" x2="16.3" y2="6" />
      <line x1="6.7" y1="7.9" x2="10.8" y2="16.1" />
      <line x1="17.3" y1="7.9" x2="13.2" y2="16.1" />
    </>
  ),
  grid: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1" />
    </>
  ),
  list: (
    <>
      <line x1="9" y1="6" x2="20" y2="6" />
      <line x1="9" y1="12" x2="20" y2="12" />
      <line x1="9" y1="18" x2="20" y2="18" />
      <circle cx="5" cy="6" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="5" cy="12" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="5" cy="18" r="0.8" fill="currentColor" stroke="none" />
    </>
  ),
  expand: (
    <>
      <path d="M4 9V4.5h4.5M20 9V4.5h-4.5M4 15v4.5h4.5M20 15v4.5h-4.5" />
      <line x1="12" y1="8" x2="12" y2="16" />
      <line x1="8" y1="12" x2="16" y2="12" />
    </>
  ),
  collapse: (
    <>
      <path d="M8 4v4H4M16 4v4h4M8 20v-4H4M16 20v-4h4" />
    </>
  ),
  terminal: (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <polyline points="7 9 10 12 7 15" />
      <line x1="12" y1="15" x2="16" y2="15" />
    </>
  ),
  dots: (
    <>
      <circle cx="6" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  minimizePanel: <path d="M4 12h16" />,
} as const;

export type IconName = keyof typeof P;

export function Icon({
  name,
  size = 16,
  className = '',
  style,
}: {
  name: IconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      className={`icon ${className}`}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      style={style}
      aria-hidden="true"
    >
      {P[name]}
    </svg>
  );
}

export function KindIcon({ kind, size = 16, className }: { kind: string; size?: number; className?: string }) {
  const map: Record<string, IconName> = {
    folder: 'folder',
    text: 'document',
    code: 'code',
    image: 'image',
    video: 'video',
    audio: 'audio',
    archive: 'archive',
    other: 'file',
  };
  return <Icon name={map[kind] ?? 'file'} size={size} className={className} />;
}

export function BrandMark({ size = 24, children }: { size?: number; children?: ReactNode }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }}>
      {children ?? <Icon name="graph" size={Math.round(size * 0.66)} />}
    </span>
  );
}
