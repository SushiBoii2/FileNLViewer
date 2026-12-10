import { useEffect, useRef, useState, type ReactNode } from 'react';
import { store } from '../store/store';
import { useApp } from '../store/useStore';
import { editorHandle } from '../editor/bridge';
import { clearDraft } from '../store/drafts';
import { baseName } from '../utils/path';
import type { EditorTab } from '../types';
import { Icon } from './Icon';

export function ModalHost() {
  const state = useApp();
  const modal = state.modal;

  useEffect(() => {
    if (!modal) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') store.closeModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal]);

  if (!modal) return null;

  switch (modal.kind) {
    case 'rename':
      return <RenameModal path={modal.path} initial={modal.name} isDir={modal.isDir} />;
    case 'create':
      return <CreateModal dir={modal.dir} type={modal.type} initial={modal.name} />;
    case 'delete':
      return <DeleteModal paths={modal.paths} initialPermanent={modal.permanent} />;
    case 'closeEditor':
      return <CloseEditorModal tabId={modal.tabId} name={modal.name} path={modal.path} />;
    case 'bookmark':
      return <BookmarkModal path={modal.path} initial={modal.name} />;
    case 'layoutName':
      return <LayoutNameModal />;
    case 'newTab':
      return <NewTabModal initial={modal.path} />;
    case 'help':
      return <HelpModal />;
    case 'confirmDiscardAll':
      return <DiscardAllModal />;
    default:
      return null;
  }
}

function ModalShell({
  title,
  description,
  children,
  footer,
  wide,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="modal-scrim"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) store.closeModal();
      }}
    >
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div className="modal-title">{title}</div>
          {description && <div className="modal-desc">{description}</div>}
        </div>
        {children && <div className="modal-body">{children}</div>}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

function useAutoFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const input = ref.current;
    if (!input) return;
    input.focus();
    if (input instanceof HTMLInputElement) input.select();
  }, []);
  return ref;
}

function RenameModal({ path, initial, isDir }: { path: string; initial: string; isDir: boolean }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const inputRef = useAutoFocus<HTMLInputElement>();

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    const ok = await store.performRename(path, name);
    setBusy(false);
    if (ok) store.closeModal();
  };

  return (
    <ModalShell
      title={`Rename ${isDir ? 'folder' : 'file'}`}
      description="The name changes on disk."
      footer={
        <>
          <button className="btn ghost" onClick={() => store.closeModal()}>
            Cancel
          </button>
          <button className="btn primary" disabled={!name.trim() || busy} onClick={() => void submit()}>
            {busy ? <span className="spinner" /> : 'Rename'}
          </button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <input
          ref={inputRef}
          className="text-input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void submit();
            }
          }}
          maxLength={255}
        />
      </form>
      <div style={{ marginTop: 8, fontSize: 10.5, color: 'var(--faint)' }}>
        The name changes immediately on disk.
      </div>
    </ModalShell>
  );
}

function CreateModal({ dir, type, initial }: { dir: string; type: 'file' | 'folder'; initial: string }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const inputRef = useAutoFocus<HTMLInputElement>();

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    const ok = await store.createEntry(dir, type, name);
    setBusy(false);
    if (ok) store.closeModal();
  };

  return (
    <ModalShell
      title={`New ${type}`}
      description={`In ${dir}`}
      footer={
        <>
          <button className="btn ghost" onClick={() => store.closeModal()}>
            Cancel
          </button>
          <button className="btn primary" disabled={!name.trim() || busy} onClick={() => void submit()}>
            {busy ? <span className="spinner" /> : `Create ${type}`}
          </button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <input
          ref={inputRef}
          className="text-input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void submit();
            }
          }}
          maxLength={255}
          placeholder={type === 'folder' ? 'Folder name' : 'File name.txt'}
        />
      </form>
    </ModalShell>
  );
}

function DeleteModal({ paths, initialPermanent }: { paths: string[]; initialPermanent: boolean }) {
  const [permanent, setPermanent] = useState(initialPermanent);
  const [busy, setBusy] = useState(false);
  const state = useApp();
  const names = paths.map((path) => store.findEntry(path)?.name ?? baseName(path));

  return (
    <ModalShell
      title={paths.length === 1 ? `Delete “${names[0]}”?` : `Delete ${paths.length} items?`}
      description={
        permanent
          ? 'These items will be deleted permanently. This cannot be undone.'
          : 'These items go to the Windows Recycle Bin. Nothing is deleted until you confirm.'
      }
      footer={
        <>
          <button className="btn ghost" onClick={() => store.closeModal()}>
            Cancel
          </button>
          <button
            className="btn danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await store.performDelete(paths, permanent);
            }}
          >
            {busy ? <span className="spinner" /> : permanent ? 'Delete permanently' : 'Move to Recycle Bin'}
          </button>
        </>
      }
    >
      <div className="modal-list">
        {names.slice(0, 8).map((name, index) => (
          <div className="modal-list-item" key={`${name}-${index}`}>
            <Icon name="file" size={13} />
            <span>{name}</span>
          </div>
        ))}
        {names.length > 8 && <div className="modal-list-item">and {names.length - 8} more…</div>}
      </div>
      {state.backendMode === 'preview' ? (
        <label className="check-row">
          <input type="checkbox" checked readOnly />
          Deletion is simulated in the preview. Sample data only.
        </label>
      ) : (
        <label className="check-row">
          <input type="checkbox" checked={permanent} onChange={(event) => setPermanent(event.target.checked)} />
          Delete permanently (skip the Recycle Bin)
        </label>
      )}
    </ModalShell>
  );
}

function CloseEditorModal({ tabId, name, path }: { tabId: string; name: string; path: string }) {
  const [busy, setBusy] = useState(false);
  const handle = editorHandle(tabId);

  return (
    <ModalShell
      title={`Save changes to “${name}”?`}
      description="Your edits are not on disk yet. Save them, or discard them and close the tab."
      footer={
        <>
          <button className="btn ghost" onClick={() => store.closeModal()}>
            Keep editing
          </button>
          <button
            className="btn"
            onClick={() => {
              clearDraft(path);
              store.markDirty(tabId, false);
              store.removeTab(tabId);
              store.closeModal();
            }}
          >
            Discard
          </button>
          <button
            className="btn primary"
            disabled={!handle || busy}
            onClick={async () => {
              if (!handle) return;
              setBusy(true);
              const ok = await handle.save();
              setBusy(false);
              if (ok) {
                store.removeTab(tabId);
                store.closeModal();
              }
            }}
          >
            {busy ? <span className="spinner" /> : 'Save and close'}
          </button>
        </>
      }
    />
  );
}

function BookmarkModal({ path, initial }: { path: string; initial: string }) {
  const [name, setName] = useState(initial);
  const inputRef = useAutoFocus<HTMLInputElement>();
  const state = useApp();
  const existing = state.bookmarks.some((bookmark) => bookmark.path === path);

  return (
    <ModalShell
      title={existing ? 'Update bookmark' : 'Bookmark folder'}
      description="The folder is saved together with its current node positions and expanded folders."
      footer={
        <>
          <button className="btn ghost" onClick={() => store.closeModal()}>
            Cancel
          </button>
          <button className="btn primary" disabled={!name.trim()} onClick={() => store.addBookmark(path, name)}>
            {existing ? 'Update bookmark' : 'Add bookmark'}
          </button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          store.addBookmark(path, name);
        }}
      >
        <input
          ref={inputRef}
          className="text-input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={80}
        />
      </form>
      <div style={{ marginTop: 9, fontSize: 10, color: 'var(--faint)', fontFamily: 'var(--font-mono)' }}>{path}</div>
    </ModalShell>
  );
}

function LayoutNameModal() {
  const [name, setName] = useState('My layout');
  const inputRef = useAutoFocus<HTMLInputElement>();

  return (
    <ModalShell
      title="Save graph arrangement"
      description="Node positions and custom links for this folder are stored with the name you choose."
      footer={
        <>
          <button className="btn ghost" onClick={() => store.closeModal()}>
            Cancel
          </button>
          <button className="btn primary" disabled={!name.trim()} onClick={() => store.saveLayoutSnapshot(name)}>
            Save layout
          </button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          store.saveLayoutSnapshot(name);
        }}
      >
        <input ref={inputRef} className="text-input" value={name} onChange={(event) => setName(event.target.value)} maxLength={60} />
      </form>
    </ModalShell>
  );
}

function NewTabModal({ initial }: { initial: string }) {
  const [path, setPath] = useState(initial);
  const inputRef = useAutoFocus<HTMLInputElement>();
  return (
    <ModalShell
      title="Open graph tab"
      description="Enter a folder path. The location must exist and be readable."
      footer={
        <>
          <button className="btn ghost" onClick={() => store.closeModal()}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={!path.trim()}
            onClick={async () => {
              store.closeModal();
              await store.openGraphTab(path.trim());
            }}
          >
            Open tab
          </button>
        </>
      }
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          store.closeModal();
          await store.openGraphTab(path.trim());
        }}
      >
        <input ref={inputRef} className="text-input" value={path} onChange={(event) => setPath(event.target.value)} spellCheck={false} />
      </form>
    </ModalShell>
  );
}

const SHORTCUTS: [string, string][] = [
  ['Select node', 'Click'],
  ['Add to selection', 'Shift + click'],
  ['Open folder / file', 'Double-click'],
  ['Open / expand', 'Enter / →'],
  ['Collapse / parent', '←'],
  ['Move between nodes', '↑ ↓'],
  ['Arrange nodes', 'Drag'],
  ['Pan canvas', 'Space + drag'],
  ['Zoom', 'Wheel'],
  ['Fit graph', '0'],
  ['Search filenames', 'Ctrl F'],
  ['Edit path', 'Ctrl L'],
  ['New tab', 'Ctrl T'],
  ['Close tab', 'Ctrl W'],
  ['Move files into folder', 'Alt + drag'],
  ['Copy / cut / paste', 'Ctrl C / X / V'],
  ['Rename node', 'F2'],
  ['Recycle bin', 'Delete'],
  ['Permanent delete', 'Shift + Delete'],
  ['Save editor', 'Ctrl S'],
  ['Save editor as', 'Ctrl Shift S'],
  ['Toggle sidebar', 'Ctrl B'],
  ['Toggle inspector', 'Ctrl I'],
  ['Back / forward', 'Alt ← / →'],
  ['Close menu', 'Esc'],
];

function HelpModal() {
  return (
    <ModalShell
      title="Keyboard shortcuts"
      description="These keys work in the graph. The editor keeps the standard Monaco shortcuts."
      wide
      footer={
        <button className="btn primary" onClick={() => store.closeModal()}>
          Close
        </button>
      }
    >
      <div className="shortcut-grid">
        {SHORTCUTS.map(([label, keys]) => (
          <div className="shortcut-row" key={label}>
            <span>{label}</span>
            <kbd>{keys}</kbd>
          </div>
        ))}
      </div>
    </ModalShell>
  );
}

function DiscardAllModal() {
  const state = useApp();
  const dirty = state.tabs.filter((tab): tab is EditorTab => tab.type === 'editor' && tab.dirty);
  return (
    <ModalShell
      title={`Discard changes in ${dirty.length} file${dirty.length === 1 ? '' : 's'}?`}
      description="Every editor tab closes. Unsaved edits are deleted from the recovery drafts as well."
      footer={
        <>
          <button className="btn ghost" onClick={() => store.closeModal()}>
            Cancel
          </button>
          <button className="btn danger" onClick={() => store.discardAllEditors()}>
            Discard and close
          </button>
        </>
      }
    >
      <div className="modal-list">
        {dirty.map((tab) => (
          <div className="modal-list-item" key={tab.id}>
            <Icon name="file" size={13} />
            <span>{tab.name}</span>
          </div>
        ))}
      </div>
    </ModalShell>
  );
}
