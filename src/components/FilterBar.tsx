import { useEffect, useMemo, useRef, useState } from 'react';
import { store } from '../store/store';
import { useApp } from '../store/useStore';
import { activeGraphTab } from '../store/selectors';
import { emptyView } from '../store/persistence';
import { buildGraph, graphInputFor } from '../graph/model';
import { defaultFilter, filterIsActive, quickFilterLabel } from '../utils/fileTypes';
import { isWithin, relativeLabel } from '../utils/path';
import type { QuickFilter } from '../types';
import { Icon } from './Icon';

const QUICK_FILTERS: QuickFilter[] = ['all', 'folders', 'documents', 'code', 'images', 'video', 'audio', 'archives'];

export function FilterBar() {
  const state = useApp();
  const tab = activeGraphTab(state);
  const [open, setOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);
  const view = tab ? state.views[tab.rootPath] ?? emptyView() : null;
  const graph = useMemo(() => {
    if (!tab || !view) return null;
    return buildGraph(graphInputFor(state, tab, view, state.search));
  }, [tab, view, state]);
  const filter = tab?.filter ?? defaultFilter();
  const active = filterIsActive(filter);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (popRef.current && !popRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const visibleNodes = graph?.nodes.length ?? 0;
  const totalNodes = graph?.nodes.filter((node) => !node.context).length ?? 0;
  const folderOptions = useMemo(() => {
    if (!tab) return [];
    const paths = new Set<string>([tab.rootPath]);
    for (const [path, listing] of Object.entries(state.listings)) {
      if (isWithin(path, tab.rootPath)) paths.add(path);
      for (const entry of listing.entries) {
        if (entry.isDir && isWithin(entry.path, tab.rootPath)) paths.add(entry.path);
      }
    }
    return [...paths].sort((a, b) => a.localeCompare(b));
  }, [state.listings, tab]);

  return (
    <div className="filterbar">
      <div className="chips" role="toolbar" aria-label="Quick filters">
        {QUICK_FILTERS.map((quick) => (
          <button
            key={quick}
            className={`chip ${filter.quick === quick ? 'active' : ''}`}
            onClick={() => store.setFilter({ quick })}
            title={quick === 'all' ? 'Show every file type' : `Show ${quickFilterLabel(quick).toLowerCase()}`}
          >
            {quick === 'all' ? <Icon name="list" size={11} /> : null}
            {quickFilterLabel(quick)}
          </button>
        ))}
      </div>

      <div className="filterbar-right" ref={popRef}>
        <span className="node-count">
          {active ? `${visibleNodes} of ${totalNodes}` : `${visibleNodes}`} nodes
        </span>
        <button
          className={`filter-btn ${active || open ? 'active' : ''}`}
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          title="Advanced filters"
        >
          <Icon name="sliders" size={12} />
          Filters
          {active && <span className="dot" />}
        </button>
        {active && (
          <button className="filter-btn" onClick={() => store.resetFilter()} title="Clear filters">
            <Icon name="x" size={12} />
          </button>
        )}

        {open && (
          <div className="popover wide" style={{ right: 0 }}>
            <div className="popover-title">Folder</div>
            <div className="field">
              <select
                className="select-input"
                value={filter.folder}
                onChange={(event) => {
                  const folder = event.target.value;
                  store.setFilter({ folder });
                  if (folder) void store.expandFolder(folder);
                }}
              >
                <option value="">Every folder</option>
                {folderOptions.map((path) => (
                  <option key={path} value={path}>
                    {relativeLabel(path, tab?.rootPath ?? '') || path}
                  </option>
                ))}
              </select>
            </div>
            <div className="popover-title">Filename</div>
            <div className="field">
              <input
                className="text-input"
                value={filter.name}
                placeholder="Contains…"
                onChange={(event) => store.setFilter({ name: event.target.value })}
              />
            </div>
            <div className="popover-title">Extensions</div>
            <div className="field">
              <input
                className="text-input"
                value={filter.extensions}
                placeholder="e.g. ts, tsx, css"
                onChange={(event) => store.setFilter({ extensions: event.target.value })}
              />
              <label>Comma separated. The dot is optional.</label>
            </div>
            <div className="field-row">
              <div className="field" style={{ flex: 1 }}>
                <label>Modified</label>
                <select
                  className="select-input"
                  value={filter.modifiedWithin}
                  onChange={(event) =>
                    store.setFilter({ modifiedWithin: event.target.value as typeof filter.modifiedWithin })
                  }
                >
                  <option value="any">Any time</option>
                  <option value="day">Past 24 hours</option>
                  <option value="week">Past week</option>
                  <option value="month">Past month</option>
                  <option value="year">Past year</option>
                </select>
              </div>
              <div className="field" style={{ flex: 1 }}>
                <label>Min size (KB)</label>
                <input
                  className="text-input"
                  type="number"
                  min={0}
                  value={filter.minSizeKb ?? ''}
                  placeholder="Any"
                  onChange={(event) =>
                    store.setFilter({ minSizeKb: event.target.value === '' ? null : Number(event.target.value) })
                  }
                />
              </div>
              <div className="field" style={{ flex: 1 }}>
                <label>Max size (KB)</label>
                <input
                  className="text-input"
                  type="number"
                  min={0}
                  value={filter.maxSizeKb ?? ''}
                  placeholder="Any"
                  onChange={(event) =>
                    store.setFilter({ maxSizeKb: event.target.value === '' ? null : Number(event.target.value) })
                  }
                />
              </div>
            </div>
            <div className="menu-sep" />
            <button
              className="menu-row"
              onClick={() => {
                store.resetFilter();
                setOpen(false);
              }}
            >
              <Icon name="refresh" size={14} /> Reset filters
            </button>
            <p style={{ margin: '8px 4px 2px', fontSize: 10, color: 'var(--faint)', lineHeight: 1.5 }}>
              Filters only change what the graph shows. Files on disk are never modified.
            </p>
          </div>
        )}
      </div>
      {tab?.isolated && (
        <button className="filter-btn" onClick={() => store.clearIsolation()} title="Stop isolating this node">
          <Icon name="fit" size={12} /> Isolated
          <span className="dot" />
        </button>
      )}
    </div>
  );
}
