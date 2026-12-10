import { useMemo } from 'react';
import { useApp } from '../store/useStore';
import { activeGraphTab } from '../store/selectors';
import { emptyView } from '../store/persistence';
import { buildGraph, graphInputFor } from '../graph/model';
import { baseName, parentOf } from '../utils/path';
import { formatBytes } from '../utils/format';
import { monacoLanguage } from '../utils/fileTypes';
import { Icon } from './Icon';

export function StatusBar() {
  const state = useApp();
  const active = state.tabs.find((tab) => tab.id === state.activeTabId) ?? null;
  const graphTab = activeGraphTab(state);
  const view = graphTab ? state.views[graphTab.rootPath] ?? emptyView() : null;
  const graph = useMemo(() => {
    if (!graphTab || !view || active?.type !== 'graph') return null;
    return buildGraph(graphInputFor(state, graphTab, view, state.search));
  }, [graphTab, view, active?.type, state]);

  const selectedEntries =
    graphTab && active?.type === 'graph'
      ? graphTab.selection
          .map((path) => graph?.byPath.get(path))
          .filter((node): node is NonNullable<typeof node> => Boolean(node))
      : [];

  const selectedSize = selectedEntries.reduce((total, node) => total + (node.entry.isDir ? 0 : node.entry.size), 0);

  return (
    <footer className="statusbar">
      {active?.type === 'graph' && graph && (
        <>
          <span className="status-item">
            <Icon name="graph" size={11} /> <span className="mono">{graph.nodes.length}</span> nodes
          </span>
          <span className="status-sep" />
          <span className="status-item">
            <span className="mono">{graphTab?.selection.length ?? 0}</span> selected
            {selectedSize > 0 ? <> · {formatBytes(selectedSize)}</> : null}
          </span>
          {(graphTab?.hidden.length ?? 0) > 0 && (
            <>
              <span className="status-sep" />
              <span className="status-item">
                <Icon name="eyeOff" size={11} /> <span className="mono">{graphTab?.hidden.length}</span> hidden
              </span>
            </>
          )}
          {graphTab?.isolated && (
            <>
              <span className="status-sep" />
              <span className="status-item" title={graphTab.isolated}>
                <Icon name="fit" size={11} /> isolated
              </span>
            </>
          )}
          <span className="status-spacer" />
          <span className="status-hint">
            Drag to arrange · <kbd>Alt</kbd>+drag onto a folder to move · <kbd>Space</kbd>+drag to pan
          </span>
        </>
      )}

      {active?.type === 'editor' && (
        <>
          <span className="status-item">
            <Icon name="code" size={11} /> {monacoLanguage(active.path.split('.').pop()?.toLowerCase() ?? '', active.name)}
          </span>
          <span className="status-sep" />
          <span className="status-item">{active.dirty ? 'Unsaved changes' : 'Saved to disk'}</span>
          {active.truncated && (
            <>
              <span className="status-sep" />
              <span className="status-item" style={{ color: 'var(--warn)' }}>
                <Icon name="alert" size={11} /> truncated
              </span>
            </>
          )}
          <span className="status-spacer" />
          <span className="status-hint">Ctrl+S to save · Ctrl+Shift+S to save as</span>
        </>
      )}

      {active?.type === 'preview' && (
        <>
          <span className="status-item">
            <Icon
              name={active.kind === 'image' ? 'image' : active.kind === 'video' ? 'video' : 'audio'}
              size={11}
            />
            {active.kind} · {baseName(active.path)}
          </span>
          <span className="status-spacer" />
          <span className="status-hint" title={parentOf(active.path) ?? ''}>
            {parentOf(active.path)}
          </span>
        </>
      )}

      {(active?.type === 'graph' || !active) && <span className="status-spacer" />}

      {state.loadingCount > 0 && (
        <span className="status-item">
          <span className="spinner" /> reading {state.loadingCount}
        </span>
      )}
      {state.watcherCount > 0 && (
        <span className="status-item" title={`Filesystem watcher active in ${state.watcherCount} folders`}>
          <Icon name="refresh" size={10} /> watching {state.watcherCount}
        </span>
      )}
      {active?.type === 'graph' && <span className="status-sep" />}
      {active?.type === 'graph' && (
        <span className="status-item">
          <span className="mono">{Math.round((graphTab?.viewport.zoom ?? 1) * 100)}%</span>
        </span>
      )}
      <span className={`mode-pill ${state.backendMode === 'preview' ? 'preview' : ''}`}>
        <span className="dot" /> {state.backendMode === 'preview' ? 'Preview data' : 'Local files'}
      </span>
    </footer>
  );
}
