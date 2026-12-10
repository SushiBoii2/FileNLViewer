import type { GraphTab, Tab } from '../types';
import type { AppState } from './store';

/** The graph tab the UI should act on, even while a document is in front. */
export function activeGraphTab(state: AppState): GraphTab | null {
  const active = state.tabs.find((tab) => tab.id === state.activeTabId);
  if (active?.type === 'graph') return active;
  return (
    state.tabs.find((tab): tab is GraphTab => tab.type === 'graph' && tab.id === state.activeGraphTabId) ??
    state.tabs.find((tab): tab is GraphTab => tab.type === 'graph') ??
    null
  );
}

export function activeTab(state: AppState): Tab | null {
  return state.tabs.find((tab) => tab.id === state.activeTabId) ?? null;
}
