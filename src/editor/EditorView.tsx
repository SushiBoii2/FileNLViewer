import { useEffect, useRef, useState } from 'react';
import { store } from '../store/store';
import { useApp } from '../store/useStore';
import { getBackend } from '../backend';
import { describeError } from '../backend/api';
import { monaco } from './monaco';
import { disposeDoc, loadDoc, setSavedValue, takeViewState, setViewState } from './models';
import { registerEditor } from './bridge';
import type { EditorTab } from '../types';
import { baseName, extensionOf, parentOf } from '../utils/path';
import { monacoLanguage } from '../utils/fileTypes';
import { formatBytes } from '../utils/format';
import { Icon, KindIcon } from '../components/Icon';

export function EditorView({ tab }: { tab: EditorTab }) {
  const state = useApp();
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [banner, setBanner] = useState<'draft' | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [showSaveAs, setShowSaveAs] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [externalChange, setExternalChange] = useState<number | null>(null);
  const [dismissedChange, setDismissedChange] = useState(0);
  const activePathRef = useRef(tab.path);
  const lastSaveAt = useRef(0);
  const displayedChange = useRef(0);
  const saveRequestSeen = useRef(0);
  const saveRef = useRef<() => Promise<boolean>>(async () => false);

  activePathRef.current = tab.path;

  // Create the Monaco instance once; switch models when the tab changes.
  useEffect(() => {
    if (!containerRef.current) return;
    const editor = monaco.editor.create(containerRef.current, {
      theme: 'graph-dark',
      automaticLayout: true,
      fontSize: 13,
      fontFamily: '"Cascadia Code", "SFMono-Regular", Consolas, monospace',
      fontLigatures: true,
      lineHeight: 21,
      minimap: { enabled: false },
      lineNumbersMinChars: 3,
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      padding: { top: 14, bottom: 28 },
      renderLineHighlight: 'all',
      cursorBlinking: 'smooth',
      cursorSmoothCaretAnimation: 'on',
      wordWrap: state.settings.wordWrap ? 'on' : 'off',
      tabSize: 2,
      insertSpaces: true,
      stickyScroll: { enabled: false },
      overviewRulerBorder: false,
      hideCursorInOverviewRuler: true,
      bracketPairColorization: { enabled: false },
      guides: { indentation: false, bracketPairs: false },
      renderWhitespace: 'none',
      scrollbar: {
        verticalScrollbarSize: 10,
        horizontalScrollbarSize: 10,
        useShadows: false,
      },
      contextmenu: true,
      fixedOverflowWidgets: true,
    });
    editorRef.current = editor;
    const cursorSub = editor.onDidChangeCursorPosition((event) => {
      setCursor({ line: event.position.lineNumber, column: event.position.column });
    });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      void saveRef.current();
    });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyS, () => {
      setShowSaveAs(true);
    });
    return () => {
      const model = editor.getModel();
      const path = model?.uri.fsPath;
      if (path) setViewState(path, editor.saveViewState());
      cursorSub.dispose();
      editor.dispose();
      editorRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Load and attach the model for the active tab.
  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setError('');
    setBanner(null);
    setExternalChange(null);
    setDismissedChange(0);
    setConfirmReload(false);
    setShowSaveAs(false);

    loadDoc(tab.path, tab.name)
      .then((doc) => {
        if (cancelled) return;
        const editor = editorRef.current;
        if (!editor) return;
        const previous = editor.getModel();
        if (previous) setViewState(previous.uri.fsPath, editor.saveViewState());
        if (editor.getModel() !== doc.model) {
          editor.setModel(doc.model);
          const view = takeViewState(tab.path);
          if (view) editor.restoreViewState(view);
        }
        editor.updateOptions({
          readOnly: doc.readOnly,
          wordWrap: store.getState().settings.wordWrap ? 'on' : 'off',
        });
        setReadOnly(doc.readOnly);
        setTruncated(doc.truncated);
        setBanner(doc.restoredDraft ? 'draft' : null);
        setStatus('ready');
        requestAnimationFrame(() => editor.focus());
      })
      .catch((err) => {
        if (cancelled) return;
        setError(describeError(err));
        setStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [tab.path]); // eslint-disable-line react-hooks/exhaustive-deps

  // Editor toolbar and keyboard save command.
  saveRef.current = async () => {
    const editor = editorRef.current;
    if (!editor) return false;
    const content = editor.getValue();
    const ok = await store.saveEditor(tab.id, content);
    if (ok) {
      setSavedValue(tab.path, content);
      setBanner(null);
      lastSaveAt.current = Date.now();
      setExternalChange(null);
    }
    return ok;
  };

  useEffect(() => {
    return registerEditor(tab.id, {
      getValue: () => editorRef.current?.getValue() ?? '',
      save: () => saveRef.current(),
      saveAs: () => setShowSaveAs(true),
      find: () => {
        void editorRef.current?.getAction('actions.find')?.run();
      },
      focus: () => editorRef.current?.focus(),
    });
  }, [tab.id]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || status !== 'ready') return;
    editor.updateOptions({ wordWrap: state.settings.wordWrap ? 'on' : 'off' });
  }, [state.settings.wordWrap, status]);

  // Save As requests from menus or Ctrl+Shift+S.
  useEffect(() => {
    if (!state.saveAsRequest || state.saveAsRequest.tabId !== tab.id) return;
    if (saveRequestSeen.current === state.saveAsRequest.tick) return;
    saveRequestSeen.current = state.saveAsRequest.tick;
    setShowSaveAs(true);
  }, [state.saveAsRequest, tab.id]);

  // Filesystem watcher flags changes to the open file.
  useEffect(() => {
    const changedAt = state.diskChanges[tab.path];
    if (!changedAt || changedAt <= displayedChange.current) return;
    displayedChange.current = changedAt;
    if (changedAt - lastSaveAt.current < 1400) return;
    setExternalChange(changedAt);
    setDismissedChange(0);
  }, [state.diskChanges, tab.path]);

  const reload = () => {
    setConfirmReload(false);
    setExternalChange(null);
    setBanner(null);
    void getBackend()
      .readText(tab.path)
      .then((payload) => {
        const editor = editorRef.current;
        if (!editor) return;
        const doc = editor.getModel();
        if (doc) {
          doc.setValue(payload.content);
          doc.updateOptions({ tabSize: extensionOf(tab.name) === 'rs' ? 4 : 2 });
        }
        setSavedValue(tab.path, payload.content);
        store.markEditorLoaded(tab.id, payload.truncated, payload.truncated);
        store.markDirty(tab.id, false);
        setReadOnly(payload.truncated);
        setTruncated(payload.truncated);
        setBanner(null);
        displayedChange.current = Date.now();
        lastSaveAt.current = 0;
        editor.focus();
      })
      .catch((err) => store.notify(describeError(err), 'error'));
  };

  const close = () => store.closeTab(tab.id);
  const dirty = tab.dirty;

  return (
    <div className="file-view">
      <div className="file-view-head">
        <span className="file-icon-badge">
          <KindIcon kind="code" size={14} />
        </span>
        <div className="file-title-block">
          <div className="file-title">
            <span className="name">{tab.name}</span>
            {dirty && <span className="dirty-dot" title="Unsaved changes" />}
            {readOnly && <span className="tag">read-only</span>}
          </div>
          <div className="file-path" title={tab.path}>
            {tab.path}
          </div>
        </div>
        <div className="file-actions">
          <button className="icon-btn" title="Undo (Ctrl+Z)" aria-label="Undo" onClick={() => editorRef.current?.trigger('toolbar', 'undo', null)}>
            <Icon name="undo" size={15} />
          </button>
          <button className="icon-btn" title="Redo (Ctrl+Y)" aria-label="Redo" onClick={() => editorRef.current?.trigger('toolbar', 'redo', null)}>
            <Icon name="redo" size={15} />
          </button>
          <span className="divider" />
          <button className="icon-btn" title="Find (Ctrl+F)" aria-label="Find" onClick={() => void editorRef.current?.getAction('actions.find')?.run()}>
            <Icon name="search" size={15} />
          </button>
          <button
            className="icon-btn"
            title="Find and replace (Ctrl+H)"
            aria-label="Find and replace"
            onClick={() => void editorRef.current?.getAction('editor.action.startFindReplaceAction')?.run()}
          >
            <Icon name="replace" size={15} />
          </button>
          <button
            className={`icon-btn ${state.settings.wordWrap ? 'is-active' : ''}`}
            title="Toggle word wrap"
            aria-label="Toggle word wrap"
            onClick={() => store.updateSettings({ wordWrap: !state.settings.wordWrap })}
          >
            <Icon name="wrap" size={15} />
          </button>
          <span className="divider" />
          <button
            className="icon-btn"
            title="Reload from disk"
            aria-label="Reload from disk"
            onClick={() => {
              if (dirty) setConfirmReload(true);
              else reload();
            }}
          >
            <Icon name="refresh" size={15} />
          </button>
          <button className="icon-btn" title="Save As (Ctrl+Shift+S)" aria-label="Save as" onClick={() => setShowSaveAs(true)}>
            <Icon name="saveAs" size={15} />
          </button>
          <button className="btn small primary" style={{ marginLeft: 4 }} onClick={() => void saveRef.current()} disabled={!dirty || readOnly}>
            <Icon name="save" size={12} /> Save
          </button>
          <button className="icon-btn" title="Close editor (Ctrl+W)" aria-label="Close editor" onClick={close}>
            <Icon name="x" size={14} />
          </button>
        </div>
      </div>

      {truncated && (
        <div className="editor-banner">
          <Icon name="alert" size={13} />
          This file is large. Only the first part is loaded, so editing is disabled.
          <span className="spacer" />
          <button onClick={() => void store.openExternal(tab.path)}>Open with default app</button>
        </div>
      )}

      {banner === 'draft' && !truncated && (
        <div className="editor-banner info">
          <Icon name="info" size={13} />
          Recovered unsaved changes from a previous session. They will not be lost.
          <span className="spacer" />
          <button onClick={() => setBanner(null)}>Keep editing</button>
          <button onClick={() => setConfirmReload(true)}>Discard draft</button>
        </div>
      )}

      {externalChange !== null && externalChange > dismissedChange && !truncated && (
        <div className="editor-banner">
          <Icon name="refresh" size={13} />
          {dirty
            ? 'This file changed on disk while you have unsaved edits. Reloading discards your changes.'
            : 'This file changed on disk. Reload it to see the new version.'}
          <span className="spacer" />
          <button onClick={() => (dirty ? setConfirmReload(true) : reload())}>Reload from disk</button>
          <button onClick={() => setDismissedChange(externalChange ?? 0)}>Keep my edits</button>
        </div>
      )}

      <div className="editor-wrap">
        <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />
        {status === 'loading' && (
          <div className="editor-error" style={{ background: '#0e0e10' }}>
            <div className="graph-message-card" style={{ boxShadow: 'none', border: 0, background: 'transparent' }}>
              <span className="spinner" style={{ margin: '0 auto 12px', width: 16, height: 16 }} />
              <p>Reading {tab.name}…</p>
            </div>
          </div>
        )}
        {status === 'error' && (
          <div className="editor-error" style={{ background: '#0e0e10' }}>
            <div className="graph-message-card">
              <div className="glyph">
                <Icon name="alert" size={18} />
              </div>
              <h3>This file cannot be edited</h3>
              <p>{error}</p>
              <div className="graph-message-actions">
                <button
                  className="btn"
                  onClick={() => {
                    disposeDoc(tab.path);
                    setStatus('loading');
                    loadDoc(tab.path, tab.name)
                      .then((doc) => {
                        editorRef.current?.setModel(doc.model);
                        setReadOnly(doc.readOnly);
                        setStatus('ready');
                        setError('');
                      })
                      .catch((err) => {
                        setError(describeError(err));
                        setStatus('error');
                      });
                  }}
                >
                  <Icon name="refresh" size={13} /> Retry
                </button>
                <button className="btn" onClick={() => void store.openExternal(tab.path)}>
                  <Icon name="external" size={13} /> Open with default app
                </button>
                <button className="btn ghost" onClick={close}>
                  Close tab
                </button>
              </div>
            </div>
          </div>
        )}

        {showSaveAs && (
          <SaveAsDialog
            tab={tab}
            getContent={() => editorRef.current?.getValue() ?? ''}
            onClose={() => setShowSaveAs(false)}
          />
        )}

        {confirmReload && (
          <div className="editor-dialog-backdrop" onPointerDown={(event) => event.target === event.currentTarget && setConfirmReload(false)}>
            <div className="modal" role="dialog" aria-modal="true" aria-label="Reload file">
              <div className="modal-head">
                <div className="modal-title">Reload from disk?</div>
                <div className="modal-desc">
                  Unsaved changes in {tab.name} will be discarded. The recovery draft is removed.
                </div>
              </div>
              <div className="modal-foot">
                <button className="btn ghost" onClick={() => setConfirmReload(false)}>
                  Cancel
                </button>
                <button className="btn danger" onClick={reload}>
                  Reload and discard
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="editor-status">
        <span>{readOnly ? 'read-only' : 'editable'}</span>
        <span>{monacoLanguage(extensionOf(tab.name), tab.name)}</span>
        <span>
          Ln {cursor.line}, Col {cursor.column}
        </span>
        <span>Spaces: {['rs', 'go', 'c', 'cpp', 'h'].includes(extensionOf(tab.name)) ? 4 : 2}</span>
        <span>UTF-8</span>
        <span className="spacer" />
        {truncated && <span style={{ color: 'var(--warn)' }}>truncated</span>}
        <span>{dirty ? 'Unsaved changes' : 'Saved to disk'}</span>
      </div>
    </div>
  );
}

function SaveAsDialog({
  tab,
  getContent,
  onClose,
}: {
  tab: EditorTab;
  getContent: () => string;
  onClose: () => void;
}) {
  const state = useApp();
  const [name, setName] = useState(tab.name);
  const [dir, setDir] = useState(parentOf(tab.path) ?? '');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const dot = tab.name.lastIndexOf('.');
    if (dot > 0) {
      inputRef.current?.setSelectionRange(0, dot);
    } else {
      inputRef.current?.select();
    }
  }, [tab.name]);

  const submit = async () => {
    if (busy || !name.trim() || !dir.trim()) return;
    setBusy(true);
    const ok = await store.saveEditorAs(tab.id, dir, name, getContent());
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <div className="editor-dialog-backdrop" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Save as">
        <div className="modal-head">
          <div className="modal-title">Save a copy</div>
          <div className="modal-desc">The new file is written to disk. Existing files are never overwritten.</div>
        </div>
        <div className="modal-body">
          <div className="field">
            <label>File name</label>
            <input
              ref={inputRef}
              className="text-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submit();
              }}
              maxLength={255}
            />
          </div>
          <div className="field">
            <label>Folder</label>
            <div className="field-row">
              <input className="text-input" value={dir} onChange={(event) => setDir(event.target.value)} spellCheck={false} />
              <button
                className="btn"
                title="Choose folder"
                aria-label="Choose folder"
                onClick={async () => {
                  const picked = await getBackend().pickFolder();
                  if (picked) setDir(picked);
                }}
              >
                <Icon name="folderOpen" size={14} />
              </button>
            </div>
          </div>
          <div style={{ fontSize: 10, color: 'var(--faint)' }}>
            Current file: {baseName(tab.path)} · {formatBytes(getContent().length)}
          </div>
        </div>
        <div className="modal-foot">
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy || !name.trim() || !dir.trim()} onClick={() => void submit()}>
            {busy ? <span className="spinner" /> : 'Save copy'}
          </button>
        </div>
      </div>
    </div>
  );
}
