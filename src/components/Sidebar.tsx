import { store } from '../store/store';
import { useApp } from '../store/useStore';
import { activeGraphTab } from '../store/selectors';
import type { IconName } from './Icon';
import { BrandMark, Icon } from './Icon';
import { baseName, samePath } from '../utils/path';
import { formatRelative } from '../utils/format';

const QUICK_ICONS: Record<string, IconName> = {
  home: 'home',
  desktop: 'desktop',
  document: 'document',
  download: 'download',
  image: 'image',
  audio: 'audio',
  video: 'video',
};

export function Sidebar() {
  const state = useApp();
  const graph = activeGraphTab(state);
  const graphTabs = state.tabs.filter((tab) => tab.type === 'graph');

  const go = (path: string) => {
    if (graph) {
      if (state.activeTabId !== graph.id) store.activateTab(graph.id);
      void store.navigate(graph.id, path);
    } else {
      void store.openGraphTab(path);
    }
  };

  const bookmarkCurrent = () => {
    const path = graph?.rootPath ?? state.info?.home;
    if (!path) return;
    store.openModal({ kind: 'bookmark', path, name: baseName(path) });
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <BrandMark />
        <div>
          <div className="brand-name">Graph Explorer</div>
          <div className="brand-sub">Files as a graph</div>
        </div>
      </div>

      <div className="sidebar-scroll">
        <section className="side-section">
          <div className="side-label">Drives</div>
          {state.drives.map((drive) => (
            <button
              key={drive.path}
              className="side-row drive"
              title={drive.path}
              onClick={() => void store.openDrive(drive)}
            >
              <span className="side-icon">
                <Icon name="drive" size={15} />
              </span>
              <span className="side-text">
                <span className="side-name">{drive.name || drive.path}</span>
                <span className="side-sub">{drive.path}</span>
              </span>
            </button>
          ))}
          {state.drives.length === 0 && <div className="side-empty">No drives detected.</div>}
        </section>

        <section className="side-section">
          <div className="side-label">
            Quick access
            <button className="label-action" title="Add a folder location" aria-label="Add location" onClick={() => void store.addLocation()}>
              <Icon name="plus" size={13} />
            </button>
          </div>
          {state.quick.map((location) => (
            <button
              key={location.path}
              className="side-row"
              title={location.path}
              onClick={() => go(location.path)}
            >
              <span className="side-icon">
                <Icon name={QUICK_ICONS[location.icon] ?? 'folder'} size={15} />
              </span>
              <span className="side-text">
                <span className="side-name">{location.name}</span>
              </span>
            </button>
          ))}
          <button className="side-add" onClick={() => void store.addLocation()}>
            <Icon name="plus" size={13} /> Add location
          </button>
        </section>

        <section className="side-section">
          <div className="side-label">
            Bookmarks
            <span className="count">{state.bookmarks.length}</span>
            <button className="label-action" title="Bookmark current folder" aria-label="Bookmark current folder" onClick={bookmarkCurrent}>
              <Icon name="plus" size={13} />
            </button>
          </div>
          {state.bookmarks.map((bookmark) => (
            <button
              key={bookmark.id}
              className={`side-row ${graph && samePath(graph.rootPath, bookmark.path) ? 'active' : ''}`}
              title={`${bookmark.path}${bookmark.arrangement ? '\nOpens with its saved graph arrangement' : ''}`}
              onClick={() => void store.openBookmark(bookmark)}
            >
              <span className="side-icon">
                <Icon name="star" size={14} style={{ fill: 'currentColor' }} />
              </span>
              <span className="side-text">
                <span className="side-name">{bookmark.name}</span>
                <span className="side-sub">{bookmark.arrangement ? 'with layout' : bookmark.path}</span>
              </span>
              <span
                className="side-trail"
                role="button"
                tabIndex={0}
                aria-label={`Remove bookmark ${bookmark.name}`}
                onClick={(event) => {
                  event.stopPropagation();
                  store.removeBookmark(bookmark.id);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.stopPropagation();
                    store.removeBookmark(bookmark.id);
                  }
                }}
              >
                <Icon name="x" size={11} />
              </span>
            </button>
          ))}
          {state.bookmarks.length === 0 && <div className="side-empty">Star a folder to keep its layout.</div>}
        </section>

        <section className="side-section">
          <div className="side-label">Recent</div>
          {state.recents.slice(0, 7).map((recent) => (
            <button
              key={recent.path}
              className={`side-row ${graph && samePath(graph.rootPath, recent.path) ? 'active' : ''}`}
              title={recent.path}
              onClick={() => go(recent.path)}
            >
              <span className="side-icon">
                <Icon name="folder" size={15} />
              </span>
              <span className="side-text">
                <span className="side-name">{recent.name}</span>
                <span className="side-sub">{formatRelative(recent.at)}</span>
              </span>
            </button>
          ))}
          {state.recents.length === 0 && <div className="side-empty">Folders you open appear here.</div>}
        </section>

        <section className="side-section">
          <div className="side-label">
            Graph tabs
            <span className="count">{graphTabs.length}</span>
            <button
              className="label-action"
              title="New graph tab"
              aria-label="New graph tab"
              onClick={() => {
                const path = graph?.rootPath ?? state.info?.home;
                if (path) void store.openGraphTab(path);
              }}
            >
              <Icon name="plus" size={13} />
            </button>
          </div>
          {graphTabs.map((tab) => (
            <button
              key={tab.id}
              className={`side-row ${state.activeTabId === tab.id ? 'active' : ''}`}
              title={tab.rootPath}
              onClick={() => store.activateTab(tab.id)}
            >
              <span className="side-icon">
                <Icon name="graph" size={14} />
              </span>
              <span className="side-text">
                <span className="side-name">{tab.title}</span>
                <span className="side-sub">{tab.rootPath}</span>
              </span>
              <span
                className="side-trail"
                role="button"
                tabIndex={0}
                aria-label={`Close tab ${tab.title}`}
                onClick={(event) => {
                  event.stopPropagation();
                  store.closeTab(tab.id);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.stopPropagation();
                    store.closeTab(tab.id);
                  }
                }}
              >
                <Icon name="x" size={11} />
              </span>
            </button>
          ))}
        </section>
      </div>

      <div className="side-footer">
        <span className={`mode-pill ${state.backendMode === 'preview' ? 'preview' : ''}`}>
          <span className="dot" /> {state.backendMode === 'preview' ? 'Preview data' : 'Desktop'}
        </span>
        <button
          className="icon-btn small"
          style={{ marginLeft: 'auto' }}
          title="Keyboard shortcuts"
          aria-label="Keyboard shortcuts"
          onClick={() => store.openModal({ kind: 'help' })}
        >
          <Icon name="keyboard" size={13} />
        </button>
      </div>
    </aside>
  );
}
