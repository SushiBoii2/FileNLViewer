import { monaco } from './monaco';
import { getBackend } from '../backend';
import { loadDraft, clearDraft, saveDraft } from '../store/drafts';
import { store } from '../store/store';
import { extensionOf, samePath } from '../utils/path';
import { monacoLanguage } from '../utils/fileTypes';

export interface EditorDoc {
  path: string;
  model: monaco.editor.ITextModel;
  savedValue: string;
  readOnly: boolean;
  truncated: boolean;
  baseModified: number | null;
  restoredDraft: boolean;
  dirty: boolean;
  subscription: monaco.IDisposable | null;
  draftTimer: ReturnType<typeof setTimeout> | null;
}

const docs = new Map<string, EditorDoc>();
const viewStates = new Map<string, monaco.editor.ICodeEditorViewState | null>();

function updateTabs(path: string, dirty: boolean): void {
  for (const tab of store.getState().tabs) {
    if (tab.type === 'editor' && samePath(tab.path, path) && tab.dirty !== dirty) {
      store.markDirty(tab.id, dirty);
    }
  }
}

function scheduleDraft(doc: EditorDoc): void {
  if (doc.draftTimer) clearTimeout(doc.draftTimer);
  doc.draftTimer = setTimeout(() => {
    if (!docs.has(doc.path)) return;
    if (doc.dirty) saveDraft(doc.path, doc.model.getValue(), doc.baseModified);
    else clearDraft(doc.path);
  }, 600);
}

function attachModelListener(doc: EditorDoc): void {
  doc.subscription = doc.model.onDidChangeContent(() => {
    const dirty = doc.model.getValue() !== doc.savedValue;
    if (dirty !== doc.dirty) {
      doc.dirty = dirty;
      updateTabs(doc.path, dirty);
    }
    scheduleDraft(doc);
  });
}

/** Load a file into a reusable Monaco model, restoring any recovery draft. */
export async function loadDoc(path: string, name: string): Promise<EditorDoc> {
  const existing = docs.get(path);
  if (existing) return existing;

  const payload = await getBackend().readText(path);
  const draft = loadDraft(path);
  const restoredDraft = !!draft && draft.content !== payload.content;
  const content = restoredDraft ? draft!.content : payload.content;
  const uri = monaco.Uri.file(path);
  const previous = monaco.editor.getModel(uri);
  if (previous) previous.dispose();
  const model = monaco.editor.createModel(content, monacoLanguage(extensionOf(name), name), uri);
  model.updateOptions({ tabSize: ['rs', 'go', 'c', 'cpp', 'h', 'hpp'].includes(extensionOf(name)) ? 4 : 2, insertSpaces: true });

  const doc: EditorDoc = {
    path,
    model,
    savedValue: payload.content,
    readOnly: payload.truncated,
    truncated: payload.truncated,
    baseModified: payload.modified,
    restoredDraft,
    dirty: restoredDraft,
    subscription: null,
    draftTimer: null,
  };
  docs.set(path, doc);
  attachModelListener(doc);

  for (const tab of store.getState().tabs) {
    if (tab.type === 'editor' && samePath(tab.path, path)) {
      store.markDirty(tab.id, restoredDraft);
      store.markEditorLoaded(tab.id, payload.truncated, payload.truncated);
    }
  }
  return doc;
}

export function getDoc(path: string): EditorDoc | undefined {
  return docs.get(path);
}

export function getDocValue(path: string): string | null {
  const doc = docs.get(path);
  return doc ? doc.model.getValue() : null;
}

export function setSavedValue(path: string, content: string): void {
  const doc = docs.get(path);
  if (!doc) return;
  doc.savedValue = content;
  const dirty = doc.model.getValue() !== content;
  if (dirty !== doc.dirty) {
    doc.dirty = dirty;
    updateTabs(path, dirty);
  }
  clearDraft(path);
}

export function reloadDocFromDisk(path: string): void {
  const doc = docs.get(path);
  if (!doc) return;
  getBackend()
    .readText(path)
    .then((payload) => {
      doc.savedValue = payload.content;
      doc.baseModified = payload.modified;
      doc.truncated = payload.truncated;
      doc.readOnly = payload.truncated;
      doc.dirty = false;
      doc.restoredDraft = false;
      doc.model.setValue(payload.content);
      clearDraft(path);
      updateTabs(path, false);
      for (const tab of store.getState().tabs) {
        if (tab.type === 'editor' && samePath(tab.path, path)) {
          store.markEditorLoaded(tab.id, payload.truncated, payload.truncated);
        }
      }
    })
    .catch(() => {
      store.notify('Could not reload this file from disk.', 'error');
    });
}

/** Write every unsaved buffer to localStorage immediately (window close). */
export function flushDrafts(): void {
  for (const doc of docs.values()) {
    if (doc.dirty) saveDraft(doc.path, doc.model.getValue(), doc.baseModified);
  }
}

export function disposeDoc(path: string): void {
  const doc = docs.get(path);
  if (!doc) return;
  if (doc.draftTimer) clearTimeout(doc.draftTimer);
  doc.subscription?.dispose();
  doc.model.dispose();
  docs.delete(path);
  viewStates.delete(path);
}

export function setViewState(path: string, state: monaco.editor.ICodeEditorViewState | null): void {
  viewStates.set(path, state);
}

export function takeViewState(path: string): monaco.editor.ICodeEditorViewState | null {
  return viewStates.get(path) ?? null;
}

/** Keep model baselines in sync when the store saves without an editor mounted. */
window.addEventListener('graph-explorer:editor-saved', (event) => {
  const detail = (event as CustomEvent<{ path: string; content: string }>).detail;
  if (detail?.path) setSavedValue(detail.path, detail.content);
});

/** Release models when their tab is gone so the next open reads fresh disk data. */
window.addEventListener('graph-explorer:editor-closed', (event) => {
  const detail = (event as CustomEvent<{ path: string; discard?: boolean }>).detail;
  if (!detail?.path) return;
  const stillOpen = store
    .getState()
    .tabs.some((tab) => tab.type === 'editor' && samePath(tab.path, detail.path));
  if (!stillOpen) disposeDoc(detail.path);
});

window.addEventListener('graph-explorer:editors-discarded', () => {
  for (const path of [...docs.keys()]) {
    const stillOpen = store.getState().tabs.some((tab) => tab.type === 'editor' && samePath(tab.path, path));
    if (!stillOpen) disposeDoc(path);
  }
});
