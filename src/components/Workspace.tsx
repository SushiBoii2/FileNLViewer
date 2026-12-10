import { useApp } from '../store/useStore';
import { baseName } from '../utils/path';
import { TabStrip } from './TabStrip';
import { GraphView } from './GraphView';
import { EditorView } from '../editor/EditorView';
import { ImageViewer } from '../viewers/ImageViewer';
import { VideoPlayer } from '../viewers/VideoPlayer';
import { AudioPlayer } from '../viewers/AudioPlayer';
import { Icon } from './Icon';

export function Workspace() {
  const state = useApp();
  const active = state.tabs.find((tab) => tab.id === state.activeTabId) ?? null;

  return (
    <main className="workspace">
      <TabStrip />
      <div className="workspace-main">
        {!active && (
          <div className="empty-tab">
            <Icon name="graph" size={16} /> No open views
          </div>
        )}
        {active?.type === 'graph' && <GraphView tab={active} />}
        {active?.type === 'editor' && <EditorView tab={active} />}
        {active?.type === 'preview' && active.kind === 'image' && <ImageViewer tab={active} />}
        {active?.type === 'preview' && active.kind === 'video' && <VideoPlayer tab={active} />}
        {active?.type === 'preview' && active.kind === 'audio' && <AudioPlayer tab={active} />}
        {active?.type === 'preview' &&
          active.kind !== 'image' &&
          active.kind !== 'video' &&
          active.kind !== 'audio' && (
            <div className="empty-tab">
              <Icon name="file" size={16} /> {active.name || baseName(active.path)} has no built-in viewer.
            </div>
          )}
      </div>
    </main>
  );
}
