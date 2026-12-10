export interface EditorHandle {
  getValue(): string;
  save(): Promise<boolean>;
  saveAs(): void;
  find(): void;
  focus(): void;
}

const handles = new Map<string, EditorHandle>();

/** Editors register themselves so menus and shortcuts can save their buffer. */
export function registerEditor(tabId: string, handle: EditorHandle): () => void {
  handles.set(tabId, handle);
  return () => {
    if (handles.get(tabId) === handle) handles.delete(tabId);
  };
}

export function editorHandle(tabId: string | null | undefined): EditorHandle | null {
  if (!tabId) return null;
  return handles.get(tabId) ?? null;
}

export function visibleEditorCount(): number {
  return handles.size;
}
