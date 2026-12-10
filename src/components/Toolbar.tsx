import { useEffect, useMemo, useRef, useState } from 'react';
import { store } from '../store/store';
import { useApp } from '../store/useStore';
import { activeGraphTab } from '../store/selectors';
import { emptyView } from '../store/persistence';
import { buildGraph, graphInputFor } from '../graph/model';
import { baseName, parentOf, pathSegments, relativeLabel } from '../utils/path';
import { formatRelative } from '../utils/format';
import { getBackend } from '../backend';
import { describeError } from '../backend/api';
import type { SearchHit } from '../types';
import { Icon, KindIcon } from './Icon';
import { LayoutMenu, SettingsMenu } from './Menus';

const MAX_CRUMBS = 5;

export function Toolbar() {
  const state = useApp();
  const active = state.tabs.find((tab) => tab.id === state.activeTabId) ?? null;
  const graphTab = activeGraphTab(state);
  const view = graphTab ? (state.views[graphTab.rootPath] ?? emptyView()) : null;
  const graph = useMemo(() => {
    if (!graphTab || !view) return null;
    return buildGraph(graphInputFor(state, graphTab, view, state.search));
  }, [graphTab, view, state]);

  const [editingPath, setEditingPath] = useState(false);
  const [draftPath, setDraftPath] = useState('');
  const pathInputRef = useRef<HTMLInputElement>(null);
  const matchCursor = useRef(0);
  const lastQuery = useRef('');

  const displayPath =
    active?.type === 'graph' ? active.rootPath : active?.path ?? graphTab?.rootPath ?? state.info?.home ?? '';
  const rootPath = graphTab?.rootPath ?? state.info?.home ?? '';

  const bookmark = state.bookmarks.find((item) => item.path === rootPath);

  useEffect(() => {
    if (lastQuery.current !== state.search) {
      lastQuery.current = state.search;
      matchCursor.current = 0;
    }
  }, [state.search]);

  useEffect(() => {
    const focusPath = () => {
      setDraftPath(displayPath);
      setEditingPath(true);
      window.setTimeout(() => pathInputRef.current?.focus(), 0);
    };
    window.addEventListener('graph-explorer:focus-path', focusPath);
    return () => window.removeEventListener('graph-explorer:focus-path', focusPath);
  }, [displayPath]);

  useEffect(() => {
    if (editingPath) {
      setDraftPath(displayPath);
      window.setTimeout(() => {
        pathInputRef.current?.focus();
        pathInputRef.current?.select();
      }, 0);
    }
  }, [editingPath]); // eslint-disable-line react-hooks/exhaustive-deps

  const navigateTo = async (path: string) => {
    if (!path.trim()) return;
    if (graphTab) {
      if (state.activeTabId !== graphTab.id) store.activateTab(graphTab.id);
      await store.navigate(graphTab.id, path);
    } else {
      await store.openGraphTab(path);
    }
  };

  const commitPath = async () => {
    setEditingPath(false);
    const target = draftPath.trim();
    if (!target || target === displayPath) return;
    await navigateTo(target);
  };

  const matches = useMemo(() => graph?.nodes.filter((node) => node.matchesSearch).map((node) => node.path) ?? [], [graph]);

  const focusMatch = (direction: 1 | -1) => {
    if (!graphTab || matches.length === 0) return;
    if (state.activeTabId !== graphTab.id) store.activateTab(graphTab.id);
    matchCursor.current = (matchCursor.current + direction + matches.length) % matches.length;
    const path = matches[matchCursor.current];
    store.selectPaths([path]);
    store.focusPath(path);
  };

  const crumbs = pathSegments(displayPath);
  const collapsed = crumbs.length > MAX_CRUMBS;
  const visibleCrumbs = collapsed
    ? [crumbs[0], ...crumbs.slice(crumbs.length - (MAX_CRUMBS - 1))]
    : crumbs;

  const currentIsFile = active?.type === 'editor' || active?.type === 'preview';
  const upTarget = parentOf(graphTab?.rootPath ?? rootPath);

  return (
    <header className="toolbar">
      <div className="toolbar-group">
        <button
          className={`icon-btn ${state.sidebarOpen ? 'is-active' : ''}`}
          title="Toggle sidebar (Ctrl+B)"
          aria-label="Toggle sidebar"
          onClick={() => store.toggleSidebar()}
        >
          <Icon name="sidebar" />
        </button>
      </div>
      <div className="toolbar-divider" />
      <div className="toolbar-group">
        <button
          className="icon-btn"
          title="Back (Alt+Left)"
          aria-label="Back"
          disabled={!graphTab || graphTab.historyIndex <= 0}
          onClick={() => void store.goBack()}
        >
          <Icon name="arrowLeft" />
        </button>
        <button
          className="icon-btn"
          title="Forward (Alt+Right)"
          aria-label="Forward"
          disabled={!graphTab || graphTab.historyIndex >= graphTab.history.length - 1}
          onClick={() => void store.goForward()}
        >
          <Icon name="arrowRight" />
        </button>
        <button
          className="icon-btn"
          title="Parent folder (Backspace)"
          aria-label="Parent folder"
          disabled={!upTarget}
          onClick={() => upTarget && void navigateTo(upTarget)}
        >
          <Icon name="arrowUp" />
        </button>
      </div>

      <div className="pathbar" onDoubleClick={() => setEditingPath(true)}>
        {editingPath ? (
          <input
            ref={pathInputRef}
            className="path-input"
            value={draftPath}
            spellCheck={false}
            onChange={(event) => setDraftPath(event.target.value)}
            onBlur={() => setEditingPath(false)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void commitPath();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                setEditingPath(false);
              }
            }}
            aria-label="Current path"
          />
        ) : (
          <>
            <div className="path-crumbs">
              {collapsed && (
                <>
                  <button
                    className="path-crumb"
                    title={visibleCrumbs[0].path}
                    onClick={() => void navigateTo(visibleCrumbs[0].path)}
                  >
                    {visibleCrumbs[0].label}
                  </button>
                  <span className="path-ellipsis">…</span>
                </>
              )}
              {(collapsed ? visibleCrumbs.slice(1) : visibleCrumbs).map((crumb, index, list) => {
                const isLast = index === list.length - 1 && !collapsed;
                return (
                  <span key={`${crumb.path}-${index}`} style={{ display: 'inline-flex', alignItems: 'center', minWidth: 0 }}>
                    {index > 0 && <Icon name="chevronRight" size={10} className="path-sep" />}
                    <button
                      className={`path-crumb ${isLast ? 'current' : ''}`}
                      title={crumb.path}
                      onClick={() => {
                        if (isLast) return;
                        void navigateTo(crumb.path);
                      }}
                    >
                      {crumb.label}
                    </button>
                  </span>
                );
              })}
            </div>
            <button
              className="path-edit"
              title="Edit path (Ctrl+L)"
              aria-label="Edit path"
              onClick={() => setEditingPath(true)}
            >
              <Icon name="edit" size={11} />
            </button>
          </>
        )}
      </div>

      <div className="toolbar-spacer" />

      <SearchBox
        graphPaths={matches}
        matchCursor={matchCursor}
        onFocusMatch={focusMatch}
        disabled={!graphTab}
      />

      <div className="toolbar-group">
        <button
          className="icon-btn"
          title="Refresh filesystem"
          aria-label="Refresh filesystem"
          onClick={() => void store.refreshAll()}
        >
          <Icon name="refresh" />
        </button>
        <button
          className={`icon-btn ${bookmark ? 'is-active' : ''}`}
          title={bookmark ? 'Remove bookmark' : 'Bookmark this folder with its layout'}
          aria-label="Bookmark folder"
          disabled={!graphTab}
          onClick={() => graphTab && store.toggleBookmark(graphTab.rootPath)}
        >
          <Icon name="star" style={bookmark ? { fill: 'currentColor' } : undefined} />
        </button>
        <LayoutMenu />
        <SettingsMenu />
        <button
          className={`icon-btn ${state.inspectorOpen ? 'is-active' : ''}`}
          title="Toggle inspector (Ctrl+I)"
          aria-label="Toggle inspector"
          onClick={() => store.toggleInspector()}
        >
          <Icon name="inspector" />
        </button>
        <button
          className="icon-btn accent"
          title="New graph tab (Ctrl+T)"
          aria-label="New graph tab"
          onClick={() => {
            const path = graphTab?.rootPath ?? state.info?.home;
            if (path) void store.openGraphTab(path);
          }}
        >
          <Icon name="plus" />
        </button>
      </div>

      {currentIsFile && (
        <button
          className="icon-btn"
          title="Close this file"
          aria-label="Close file"
          onClick={() => active && store.closeTab(active.id)}
        >
          <Icon name="x" />
        </button>
      )}
    </header>
  );
}

function SearchBox({
  graphPaths,
  matchCursor,
  onFocusMatch,
  disabled,
}: {
  graphPaths: string[];
  matchCursor: React.MutableRefObject<number>;
  onFocusMatch: (direction: 1 | -1) => void;
  disabled: boolean;
}) {
  const state = useApp();
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [deepOpen, setDeepOpen] = useState(false);
  const [deepLoading, setDeepLoading] = useState(false);
  const [deepResults, setDeepResults] = useState<SearchHit[]>([]);
  const [deepError, setDeepError] = useState<string | null>(null);
  const graphTab = activeGraphTab(state);
  const query = state.search;
  const hasMatches = graphPaths.length > 0;

  useEffect(() => {
    const focus = () => {
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener('graph-explorer:focus-search', focus);
    return () => window.removeEventListener('graph-explorer:focus-search', focus);
  }, []);

  useEffect(() => {
    if (!deepOpen) return;
    const onDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setDeepOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDeepOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [deepOpen]);

  const runDeep = async () => {
    if (!graphTab || query.trim().length < 1) return;
    setDeepOpen(true);
    setDeepLoading(true);
    setDeepError(null);
    setDeepResults([]);
    try {
      const results = await getBackend().search(graphTab.rootPath, query.trim(), 200);
      setDeepResults(results);
    } catch (error) {
      setDeepError(describeError(error));
    } finally {
      setDeepLoading(false);
    }
  };

  return (
    <div className="search-wrap" ref={wrapRef}>
      <div className="searchbox">
        <Icon name="search" size={14} />
        <input
          ref={inputRef}
          value={query}
          placeholder={disabled ? 'Open a graph tab to search' : 'Search filenames'}
          disabled={disabled}
          spellCheck={false}
          onChange={(event) => {
            store.setSearch(event.target.value);
            matchCursor.current = 0;
          }}
          onFocus={() => {
            if (query.trim()) setDeepOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              if (deepOpen && deepResults.length > 0) {
                const hit = deepResults[0];
                void store.revealPath(hit.path).then(() => setDeepOpen(false));
              } else {
                onFocusMatch(event.shiftKey ? -1 : 1);
              }
            } else if (event.key === 'Escape') {
              if (query) store.setSearch('');
              else inputRef.current?.blur();
              setDeepOpen(false);
            } else if (event.key === 'ArrowDown' && deepOpen) {
              event.preventDefault();
              const first = wrapRef.current?.querySelector<HTMLButtonElement>('.search-result');
              first?.focus();
            }
          }}
        />
        {query.length > 0 && (
          <>
            <span className="search-count">
              {hasMatches ? `${Math.min(matchCursor.current + 1, graphPaths.length)}/${graphPaths.length}` : '0'}
            </span>
            <button
              className="icon-btn small"
              title="Previous match (Shift+Enter)"
              aria-label="Previous match"
              disabled={!hasMatches}
              onClick={() => onFocusMatch(-1)}
            >
              <Icon name="chevronUp" size={13} />
            </button>
            <button
              className="icon-btn small"
              title="Next match (Enter)"
              aria-label="Next match"
              disabled={!hasMatches}
              onClick={() => onFocusMatch(1)}
            >
              <Icon name="chevronDown" size={13} />
            </button>
            <button
              className="icon-btn small"
              title="Clear search"
              aria-label="Clear search"
              onClick={() => {
                store.setSearch('');
                setDeepOpen(false);
              }}
            >
              <Icon name="x" size={12} />
            </button>
          </>
        )}
        {query.length === 0 && <span className="search-kbd">Ctrl F</span>}
      </div>

      {deepOpen && query.trim().length > 0 && (
        <div className="search-results">
          <div className="search-actions">
            <button
              className="search-action primary"
              onClick={() => void runDeep()}
              disabled={deepLoading || !graphTab}
            >
              {deepLoading ? <span className="spinner" /> : <Icon name="search" size={12} />}
              Search in this folder and below
            </button>
            {graphPaths.length > 0 && (
              <button className="search-action" onClick={() => onFocusMatch(1)}>
                <Icon name="graph" size={12} /> {graphPaths.length} in graph
              </button>
            )}
            <button
              className="search-action"
              style={{ marginLeft: 'auto' }}
              onClick={() => setDeepOpen(false)}
              aria-label="Close search results"
            >
              <Icon name="x" size={12} />
            </button>
          </div>
          {deepError && <div className="search-empty">{deepError}</div>}
          {!deepError && !deepLoading && deepResults.length === 0 && (
            <div className="search-empty">
              Search filenames below “{baseName(graphTab?.rootPath ?? '')}”. Results appear here.
            </div>
          )}
          {deepResults.map((hit) => (
            <button
              key={hit.path}
              className="search-result"
              title={hit.path}
              onClick={() => {
                void store.revealPath(hit.path).then(() => setDeepOpen(false));
              }}
            >
              <KindIcon kind={hit.isDir ? 'folder' : hit.kind} size={15} />
              <span className="text">
                <span className="name">{hit.name}</span>
                <span className="parent">
                  {relativeLabel(hit.isDir ? hit.path : hit.parent, graphTab?.rootPath ?? '') || '.'} ·{' '}
                  {formatRelative(hit.modified)}
                </span>
              </span>
              <Icon name="arrowRight" size={13} className="go" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
