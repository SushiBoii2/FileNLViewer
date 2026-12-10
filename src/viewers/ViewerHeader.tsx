import type { ReactNode } from 'react';
import type { PreviewTab } from '../types';
import { store } from '../store/store';
import { Icon, KindIcon } from '../components/Icon';

export function ViewerHeader({ tab, children }: { tab: PreviewTab; children?: ReactNode }) {
  return (
    <div className="file-view-head">
      <span className="file-icon-badge">
        <KindIcon kind={tab.kind} size={14} />
      </span>
      <div className="file-title-block">
        <div className="file-title">
          <span className="name">{tab.name}</span>
        </div>
        <div className="file-path" title={tab.path}>
          {tab.path}
        </div>
      </div>
      <div className="file-actions">
        {children}
        <span className="divider" />
        <button
          className="icon-btn"
          title="Open with default app"
          aria-label="Open with default app"
          onClick={() => void store.openExternal(tab.path)}
        >
          <Icon name="external" size={15} />
        </button>
        <button
          className="icon-btn"
          title="Close viewer"
          aria-label="Close viewer"
          onClick={() => store.closeTab(tab.id)}
        >
          <Icon name="x" size={14} />
        </button>
      </div>
    </div>
  );
}
