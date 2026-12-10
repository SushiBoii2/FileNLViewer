import { useEffect, useRef, useState } from 'react';
import { store } from '../store/store';
import { useApp } from '../store/useStore';
import { activeGraphTab } from '../store/selectors';
import { emptyView } from '../store/persistence';
import type { SortMode } from '../types';
import { formatDate } from '../utils/format';
import { Icon } from './Icon';

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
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

  return { open, setOpen, ref };
}

export function LayoutMenu() {
  const state = useApp();
  const pop = usePopover();
  const tab = activeGraphTab(state);
  const view = tab ? state.views[tab.rootPath] ?? emptyView() : null;
  const snapshots = tab ? state.layoutSnapshots[tab.rootPath] ?? [] : [];
  const sort: SortMode = tab?.sort ?? 'name';

  return (
    <div className="menu-anchor" ref={pop.ref}>
      <button
        className={`icon-btn ${pop.open ? 'is-active' : ''}`}
        title="Graph layout"
        aria-label="Graph layout"
        aria-expanded={pop.open}
        onClick={() => pop.setOpen(!pop.open)}
      >
        <Icon name="layout" />
      </button>
      {pop.open && (
        <div className="popover">
          <div className="popover-title">Sort nodes</div>
          <div className="segmented" style={{ marginBottom: 12 }}>
            {(['name', 'size', 'modified', 'kind'] as SortMode[]).map((mode) => (
              <button
                key={mode}
                className={sort === mode ? 'active' : ''}
                onClick={() => store.setSort(mode)}
              >
                {mode === 'modified' ? 'Date' : mode[0].toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>

          <div className="popover-title">Arrangement</div>
          <button className="menu-row" onClick={() => store.resetLayout()}>
            <Icon name="layout" size={14} />
            Auto arrange
            <span className="menu-hint">clears manual positions</span>
          </button>
          <button
            className="menu-row"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('graph-explorer:fit'));
              pop.setOpen(false);
            }}
          >
            <Icon name="fit" size={14} />
            Zoom to fit
            <span className="menu-hint">0</span>
          </button>
          <div className="menu-row" style={{ cursor: 'default' }}>
            <Icon name="grid" size={14} />
            Spacing
            <div className="segmented" style={{ marginLeft: 'auto', width: 132 }}>
              <button
                className={state.settings.spacing === 'compact' ? 'active' : ''}
                onClick={() => store.updateSettings({ spacing: 'compact' })}
              >
                Compact
              </button>
              <button
                className={state.settings.spacing === 'comfortable' ? 'active' : ''}
                onClick={() => store.updateSettings({ spacing: 'comfortable' })}
              >
                Comfortable
              </button>
            </div>
          </div>
          <div className="menu-row" style={{ cursor: 'default' }}>
            <Icon name="grid" size={14} />
            Snap to grid
            <button
              className={`toggle ${state.settings.snapToGrid ? 'on' : ''}`}
              style={{ marginLeft: 'auto' }}
              role="switch"
              aria-checked={state.settings.snapToGrid}
              onClick={() => store.updateSettings({ snapToGrid: !state.settings.snapToGrid })}
            />
          </div>
          {state.settings.snapToGrid && (
            <div className="field" style={{ padding: '4px 7px 0', marginBottom: 2 }}>
              <label>Grid size</label>
              <select
                className="select-input"
                value={state.settings.gridSize}
                onChange={(event) => store.updateSettings({ gridSize: Number(event.target.value) })}
              >
                <option value={10}>10 px</option>
                <option value={20}>20 px</option>
                <option value={40}>40 px</option>
              </select>
            </div>
          )}
          <div className="menu-sep" />
          <button
            className="menu-row"
            disabled={!tab}
            onClick={() => {
              store.openModal({ kind: 'layoutName', rootPath: tab?.rootPath ?? '' });
              pop.setOpen(false);
            }}
          >
            <Icon name="save" size={14} />
            Save this arrangement…
          </button>
          <button
            className="menu-row"
            onClick={() => {
              void store.expandAllVisible();
              pop.setOpen(false);
            }}
          >
            <Icon name="expand" size={14} />
            Expand all
          </button>
          <button
            className="menu-row"
            onClick={() => {
              store.collapseAll();
              pop.setOpen(false);
            }}
          >
            <Icon name="collapse" size={14} />
            Collapse all
            <span className="menu-hint">Esc</span>
          </button>

          {snapshots.length > 0 && (
            <>
              <div className="menu-sep" />
              <div className="menu-heading">Saved layouts</div>
              {snapshots.map((snapshot) => (
                <div key={snapshot.id} className="menu-row" style={{ paddingRight: 4 }}>
                  <button
                    style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}
                    onClick={() => store.applyLayoutSnapshot(snapshot.id)}
                    title={`Restore ${formatDate(snapshot.at)}`}
                  >
                    <Icon name="graph" size={14} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {snapshot.name}
                    </span>
                  </button>
                  <button
                    className="icon-btn small"
                    title="Delete saved layout"
                    aria-label={`Delete layout ${snapshot.name}`}
                    onClick={() => store.deleteLayoutSnapshot(snapshot.id)}
                  >
                    <Icon name="x" size={12} />
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function SettingsMenu() {
  const state = useApp();
  const pop = usePopover();
  const settings = state.settings;
  const editorCount = state.tabs.filter((tab) => tab.type === 'editor').length;

  return (
    <div className="menu-anchor" ref={pop.ref}>
      <button
        className={`icon-btn ${pop.open ? 'is-active' : ''}`}
        title="Settings"
        aria-label="Settings"
        aria-expanded={pop.open}
        onClick={() => pop.setOpen(!pop.open)}
      >
        <Icon name="settings" />
      </button>
      {pop.open && (
        <div className="popover">
          <div className="popover-title">Appearance</div>
          <SettingToggle
            icon="grid"
            label="Animate layout changes"
            value={settings.animate}
            onChange={(value) => store.updateSettings({ animate: value })}
          />
          <SettingToggle
            icon="image"
            label="Image thumbnails on nodes"
            value={settings.thumbnails}
            onChange={(value) => store.updateSettings({ thumbnails: value })}
          />
          <SettingToggle
            icon="map"
            label="Show minimap"
            value={settings.minimap}
            onChange={(value) => store.updateSettings({ minimap: value })}
          />
          <div className="menu-sep" />
          <div className="popover-title">Filesystem</div>
          <SettingToggle
            icon="eye"
            label="Show hidden files"
            value={settings.showHidden}
            onChange={(value) => store.updateSettings({ showHidden: value })}
          />
          <div className="menu-sep" />
          <div className="popover-title">Editor</div>
          <SettingToggle
            icon="wrap"
            label="Word wrap"
            value={settings.wordWrap}
            onChange={(value) => store.updateSettings({ wordWrap: value })}
          />
          <button
            className="menu-row"
            disabled={editorCount === 0}
            onClick={() => {
              void store.closeAllEditors();
              pop.setOpen(false);
            }}
          >
            <Icon name="file" size={14} />
            Close all editor tabs
            <span className="menu-hint">{editorCount}</span>
          </button>
          <div className="menu-sep" />
          <button
            className="menu-row"
            onClick={() => {
              store.openModal({ kind: 'help' });
              pop.setOpen(false);
            }}
          >
            <Icon name="keyboard" size={14} />
            Keyboard shortcuts
            <span className="menu-hint">?</span>
          </button>
          <button className="menu-row" onClick={() => store.clearRecents()}>
            <Icon name="refresh" size={14} />
            Clear recent folders
          </button>
          <div className="menu-sep" />
          <div className="menu-row" style={{ cursor: 'default', color: 'var(--faint)', fontSize: 10.5 }}>
            <Icon name="graph" size={13} />
            Graph Explorer {state.info?.version ?? '1.0.0'}
            <span className="menu-hint">{state.backendMode === 'preview' ? 'preview' : 'desktop'}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function SettingToggle({
  icon,
  label,
  value,
  onChange,
}: {
  icon: 'grid' | 'image' | 'map' | 'eye' | 'wrap';
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button className="menu-row" role="switch" aria-checked={value} onClick={() => onChange(!value)}>
      <Icon name={icon} size={14} />
      {label}
      <span className={`toggle ${value ? 'on' : ''}`} style={{ marginLeft: 'auto' }} />
    </button>
  );
}
