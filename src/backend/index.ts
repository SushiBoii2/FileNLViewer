import type { Backend } from './api';
import { isDesktop, tauriBackend } from './api';
import { DemoFs } from './demo';

let active: Backend | null = null;
let demoFs: DemoFs | null = null;

export function previewRequested(): boolean {
  if (typeof window === 'undefined') return false;
  const flag = (window as unknown as { __GRAPH_EXPLORER_DEMO__?: boolean }).__GRAPH_EXPLORER_DEMO__;
  if (flag) return true;
  return new URLSearchParams(window.location.search).has('demo');
}

/** Create the only filesystem backend this session will use. */
export function getBackend(): Backend {
  if (active) return active;
  if (isDesktop()) {
    active = tauriBackend;
    return active;
  }
  if (previewRequested()) {
    demoFs = new DemoFs();
    const fs = demoFs;
    active = {
      mode: 'preview',
      info: () => fs.info(),
      drives: () => fs.drives(),
      quickLocations: () => fs.quickLocations(),
      authorize: (path) => fs.authorize(path),
      listDir: (path, includeHidden) => fs.listDir(path, includeHidden),
      readText: (path) => fs.readText(path),
      writeText: (path, content) => fs.writeText(path, content),
      createFolder: (dir, name) => fs.createFolder(dir, name),
      createFile: (dir, name, content) => fs.createFile(dir, name, content),
      rename: (path, name) => fs.rename(path, name),
      duplicate: (path) => fs.duplicate(path),
      copy: (src, destDir) => fs.copy(src, destDir),
      move: (src, destDir) => fs.move(src, destDir),
      remove: (paths, permanent) => fs.remove(paths, permanent),
      openExternal: (path) => fs.openExternal(),
      reveal: (path) => fs.reveal(),
      search: (root, query, limit) => fs.search(root, query, limit),
      thumbnail: (path) => fs.thumbnail(path),
      mediaUrl: (path) => fs.mediaUrl(path),
      setWatched: () => fs.setWatched(),
      onFsChange: (handler) => fs.onFsChange(handler),
      pickFolder: () => fs.pickFolder(),
    };
    return active;
  }
  active = tauriBackend;
  return active;
}

export function backendMode(): 'desktop' | 'preview' | 'unavailable' {
  if (isDesktop()) return 'desktop';
  if (previewRequested()) return 'preview';
  return 'unavailable';
}
