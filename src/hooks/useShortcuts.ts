import { useEffect } from 'react';
import { store } from '../store/store';
import { editorHandle } from '../editor/bridge';
import { activeGraphTab } from '../store/selectors';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('.monaco-editor')) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/** Application-wide shortcuts. Text fields and Monaco keep their own keys. */
export function useShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const state = store.getState();
      if (state.phase !== 'ready') return;
      const mod = event.ctrlKey || event.metaKey;
      const typing = isTypingTarget(event.target);
      const active = state.tabs.find((tab) => tab.id === state.activeTabId);
      const graph = activeGraphTab(state);

      if (event.key === 'Escape') {
        if (state.modal) {
          store.closeModal();
          event.preventDefault();
          return;
        }
        if (state.contextMenu) {
          store.closeContextMenu();
          event.preventDefault();
          return;
        }
        if (state.linkSource) {
          store.cancelLink();
          event.preventDefault();
          return;
        }
        if (graph && !typing) {
          store.clearSelection();
          return;
        }
      }

      if (state.modal) return;

      if (event.altKey && event.key === 'ArrowLeft') {
        event.preventDefault();
        void store.goBack();
        return;
      }
      if (event.altKey && event.key === 'ArrowRight') {
        event.preventDefault();
        void store.goForward();
        return;
      }

      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (active?.type === 'editor') {
          if (event.shiftKey) store.requestSaveAs(active.id);
          else void editorHandle(active.id)?.save();
        }
        return;
      }

      if (mod && event.key.toLowerCase() === 'w') {
        event.preventDefault();
        if (active) store.closeTab(active.id);
        return;
      }

      if (mod && event.key.toLowerCase() === 't') {
        event.preventDefault();
        const path = graph?.rootPath ?? state.info?.home;
        if (path) void store.openGraphTab(path);
        return;
      }

      if (mod && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        store.toggleSidebar();
        return;
      }

      if (mod && event.key.toLowerCase() === 'i') {
        event.preventDefault();
        store.toggleInspector();
        return;
      }

      if (mod && event.key.toLowerCase() === 'f') {
        if (active?.type === 'graph') {
          event.preventDefault();
          window.dispatchEvent(new CustomEvent('graph-explorer:focus-search'));
        }
        return;
      }

      if (mod && event.key.toLowerCase() === 'l') {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent('graph-explorer:focus-path'));
        return;
      }

      if (mod && event.key.toLowerCase() === 'a' && active?.type === 'graph' && !typing) {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent('graph-explorer:select-all'));
        return;
      }

      if (mod && event.key === 'Tab' && state.tabs.length > 1) {
        event.preventDefault();
        const index = state.tabs.findIndex((tab) => tab.id === state.activeTabId);
        const direction = event.shiftKey ? -1 : 1;
        const next = state.tabs[(index + direction + state.tabs.length) % state.tabs.length];
        store.activateTab(next.id);
        return;
      }

      if (typing) return;

      if (event.key === 'Delete' && graph && graph.selection.length > 0) {
        event.preventDefault();
        store.requestDelete(graph.selection, event.shiftKey);
        return;
      }

      if (event.key === 'F2' && graph && graph.selection.length === 1) {
        event.preventDefault();
        store.requestRename(graph.selection[0]);
        return;
      }

      if (mod && active?.type === 'graph') {
        const key = event.key.toLowerCase();
        if (key === 'c' && graph?.selection.length) {
          event.preventDefault();
          store.copySelection('copy');
        } else if (key === 'x' && graph?.selection.length) {
          event.preventDefault();
          store.copySelection('cut');
        } else if (key === 'v') {
          event.preventDefault();
          void store.paste();
        }
      }

      if (mod && !event.shiftKey && /^[1-9]$/.test(event.key)) {
        const index = Number(event.key) - 1;
        const tab = state.tabs[index];
        if (tab) {
          event.preventDefault();
          store.activateTab(tab.id);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
