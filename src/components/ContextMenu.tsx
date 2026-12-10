import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { store } from '../store/store';
import { useApp } from '../store/useStore';
import { activeGraphTab } from '../store/selectors';
import { canEdit, previewKind } from '../utils/fileTypes';
import { baseName } from '../utils/path';
import { Icon, type IconName } from './Icon';

export function ContextMenu() {
  const state = useApp();
  const menu = state.contextMenu;
  const tab = activeGraphTab(state);
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });

  useLayoutEffect(() => {
    if (!menu) return;
    setPosition({ x: menu.x, y: menu.y });
  }, [menu?.x, menu?.y]);

  useEffect(() => {
    if (!menu) return;
    const frame = requestAnimationFrame(() => {
      const rect = ref.current?.getBoundingClientRect();
      if (!rect) return;
      setPosition({
        x: Math.max(8, Math.min(menu.x, window.innerWidth - rect.width - 8)),
        y: Math.max(8, Math.min(menu.y, window.innerHeight - rect.height - 8)),
      });
      ref.current?.focus();
    });
    const onDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) store.closeContextMenu();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') store.closeContextMenu();
    };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', () => store.closeContextMenu(), { once: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  if (!menu) return null;

  const entries = menu.paths.map((path) => store.findEntry(path)).filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  const single = entries.length === 1 ? entries[0] : null;
  const isFolder = !!single?.isDir;
  const folderTarget = single?.isDir ? single.path : tab?.rootPath ?? '';
  const view = tab ? state.views[tab.rootPath] : null;
  const expanded = !!single && !!view?.expanded.includes(single.path);
  const clipboard = state.clipboard;
  const linked = !!view && single
    ? view.customEdges.some((edge) => edge.from === single.path || edge.to === single.path)
    : false;
  const multiPaths = menu.paths;
  const isCanvas = menu.paths.length === 0;
  const canPaste = !!clipboard && !!folderTarget;

  const item = (
    label: string,
    icon: IconName,
    action: () => void,
    options: { shortcut?: string; danger?: boolean; disabled?: boolean } = {},
  ) => (
    <button
      key={label}
      className={`context-item ${options.danger ? 'danger' : ''}`}
      disabled={options.disabled}
      onClick={() => {
        store.closeContextMenu();
        action();
      }}
    >
      <Icon name={icon} size={14} />
      {label}
      {options.shortcut && <span className="shortcut">{options.shortcut}</span>}
    </button>
  );

  const separator = (key: string) => <div className="menu-sep" key={key} />;

  return (
    <div
      ref={ref}
      className="context-menu"
      style={{ left: position.x, top: position.y }}
      role="menu"
      tabIndex={-1}
      onContextMenu={(event) => event.preventDefault()}
    >
      {!isCanvas && (
        <div className="context-head">
          {single ? single.name : `${menu.paths.length} selected nodes`}
        </div>
      )}

      {single && !single.isDir && item('Open', 'external', () => void store.openEntry(single))}
      {single && single.isDir && item('Open folder', 'folderOpen', () => void store.openEntry(single))}
      {single?.isDir &&
        item('Open in new graph tab', 'graph', () => void store.openInNewTab(single.path), { shortcut: 'Ctrl T' })}
      {single && canEdit(single) && !single.isDir &&
        item('Open in editor', 'edit', () => store.openEditor(single.path, single.name))}
      {single && previewKind(single) !== 'none' && previewKind(single) !== 'editor' &&
        item('Open in viewer', 'eye', () => store.openPreview(single.path, single.name, single.kind))}
      {single?.isDir &&
        item(expanded ? 'Collapse node' : 'Expand node', expanded ? 'collapse' : 'expand', () => store.toggleFolder(single.path))}

      {!isCanvas && separator('sep-1')}

      {!isCanvas && item('Copy', 'copy', () => store.setClipboard(multiPaths, 'copy'), { shortcut: 'Ctrl C' })}
      {!isCanvas && item('Cut', 'scissors', () => store.setClipboard(multiPaths, 'cut'), { shortcut: 'Ctrl X' })}
      {!isCanvas &&
        item('Duplicate', 'duplicate', () => void store.duplicateSelection())}
      {single &&
        item('Rename…', 'edit', () => store.requestRename(single.path), { shortcut: 'F2' })}
      {single && item('Copy full path', 'copy', () => {
        void navigator.clipboard.writeText(single.path);
        store.notify('Path copied', 'success');
      })}
      {!isCanvas &&
        item(
          multiPaths.length > 1 ? `Delete ${multiPaths.length} items…` : 'Move to Recycle Bin…',
          'trash',
          () => store.requestDelete(multiPaths),
          { danger: true, shortcut: 'Del' },
        )}

      {isFolder && separator('sep-2')}
      {isFolder && item('New file here…', 'plus', () => store.requestCreate(folderTarget, 'file'))}
      {isFolder && item('New folder here…', 'folder', () => store.requestCreate(folderTarget, 'folder'))}
      {isFolder && canPaste &&
        item(`Paste ${clipboard!.paths.length} item${clipboard!.paths.length === 1 ? '' : 's'} here`, 'copy', () => void store.paste(folderTarget))}
      {isFolder &&
        item('Bookmark folder with layout…', 'star', () =>
          store.openModal({ kind: 'bookmark', path: folderTarget, name: baseName(folderTarget) }),
        )}

      {!isCanvas && separator('sep-3')}
      {single && item('Isolate subtree', 'fit', () => store.isolatePath(single.path), { disabled: single.path === tab?.rootPath })}
      {!isCanvas && item('Hide from graph', 'eyeOff', () => store.hidePaths(multiPaths))}
      {single && item('Link to another node…', 'link', () => store.startLink(single.path))}
      {linked && single && item('Remove visual links', 'x', () => store.removeLinksFor([single.path]))}

      {!isCanvas && separator('sep-4')}
      {single && item('Reveal in File Explorer', 'folderOpen', () => void store.revealInOS(single.path))}
      {single && item('Open with default app', 'external', () => void store.openExternal(single.path))}

      {isCanvas && (
        <>
          {item('New file…', 'plus', () => store.requestCreate(tab?.rootPath ?? '', 'file'))}
          {item('New folder…', 'folder', () => store.requestCreate(tab?.rootPath ?? '', 'folder'))}
          {canPaste && item(`Paste ${clipboard!.paths.length} item${clipboard!.paths.length === 1 ? '' : 's'}`, 'copy', () => void store.paste(tab?.rootPath))}
          {separator('canvas-1')}
          {item('Refresh folder', 'refresh', () => void store.refreshAll(), { shortcut: 'F5' })}
          {item('Auto arrange', 'layout', () => store.resetLayout())}
          {item('Fit to screen', 'fit', () => window.dispatchEvent(new CustomEvent('graph-explorer:fit')), { shortcut: '0' })}
          {tab && tab.hidden.length > 0 && item(`Unhide ${tab.hidden.length} nodes`, 'eye', () => store.unhideAll())}
          {tab?.isolated && item('Stop isolating', 'fit', () => store.clearIsolation())}
          {separator('canvas-2')}
          {item('Select all visible', 'check', () => window.dispatchEvent(new CustomEvent('graph-explorer:select-all')), { shortcut: 'Ctrl A' })}
          {item('Keyboard shortcuts…', 'keyboard', () => store.openModal({ kind: 'help' }))}
        </>
      )}
    </div>
  );
}
