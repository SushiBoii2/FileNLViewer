import { useEffect, useRef, useState } from 'react';
import { store } from './store/store';
import { useApp } from './store/useStore';
import { activeGraphTab } from './store/selectors';
import { Toolbar } from './components/Toolbar';
import { Sidebar } from './components/Sidebar';
import { Workspace } from './components/Workspace';
import { Inspector } from './components/Inspector';
import { StatusBar } from './components/StatusBar';
import { ContextMenu } from './components/ContextMenu';
import { ModalHost } from './components/ModalHost';
import { Toasts } from './components/Toasts';
import { Icon } from './components/Icon';
import { previewRequested } from './backend';
import { useShortcuts } from './hooks/useShortcuts';
import { copyText } from './utils/clipboard';

export function App() {
  const state = useApp();
  useShortcuts();

  useEffect(() => {
    if (state.phase === 'boot') void store.boot();
  }, [state.phase]);

  return (
    <>
      {state.phase === 'boot' && <BootScreen />}
      {state.phase === 'unsupported' && <LandingScreen />}
      {state.phase === 'error' && <FatalScreen message={state.bootError ?? 'Unknown error'} />}
      {state.phase === 'ready' && <Shell />}
    </>
  );
}

function Shell() {
  const state = useApp();
  const graph = activeGraphTab(state);
  const active = state.tabs.find((tab) => tab.id === state.activeTabId);
  const showInspector = state.inspectorOpen && !!graph && (!active || active.type === 'graph');
  const [dragging, setDragging] = useState(false);

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = state.inspectorWidth;
    setDragging(true);
    document.body.style.cursor = 'col-resize';
    const onMove = (moveEvent: PointerEvent) => {
      store.setInspector(startWidth + (startX - moveEvent.clientX));
    };
    const onUp = () => {
      setDragging(false);
      document.body.style.cursor = '';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="app">
      <Toolbar />
      <div className="app-body">
        {state.sidebarOpen && <Sidebar />}
        <Workspace />
        {showInspector && (
          <>
            <div
              className={`resizer ${dragging ? 'dragging' : ''}`}
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize inspector"
              onPointerDown={startResize}
              onDoubleClick={() => store.setInspector(320)}
            />
            <Inspector />
          </>
        )}
      </div>
      <StatusBar />
      <ContextMenu />
      <ModalHost />
      <Toasts />
    </div>
  );
}

function BootScreen() {
  return (
    <div className="boot-screen">
      <div className="boot-mark">
        <Icon name="graph" size={26} />
      </div>
      <div className="boot-title">Graph Explorer</div>
      <div className="boot-bar" />
    </div>
  );
}

function FatalScreen({ message }: { message: string }) {
  return (
    <div className="fatal">
      <div className="fatal-card">
        <h2>Graph Explorer could not start</h2>
        <p>{message}</p>
        <div className="graph-message-actions" style={{ justifyContent: 'flex-start' }}>
          <button className="btn primary" onClick={() => store.retryBoot()}>
            Try again
          </button>
          <button className="btn" onClick={() => void copyText(message)}>
            Copy details
          </button>
        </div>
      </div>
    </div>
  );
}

function LandingScreen() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  const runCommand = 'npm install\nnpm run tauri dev';

  return (
    <div className="landing">
      <div className="landing-inner">
        <div className="landing-kicker">Graph Explorer · Windows desktop</div>
        <h1>Your files, connected.</h1>
        <p>
          A desktop file explorer where every folder and file is a node. This build runs inside a Tauri shell with
          full access to your disk. The browser cannot open local files, so it shows this screen instead.
        </p>
        <div className="landing-graph" aria-hidden="true">
          <div className="landing-edges">
            <i />
            <i />
            <i />
          </div>
          <div style={{ display: 'flex', gap: 54, alignItems: 'center' }}>
            <span className="landing-node">
              <Icon name="folder" size={12} /> Documents
            </span>
            <span className="landing-node active">
              <Icon name="code" size={12} /> Projects
            </span>
            <span className="landing-node">
              <Icon name="image" size={12} /> Pictures
            </span>
          </div>
        </div>
        <div className="landing-buttons">
          <button
            className="btn primary"
            onClick={() => {
              const url = new URL(window.location.href);
              url.searchParams.set('demo', '1');
              window.location.href = url.toString();
            }}
          >
            <Icon name="graph" size={14} /> Open sample workspace
          </button>
          <button
            className="btn"
            onClick={async () => {
              const ok = await copyText(runCommand);
              setCopied(ok);
              if (timer.current) window.clearTimeout(timer.current);
              timer.current = window.setTimeout(() => setCopied(false), 2200);
            }}
          >
            <Icon name={copied ? 'check' : 'terminal'} size={14} /> {copied ? 'Command copied' : 'Copy run command'}
          </button>
        </div>
        <div className="landing-code">
          <span># from the project folder</span>
          {'\n'}npm install{'\n'}npm run tauri dev
        </div>
        <p className="landing-note">
          The sample workspace uses in-memory demo files and is labelled in the status bar. The desktop build never
          uses demo data: every read, write and delete goes to the real filesystem through Rust.
          {previewRequested() ? '' : ''}
        </p>
      </div>
    </div>
  );
}
