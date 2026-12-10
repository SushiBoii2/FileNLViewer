import { useEffect, useRef } from 'react';
import { store } from '../store/store';
import { useApp } from '../store/useStore';
import { KindIcon, Icon } from './Icon';
import { baseName } from '../utils/path';

export function TabStrip() {
  const state = useApp();
  const stripRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [state.activeTabId, state.tabs.length]);

  return (
    <div className="tabstrip" ref={stripRef} role="tablist" aria-label="Open views">
      {state.tabs.map((tab) => {
        const isActive = tab.id === state.activeTabId;
        return (
          <div
            key={tab.id}
            ref={isActive ? activeRef : undefined}
            className={`tab ${isActive ? 'active' : ''}`}
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            title={tab.type === 'graph' ? tab.rootPath : tab.path}
            onClick={() => store.activateTab(tab.id)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                store.activateTab(tab.id);
              }
            }}
            onAuxClick={(event) => {
              if (event.button === 1) {
                event.preventDefault();
                store.closeTab(tab.id);
              }
            }}
          >
            <span className="tab-icon">
              {tab.type === 'graph' ? (
                <Icon name="graph" size={13} />
              ) : (
                <KindIcon kind={tab.type === 'editor' ? 'code' : tab.kind} size={13} />
              )}
            </span>
            <span className="tab-label">{tab.type === 'graph' ? tab.title || baseName(tab.rootPath) : tab.name}</span>
            {tab.type === 'editor' && tab.dirty && <span className="tab-dirty" title="Unsaved changes" />}
            <button
              className="tab-close"
              aria-label={`Close ${tab.type === 'graph' ? tab.title : tab.name}`}
              title="Close tab"
              onClick={(event) => {
                event.stopPropagation();
                store.closeTab(tab.id);
              }}
            >
              <Icon name="x" size={12} />
            </button>
          </div>
        );
      })}
      <button
        className="tabstrip-add"
        title="New graph tab (Ctrl+T)"
        aria-label="New graph tab"
        onClick={() => {
          const path = state.info?.home;
          if (path) void store.openGraphTab(path);
        }}
      >
        <Icon name="plus" size={14} />
      </button>
    </div>
  );
}
