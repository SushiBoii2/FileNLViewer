import { useSyncExternalStore } from 'react';
import { store, type AppState } from './store';

/** Subscribe the calling component to the whole application state. */
export function useApp(): AppState {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}

export function useActiveGraphTab() {
  const state = useApp();
  const tab = state.tabs.find((candidate) => candidate.id === state.activeTabId);
  return tab && tab.type === 'graph' ? tab : null;
}

export { store };
