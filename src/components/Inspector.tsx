import { useEffect, useMemo, useState } from 'react';
import { store } from '../store/store';
import { useApp } from '../store/useStore';
import { activeGraphTab } from '../store/selectors';
import type { FsEntry } from '../types';
import { getBackend } from '../backend';
import { canEdit, previewKind, KIND_LABELS } from '../utils/fileTypes';
import { baseName, parentOf } from '../utils/path';
import { formatBytes, formatDate, formatRelative } from '../utils/format';
import { copyText } from '../utils/clipboard';
import { Icon, KindIcon } from './Icon';

const peekCache = new Map<string, string>();

export function Inspector() {
  const state = useApp();
  const tab = activeGraphTab(state);
  const selection = tab?.selection ?? [];
  const view = tab ? state.views[tab.rootPath] : null;

  const entries = useMemo(() => {
    return selection.map((path) => {
      const found = store.findEntry(path);
      if (found) return found;
      const isRoot = tab ? path === tab.rootPath : false;
      return {
        path,
        name: baseName(path) || path,
        isDir: isRoot,
        isSymlink: false,
        size: 0,
        modified: null,
        created: null,
        extension: '',
        kind: isRoot ? 'folder' : 'other',
        readonly: false,
        hidden: false,
      } satisfies FsEntry;
    });
  }, [selection, state.listings, tab]);

  if (!tab) return null;

  return (
    <aside className="inspector" style={{ width: state.inspectorWidth }}>
      <div className="inspector-head">
        <span className="inspector-title">Inspector</span>
        {selection.length > 1 && <span className="tag">{selection.length} selected</span>}
        <button
          className="icon-btn small"
          title="Hide inspector (Ctrl+I)"
          aria-label="Hide inspector"
          onClick={() => store.toggleInspector()}
        >
          <Icon name="chevronRight" size={13} />
        </button>
      </div>
      <div className="inspector-body">
        {entries.length === 0 && (
          <div className="inspector-empty">
            <div className="glyph">
              <Icon name="inspector" size={19} />
            </div>
            <p>
              Select a node to inspect it.
              <br />
              Double-click a folder to open it.
            </p>
          </div>
        )}
        {entries.length === 1 && (
          <SingleEntry
            entry={entries[0]}
            rootPath={tab.rootPath}
            expanded={view?.expanded.includes(entries[0].path) ?? false}
            listedCount={state.listings[entries[0].path]?.entries.length ?? null}
          />
        )}
        {entries.length > 1 && (
          <MultiSelection entries={entries} rootPath={tab.rootPath} />
        )}
      </div>
    </aside>
  );
}

function SingleEntry({
  entry,
  rootPath,
  expanded,
  listedCount,
}: {
  entry: FsEntry;
  rootPath: string;
  expanded: boolean;
  listedCount: number | null;
}) {
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const state = useApp();
  const isRoot = entry.path === rootPath;
  const mediaUrl = getBackend().mediaUrl(entry.path);
  const isImage = entry.kind === 'image' && mediaUrl;
  const isText = (entry.kind === 'text' || entry.kind === 'code') && entry.size <= 512 * 1024;
  const bookmark = state.bookmarks.find((item) => item.path === entry.path);
  const view = state.views[rootPath];
  const links = view?.customEdges.filter(
    (edge) => edge.from === entry.path || edge.to === entry.path,
  ) ?? [];
  const clipboard = state.clipboard;

  useEffect(() => {
    setImageDims(null);
    setPeek(null);
    if (!isText) return;
    let cancelled = false;
    const cached = peekCache.get(entry.path);
    if (cached) {
      setPeek(cached);
      return;
    }
    getBackend()
      .readText(entry.path)
      .then((payload) => {
        if (cancelled) return;
        const lines = payload.content.split(/\r?\n/).slice(0, 12).join('\n');
        peekCache.set(entry.path, lines);
        setPeek(lines);
      })
      .catch(() => {
        if (!cancelled) setPeek('');
      });
    return () => {
      cancelled = true;
    };
  }, [entry.path, isText]);

  const open = () => {
    void store.openEntry(entry);
  };

  const primaryLabel = entry.isDir ? 'Open' : canEdit(entry) ? 'Edit' : previewKind(entry) !== 'none' ? 'Preview' : 'Open externally';
  const primaryAction = () => {
    if (previewKind(entry) === 'none' && !entry.isDir && !canEdit(entry)) void store.openExternal(entry.path);
    else void store.openEntry(entry);
  };

  return (
    <>
      <div className="inspector-preview">
        {isImage ? (
          <img
            src={mediaUrl}
            alt={entry.name}
            onLoad={(event) => {
              const img = event.currentTarget;
              setImageDims({ w: img.naturalWidth, h: img.naturalHeight });
            }}
            draggable={false}
          />
        ) : isText && peek ? (
          <pre className="text-peek">{peek}</pre>
        ) : (
          <div className="preview-glyph">
            <span className="big-icon">
              <KindIcon kind={entry.kind} size={46} />
            </span>
            <span>{KIND_LABELS[entry.kind]}</span>
          </div>
        )}
      </div>

      <div className="inspector-main">
        <div className="inspector-name">{entry.name}</div>
        <div className="inspector-sub">
          <span className="tag kind">{KIND_LABELS[entry.kind]}</span>
          {entry.extension && <span className="tag">.{entry.extension}</span>}
          {isRoot && <span className="tag">current folder</span>}
          {entry.readonly && <span className="tag">read-only</span>}
          {entry.isSymlink && <span className="tag">symbolic link</span>}
          {entry.hidden && <span className="tag">hidden</span>}
        </div>

        <div className="meta-table">
          <div className="meta-row">
            <span className="meta-label">Type</span>
            <span className="meta-value">
              {entry.isDir ? 'Folder' : entry.extension ? `${entry.extension.toUpperCase()} file` : KIND_LABELS[entry.kind]}
            </span>
          </div>
          <div className="meta-row">
            <span className="meta-label">Size</span>
            <span className="meta-value">
              {entry.isDir
                ? listedCount !== null
                  ? `${listedCount} ${listedCount === 1 ? 'entry' : 'entries'}${expanded ? '' : ' (not expanded)'}`
                  : 'Folder'
                : formatBytes(entry.size)}
              {isImage && imageDims ? ` · ${imageDims.w}×${imageDims.h}` : ''}
            </span>
          </div>
          <div className="meta-row">
            <span className="meta-label">Modified</span>
            <span className="meta-value" title={formatDate(entry.modified)}>
              {formatRelative(entry.modified)}
            </span>
          </div>
          <div className="meta-row">
            <span className="meta-label">Created</span>
            <span className="meta-value" title={formatDate(entry.created)}>
              {formatDate(entry.created)}
            </span>
          </div>
          <div className="meta-row">
            <span className="meta-label">Extension</span>
            <span className="meta-value">{entry.extension ? `.${entry.extension}` : '—'}</span>
          </div>
        </div>

        <div className="path-box">
          <code>{entry.path}</code>
          <button
            title="Copy full path"
            aria-label="Copy full path"
            onClick={async () => {
              const ok = await copyText(entry.path);
              store.notify(ok ? 'Path copied' : 'Could not copy the path', ok ? 'success' : 'error');
            }}
          >
            <Icon name="copy" size={13} />
          </button>
        </div>

        <div className="inspector-actions">
          <button className="btn primary" onClick={primaryAction}>
            <Icon name={entry.isDir ? 'folderOpen' : canEdit(entry) ? 'edit' : 'eye'} size={13} />
            {primaryLabel}
          </button>
          <button
            className="btn"
            title="Open in Windows"
            aria-label="Open in Windows"
            onClick={() => void store.openExternal(entry.path)}
          >
            <Icon name="external" size={13} />
          </button>
        </div>

        <div className="action-list">
          {entry.isDir && (
            <>
              <button className="action-row" onClick={() => void store.openInNewTab(entry.path)}>
                <Icon name="graph" size={14} /> Open in new graph tab
              </button>
              <button
                className="action-row"
                onClick={() => (expanded ? store.collapseFolder(entry.path) : void store.expandFolder(entry.path))}
              >
                <Icon name={expanded ? 'collapse' : 'expand'} size={14} />
                {expanded ? 'Collapse node' : 'Expand node'}
                <span className="shortcut">→</span>
              </button>
              <button className="action-row" onClick={() => store.requestCreate(entry.path, 'file')}>
                <Icon name="plus" size={14} /> New file here
              </button>
              <button className="action-row" onClick={() => store.requestCreate(entry.path, 'folder')}>
                <Icon name="folder" size={14} /> New folder here
              </button>
              {clipboard && (
                <button className="action-row" onClick={() => void store.paste(entry.path)}>
                  <Icon name="copy" size={14} /> Paste {clipboard.paths.length} item
                  {clipboard.paths.length === 1 ? '' : 's'} here
                </button>
              )}
              <button
                className="action-row"
                onClick={() =>
                  bookmark ? store.removeBookmark(bookmark.id) : store.openModal({ kind: 'bookmark', path: entry.path, name: entry.name })
                }
              >
                <Icon name="star" size={14} /> {bookmark ? 'Remove bookmark' : 'Bookmark with layout'}
              </button>
            </>
          )}

          {!entry.isDir && (
            <>
              {canEdit(entry) && (
                <button className="action-row" onClick={() => store.openEditor(entry.path, entry.name)}>
                  <Icon name="edit" size={14} /> Open in editor
                  <span className="shortcut">Enter</span>
                </button>
              )}
              {previewKind(entry) !== 'none' && previewKind(entry) !== 'editor' && (
                <button className="action-row" onClick={() => store.openPreview(entry.path, entry.name, entry.kind)}>
                  <Icon name="eye" size={14} /> Open in viewer
                </button>
              )}
              <button className="action-row" onClick={() => void store.openExternal(entry.path)}>
                <Icon name="external" size={14} /> Open with default app
              </button>
            </>
          )}

          <button className="action-row" onClick={() => store.requestRename(entry.path)}>
            <Icon name="edit" size={14} /> Rename
            <span className="shortcut">F2</span>
          </button>
          <button className="action-row" onClick={() => void store.duplicateSelection()}>
            <Icon name="duplicate" size={14} /> Duplicate
          </button>
          <button className="action-row" onClick={() => store.setClipboard([entry.path], 'copy')}>
            <Icon name="copy" size={14} /> Copy
            <span className="shortcut">Ctrl C</span>
          </button>
          <button className="action-row" onClick={() => store.setClipboard([entry.path], 'cut')}>
            <Icon name="scissors" size={14} /> Cut
            <span className="shortcut">Ctrl X</span>
          </button>
          <button className="action-row" onClick={() => void store.revealInOS(entry.path)}>
            <Icon name="folderOpen" size={14} /> Reveal in File Explorer
          </button>
          <button
            className="action-row"
            onClick={() => {
              if (!isRoot) store.isolatePath(entry.path);
            }}
            style={isRoot ? { opacity: 0.5, pointerEvents: 'none' } : undefined}
          >
            <Icon name="fit" size={14} /> Isolate subtree
          </button>
          <button className="action-row" onClick={() => store.startLink(entry.path)}>
            <Icon name="link" size={14} /> Link to another node…
          </button>
          {links.length > 0 && (
            <button className="action-row" onClick={() => store.removeLinksFor([entry.path])}>
              <Icon name="x" size={14} /> Remove {links.length} visual link{links.length === 1 ? '' : 's'}
            </button>
          )}
          <button
            className="action-row"
            onClick={() => store.hidePaths([entry.path])}
            style={isRoot ? { opacity: 0.5, pointerEvents: 'none' } : undefined}
          >
            <Icon name="eyeOff" size={14} /> Hide node
          </button>
          <button className="action-row danger" onClick={() => store.requestDelete([entry.path])}>
            <Icon name="trash" size={14} /> Move to Recycle Bin
            <span className="shortcut">Del</span>
          </button>
        </div>
      </div>
    </>
  );
}

function MultiSelection({ entries, rootPath }: { entries: FsEntry[]; rootPath: string }) {
  const state = useApp();
  const totalSize = entries.reduce((total, entry) => total + (entry.isDir ? 0 : entry.size), 0);
  const hasFolder = entries.some((entry) => entry.isDir);
  const view = state.views[rootPath];

  return (
    <div className="inspector-main">
      <div className="inspector-name">{entries.length} nodes selected</div>
      <div className="inspector-sub">
        <span className="tag">{formatBytes(totalSize)}</span>
        {hasFolder && <span className="tag">{entries.filter((entry) => entry.isDir).length} folders</span>}
      </div>
      <div className="selection-total" style={{ marginTop: 8 }}>
        {entries.filter((entry) => !entry.isDir).length} files ·{' '}
        {entries.filter((entry) => entry.isDir).length} folders
      </div>
      <div className="selection-chips">
        {entries.slice(0, 24).map((entry) => (
          <div key={entry.path} className="selection-chip" title={entry.path}>
            <KindIcon kind={entry.kind} size={12} />
            <span>{entry.name}</span>
          </div>
        ))}
        {entries.length > 24 && (
          <div className="selection-total" style={{ padding: 6 }}>
            and {entries.length - 24} more…
          </div>
        )}
      </div>

      <div className="action-list">
        <button className="action-row" onClick={() => void store.duplicateSelection()}>
          <Icon name="duplicate" size={14} /> Duplicate {entries.length} items
        </button>
        <button className="action-row" onClick={() => store.copySelection('copy')}>
          <Icon name="copy" size={14} /> Copy
          <span className="shortcut">Ctrl C</span>
        </button>
        <button className="action-row" onClick={() => store.copySelection('cut')}>
          <Icon name="scissors" size={14} /> Cut
          <span className="shortcut">Ctrl X</span>
        </button>
        <button className="action-row" onClick={() => store.hidePaths(entries.map((entry) => entry.path))}>
          <Icon name="eyeOff" size={14} /> Hide from graph
        </button>
        <button
          className="action-row"
          onClick={() => store.removeLinksFor(entries.map((entry) => entry.path))}
          disabled={!view || view.customEdges.length === 0}
        >
          <Icon name="link" size={14} /> Remove visual links
        </button>
        <button
          className="action-row danger"
          onClick={() => store.requestDelete(entries.map((entry) => entry.path))}
        >
          <Icon name="trash" size={14} /> Move to Recycle Bin
          <span className="shortcut">Del</span>
        </button>
        <button className="action-row" onClick={() => store.clearSelection()}>
          <Icon name="x" size={14} /> Clear selection
        </button>
      </div>
    </div>
  );
}
