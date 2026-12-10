import type { FsEntry } from '../types';
import { classify } from '../utils/fileTypes';
import { baseName, extensionOf, joinPath, parentOf } from '../utils/path';

interface VirtualNode {
  path: string;
  name: string;
  isDir: boolean;
  created: number;
  modified: number;
  content?: string;
  /** URL (bundled asset or blob) for image, audio and video nodes. */
  media?: string;
  /** Explicit size for binary demo files. */
  size?: number;
  hidden?: boolean;
}

/**
 * Sample filesystem used only by the browser preview (`?demo`). The desktop
 * build always talks to real files through Rust. Keeping the sample data
 * behind this boundary means no mock logic can leak into real operations.
 */
export class DemoFs {
  readonly sep = '\\';
  readonly home = 'C:\\Users\\Alex';
  private nodes = new Map<string, VirtualNode>();
  private listeners = new Set<(event: { dirs: string[] }) => void>();
  private audioUrl: string | null = null;

  constructor() {
    this.build();
  }

  private build(): void {
    const now = Date.now();
    const add = (path: string, node: Partial<VirtualNode> & { isDir: boolean; name: string }) => {
      const parent = parentOf(path);
      if (parent && !this.nodes.has(parent)) {
        this.nodes.set(parent, {
          path: parent,
          name: baseName(parent),
          isDir: true,
          created: now - 86_400_000 * 40,
          modified: now - 3_600_000,
        });
      }
      this.nodes.set(path, {
        created: now - 86_400_000 * 30,
        modified: now - 3_600_000,
        ...node,
        path,
      });
    };

    add('C:\\', { name: 'Local Disk (C:)', isDir: true });
    add('D:\\', { name: 'Archive (D:)', isDir: true });
    add('C:\\Users', { name: 'Users', isDir: true });
    add(this.home, { name: 'Alex', isDir: true });
    add(`${this.home}\\Desktop`, { name: 'Desktop', isDir: true });
    add(`${this.home}\\Documents`, { name: 'Documents', isDir: true });
    add(`${this.home}\\Downloads`, { name: 'Downloads', isDir: true });
    add(`${this.home}\\Pictures`, { name: 'Pictures', isDir: true });
    add(`${this.home}\\Music`, { name: 'Music', isDir: true });
    add(`${this.home}\\Videos`, { name: 'Videos', isDir: true });
    add(`${this.home}\\Documents\\Projects`, { name: 'Projects', isDir: true });
    add(`${this.home}\\Documents\\Projects\\Graph Explorer`, { name: 'Graph Explorer', isDir: true });
    add(`${this.home}\\Documents\\Projects\\Graph Explorer\\src`, { name: 'src', isDir: true });
    add(`${this.home}\\Documents\\Projects\\Graph Explorer\\src\\graph`, { name: 'graph', isDir: true });
    add(`${this.home}\\Documents\\Projects\\Graph Explorer\\src-tauri`, { name: 'src-tauri', isDir: true });
    add(`${this.home}\\Documents\\Design`, { name: 'Design', isDir: true });
    add(`${this.home}\\Documents\\Archive`, { name: 'Archive', isDir: true });
    add(`${this.home}\\Pictures\\Screenshots`, { name: 'Screenshots', isDir: true });
    add(`${this.home}\\Pictures\\Camera`, { name: 'Camera', isDir: true });
    add(`${this.home}\\.config`, { name: '.config', isDir: true, hidden: true });
    add(`${this.home}\\.config\\graph-explorer`, { name: 'graph-explorer', isDir: true, hidden: true });
    add('D:\\Backups', { name: 'Backups', isDir: true });
    add('D:\\Archive', { name: 'Archive', isDir: true });

    const text = (path: string, content: string, daysAgo = 2) => {
      add(path, {
        name: baseName(path),
        isDir: false,
        content,
        size: new TextEncoder().encode(content).length,
        modified: now - daysAgo * 86_400_000 - 5_400_000,
      });
    };

    text(
      `${this.home}\\Documents\\Projects\\Graph Explorer\\README.md`,
      `# Graph Explorer\n\nA node-based file explorer for Windows.\n\n## Highlights\n\n- Canvas graph with thousands of nodes\n- Real filesystem operations\n- Monaco editor, image, audio and video viewers\n- Persistent layouts, bookmarks and tabs\n\n## Run the desktop app\n\n\`\`\`bash\nnpm install\nnpm run tauri dev\n\`\`\`\n\n## Preview the interface\n\nThe browser preview at \`?demo\` uses sample data only. The desktop build\nalways operates on real files.\n`,
      1,
    );
    text(
      `${this.home}\\Documents\\Projects\\Graph Explorer\\src\\App.tsx`,
      `import { Toolbar } from './components/Toolbar';\nimport { Sidebar } from './components/Sidebar';\nimport { GraphCanvas } from './graph/GraphCanvas';\nimport { Inspector } from './components/Inspector';\nimport { useStore } from './store/store';\n\nexport function App() {\n  const phase = useStore((s) => s.phase);\n\n  if (phase === 'boot') return <BootScreen />;\n\n  return (\n    <div className="app-shell">\n      <Toolbar />\n      <div className="app-body">\n        <Sidebar />\n        <main className="workspace">\n          <GraphCanvas />\n        </main>\n        <Inspector />\n      </div>\n    </div>\n  );\n}\n\nfunction BootScreen() {\n  return <div className="boot">Opening filesystem…</div>;\n}\n`,
      0,
    );
    text(
      `${this.home}\\Documents\\Projects\\Graph Explorer\\src\\graph\\layout.ts`,
      `import type { GNode } from './model';\n\nconst COLUMN_WIDTH = 272;\nconst NODE_HEIGHT = 46;\n\n/** Tidy left-to-right tree layout. Leaves stack, parents centre on children. */\nexport function layoutGraph(nodes: GNode[], gapY = 16) {\n  const children = new Map<string, GNode[]>();\n  const byPath = new Map(nodes.map((n) => [n.path, n]));\n\n  for (const node of nodes) {\n    if (!node.parentPath) continue;\n    const list = children.get(node.parentPath) ?? [];\n    list.push(node);\n    children.set(node.parentPath, list);\n  }\n\n  let cursor = 0;\n  const place = (node: GNode, depth: number) => {\n    const kids = children.get(node.path) ?? [];\n    if (kids.length === 0) {\n      node.y = cursor;\n      cursor += NODE_HEIGHT + gapY;\n    } else {\n      for (const kid of kids) place(kid, depth + 1);\n      node.y = (kids[0].y + kids[kids.length - 1].y) / 2;\n    }\n    node.x = depth * COLUMN_WIDTH;\n    node.depth = depth;\n  };\n\n  const roots = nodes.filter((n) => !n.parentPath || !byPath.has(n.parentPath));\n  for (const root of roots) place(root, 0);\n  return nodes;\n}\n`,
      3,
    );
    text(
      `${this.home}\\Documents\\Projects\\Graph Explorer\\src\\styles.css`,
      `:root {\n  --bg: #0a0a0b;\n  --panel: #111113;\n  --line: #242427;\n  --text: #e7e7ea;\n  --muted: #8b8b93;\n}\n\n* { box-sizing: border-box; }\n\nbody {\n  margin: 0;\n  background: var(--bg);\n  color: var(--text);\n  font: 13px/1.4 "Segoe UI", system-ui, sans-serif;\n}\n\n.node-label {\n  letter-spacing: 0.01em;\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n`,
      4,
    );
    text(
      `${this.home}\\Documents\\Projects\\Graph Explorer\\package.json`,
      `{\n  "name": "graph-explorer",\n  "version": "1.0.0",\n  "private": true,\n  "scripts": {\n    "dev": "vite",\n    "build": "tsc -b && vite build",\n    "tauri": "tauri"\n  },\n  "dependencies": {\n    "@tauri-apps/api": "^2.5.0",\n    "monaco-editor": "^0.52.2",\n    "react": "^18.3.1"\n  }\n}\n`,
      0,
    );
    text(
      `${this.home}\\Documents\\Projects\\Graph Explorer\\src-tauri\\src\\lib.rs`,
      `use tauri::Manager;\n\nmod fs_ops;\nmod security;\nmod watch;\n\npub fn run() {\n    tauri::Builder::default()\n        .manage(security::ScopeState::new())\n        .invoke_handler(tauri::generate_handler![\n            fs_ops::list_dir,\n            fs_ops::read_text,\n            fs_ops::write_text,\n            watch::set_watched,\n        ])\n        .setup(|app| {\n            let scope = app.state::<security::ScopeState>();\n            if let Some(home) = dirs::home_dir() {\n                scope.authorize(&home);\n            }\n            Ok(())\n        })\n        .run(tauri::generate_context!())\n        .expect("error while running Graph Explorer");\n}\n`,
      2,
    );
    text(
      `${this.home}\\Documents\\notes.md`,
      `# Release plan\n\n## This week\n\n- [x] Canvas graph with virtualised nodes\n- [x] Persistent node layouts\n- [ ] Review thumbnail cache limits\n\n## Next\n\nShip the signed Windows installer, then gather feedback on graph\nnavigation speed with large project folders.\n\n> Keep the interface quiet. The graph should be the loudest element.\n`,
      0,
    );
    text(
      `${this.home}\\Documents\\reading-list.md`,
      `# Reading list\n\n1. The Design of Everyday Things\n2. A Philosophy of Software Design\n3. Thinking in Systems\n4. The Art of Not Being Governed\n5. Seeing Like a State\n`,
      12,
    );
    text(
      `${this.home}\\Documents\\roadmap.json`,
      `{\n  "milestone": "1.0",\n  "items": [\n    { "name": "Graph core", "done": true },\n    { "name": "File operations", "done": true },\n    { "name": "Media viewers", "done": true },\n    { "name": "Installer", "done": false }\n  ]\n}\n`,
      5,
    );
    text(
      `${this.home}\\Desktop\\scratchpad.txt`,
      `Ideas for the next build\n\n- Animate node collapse outward to the parent\n- Add a second layout mode: radial for shallow folders\n- Keyboard-only reachability for every action\n`,
      0,
    );
    text(
      `${this.home}\\Documents\\Design\\tokens.css`,
      `:root {\n  --surface-0: #0a0a0b;\n  --surface-1: #111113;\n  --surface-2: #17171a;\n  --line-subtle: #242427;\n  --text-primary: #e7e7ea;\n  --text-muted: #8b8b93;\n  --accent-folder: #cfcac0;\n  --accent-code: #9db4c2;\n  --accent-image: #a8bda3;\n  --accent-audio: #b7a9c7;\n}\n`,
      7,
    );
    text(
      `${this.home}\\Documents\\Design\\specification.md`,
      `# Interface specification\n\n## Layout\n\nA fixed toolbar, a 224 px navigation rail, the graph workspace and a\nresizable inspector. The canvas owns the remaining space.\n\n## Motion\n\nNode positions ease over 260 ms. Panels slide over 160 ms. No motion\nwhen the user prefers reduced motion.\n\n## Colour\n\nMonochrome, warm greys, and a single accent per file family.\n`,
      8,
    );
    text(
      `${this.home}\\.config\\graph-explorer\\settings.json`,
      `{\n  "animate": true,\n  "thumbnails": true,\n  "showHidden": false,\n  "spacing": "comfortable"\n}\n`,
      9,
    );

    const png = (path: string, url: string, daysAgo: number, size: number) => {
      add(path, {
        name: baseName(path),
        isDir: false,
        media: url,
        size,
        modified: now - daysAgo * 86_400_000 - 1_800_000,
      });
    };
    png(`${this.home}\\Pictures\\facade.jpg`, '/demo/facade.jpg', 1, 2_840_132);
    png(`${this.home}\\Pictures\\portrait.jpg`, '/demo/portrait.jpg', 6, 1_920_844);
    png(`${this.home}\\Pictures\\staircase.jpg`, '/demo/staircase.jpg', 11, 3_102_455);
    png(`${this.home}\\Pictures\\Screenshots\\graph.png`, '/demo/facade.jpg', 0, 880_231);
    png(
      `${this.home}\\Documents\\Design\\wireframe.svg`,
      `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><rect width="800" height="500" fill="#111113"/><rect x="40" y="40" width="720" height="60" rx="10" fill="#19191c" stroke="#2a2a2e"/><rect x="40" y="130" width="180" height="330" rx="10" fill="#151517" stroke="#2a2a2e"/><rect x="250" y="130" width="510" height="330" rx="10" fill="#0d0d0f" stroke="#2a2a2e"/><circle cx="120" cy="250" r="26" fill="none" stroke="#8b8b93"/><circle cx="300" cy="250" r="26" fill="none" stroke="#8b8b93"/><line x1="146" y1="250" x2="274" y2="250" stroke="#3a3a40" stroke-width="2"/><text x="70" y="400" fill="#6e6e77" font-family="monospace" font-size="14">workspace</text></svg>')}`,
      3,
      14_204,
    );
    png(`${this.home}\\Documents\\Design\\moodboard.jpg`, '/demo/staircase.jpg', 21, 2_411_760);

    add(`${this.home}\\Music\\deep-focus.wav`, {
      name: 'deep-focus.wav',
      isDir: false,
      media: this.getAudioUrl(),
      size: 1_058_400,
      modified: now - 2 * 86_400_000,
    });
    add(`${this.home}\\Videos\\city-loop.mp4`, {
      name: 'city-loop.mp4',
      isDir: false,
      media: '/demo/clip.mp4',
      size: 1_244_120,
      modified: now - 4 * 86_400_000,
    });
    add(`${this.home}\\Documents\\Archive\\backup-2024.zip`, {
      name: 'backup-2024.zip',
      isDir: false,
      size: 48_233_120,
      modified: now - 60 * 86_400_000,
    });
    add(`${this.home}\\Documents\\annual-report.pdf`, {
      name: 'annual-report.pdf',
      isDir: false,
      size: 2_233_120,
      modified: now - 30 * 86_400_000,
    });
    add('D:\\Backups\\projects-2025.zip', {
      name: 'projects-2025.zip',
      isDir: false,
      size: 294_233_120,
      modified: now - 20 * 86_400_000,
    });
    add('D:\\Archive\\old-notes.md', {
      name: 'old-notes.md',
      isDir: false,
      content: '# Archive\n\nOld notes kept for reference. The new graph layout lives in the project folder.\n',
      modified: now - 200 * 86_400_000,
    });
  }

  private getAudioUrl(): string {
    if (this.audioUrl) return this.audioUrl;
    const sampleRate = 22_050;
    const seconds = 12;
    const total = sampleRate * seconds;
    const buffer = new ArrayBuffer(44 + total * 2);
    const view = new DataView(buffer);
    const write = (offset: number, text: string) => {
      for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
    };
    write(0, 'RIFF');
    view.setUint32(4, 36 + total * 2, true);
    write(8, 'WAVE');
    write(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    write(36, 'data');
    view.setUint32(40, total * 2, true);
    for (let i = 0; i < total; i += 1) {
      const t = i / sampleRate;
      const chord = Math.sin(2 * Math.PI * 110 * t) * 0.28 + Math.sin(2 * Math.PI * 164.8 * t) * 0.18;
      const pulse = 0.6 + 0.4 * Math.sin(t * 0.8);
      const envelope = Math.min(1, t / 1.6) * Math.min(1, (seconds - t) / 2);
      view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, chord * pulse * envelope)) * 32767, true);
    }
    this.audioUrl = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
    return this.audioUrl;
  }

  info(): Promise<{ home: string; sep: string; platform: string; version: string }> {
    return Promise.resolve({ home: this.home, sep: this.sep, platform: 'windows', version: '1.0.0 (preview)' });
  }

  drives(): Promise<{ name: string; path: string; kind: string }[]> {
    return Promise.resolve([
      { name: 'Local Disk', path: 'C:\\', kind: 'fixed' },
      { name: 'Archive', path: 'D:\\', kind: 'fixed' },
    ]);
  }

  quickLocations(): Promise<{ name: string; path: string; icon: string }[]> {
    return Promise.resolve([
      { name: 'Home', path: this.home, icon: 'home' },
      { name: 'Desktop', path: `${this.home}\\Desktop`, icon: 'desktop' },
      { name: 'Documents', path: `${this.home}\\Documents`, icon: 'document' },
      { name: 'Downloads', path: `${this.home}\\Downloads`, icon: 'download' },
      { name: 'Pictures', path: `${this.home}\\Pictures`, icon: 'image' },
      { name: 'Music', path: `${this.home}\\Music`, icon: 'audio' },
      { name: 'Videos', path: `${this.home}\\Videos`, icon: 'video' },
    ]);
  }

  authorize(path: string): Promise<string> {
    return Promise.resolve(path);
  }

  private entry(node: VirtualNode): FsEntry {
    const extension = node.isDir ? '' : extensionOf(node.name);
    const size = node.isDir ? 0 : node.size ?? (node.content ? new TextEncoder().encode(node.content).length : 0);
    return {
      path: node.path,
      name: node.name,
      isDir: node.isDir,
      isSymlink: false,
      size,
      modified: node.modified,
      created: node.created,
      extension,
      kind: classify(node.name, node.isDir),
      readonly: false,
      hidden: node.hidden ?? node.name.startsWith('.'),
    };
  }

  listDir(path: string, includeHidden: boolean): Promise<{
    path: string;
    parent: string | null;
    canonical: string;
    entries: FsEntry[];
    truncated: boolean;
    total: number;
  }> {
    const dir = this.nodes.get(path);
    if (!dir || !dir.isDir) return Promise.reject({ kind: 'not found', message: 'not found' });
    const prefix = path.endsWith('\\') ? path : `${path}\\`;
    const entries = [...this.nodes.values()]
      .filter((node) => node.path !== path && node.path.startsWith(prefix) && parentOf(node.path) === path)
      .filter((node) => includeHidden || !(node.hidden ?? node.name.startsWith('.')))
      .map((node) => this.entry(node))
      .sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
    return Promise.resolve({
      path,
      parent: path === 'C:\\' || path === 'D:\\' ? null : parentOf(path),
      canonical: path,
      entries,
      truncated: false,
      total: entries.length,
    });
  }

  readText(path: string): Promise<{ content: string; size: number; truncated: boolean; encoding: string; modified: number | null }> {
    const node = this.nodes.get(path);
    if (!node) return Promise.reject({ kind: 'not found', message: 'not found' });
    if (node.content === undefined) return Promise.reject({ kind: 'binary', message: 'binary file' });
    return Promise.resolve({
      content: node.content,
      size: new TextEncoder().encode(node.content).length,
      truncated: false,
      encoding: 'utf-8',
      modified: node.modified,
    });
  }

  writeText(path: string, content: string): Promise<FsEntry> {
    let node = this.nodes.get(path);
    if (!node) {
      node = {
        path,
        name: baseName(path),
        isDir: false,
        created: Date.now(),
        modified: Date.now(),
      };
      this.nodes.set(path, node);
    }
    node.content = content;
    node.size = new TextEncoder().encode(content).length;
    node.modified = Date.now();
    this.emit([parentOf(path) ?? path]);
    return Promise.resolve(this.entry(node));
  }

  createFolder(dir: string, name: string): Promise<FsEntry> {
    const path = joinPath(dir, name, this.sep);
    if (this.nodes.has(path)) return Promise.reject({ kind: 'conflict', message: 'already exists' });
    const node: VirtualNode = { path, name, isDir: true, created: Date.now(), modified: Date.now() };
    this.nodes.set(path, node);
    this.emit([dir]);
    return Promise.resolve(this.entry(node));
  }

  createFile(dir: string, name: string, content: string): Promise<FsEntry> {
    const path = joinPath(dir, name, this.sep);
    if (this.nodes.has(path)) return Promise.reject({ kind: 'conflict', message: 'already exists' });
    const node: VirtualNode = {
      path,
      name,
      isDir: false,
      content,
      created: Date.now(),
      modified: Date.now(),
    };
    this.nodes.set(path, node);
    this.emit([dir]);
    return Promise.resolve(this.entry(node));
  }

  rename(path: string, newName: string): Promise<FsEntry> {
    const node = this.nodes.get(path);
    if (!node) return Promise.reject({ kind: 'not found', message: 'not found' });
    const dir = parentOf(path) ?? path;
    const newPath = joinPath(dir, newName, this.sep);
    if (this.nodes.has(newPath) && newPath !== path) return Promise.reject({ kind: 'conflict', message: 'already exists' });
    const move = (from: string, to: string) => {
      const current = this.nodes.get(from);
      if (current) {
        this.nodes.delete(from);
        current.path = to;
        current.name = baseName(to);
        this.nodes.set(to, current);
      }
      for (const child of [...this.nodes.values()]) {
        if (parentOf(child.path) === from) move(child.path, joinPath(to, child.name, this.sep));
      }
    };
    move(path, newPath);
    this.emit([dir, parentOf(newPath) ?? dir]);
    return Promise.resolve(this.entry(this.nodes.get(newPath)!));
  }

  private uniquePath(dir: string, name: string): string {
    const dot = name.lastIndexOf('.');
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    let candidate = joinPath(dir, name, this.sep);
    let index = 1;
    while (this.nodes.has(candidate)) {
      candidate = joinPath(dir, `${stem} (${index})${ext}`, this.sep);
      index += 1;
    }
    return candidate;
  }

  duplicate(path: string): Promise<FsEntry> {
    const node = this.nodes.get(path);
    if (!node) return Promise.reject({ kind: 'not found', message: 'not found' });
    const dir = parentOf(path) ?? path;
    const dot = node.name.lastIndexOf('.');
    const copyName = node.isDir
      ? `${node.name} copy`
      : `${dot > 0 ? node.name.slice(0, dot) : node.name} copy${dot > 0 ? node.name.slice(dot) : ''}`;
    const target = this.uniquePath(dir, copyName);
    for (const other of [...this.nodes.values()]) {
      if (other.path === path || other.path.startsWith(`${path}\\`)) {
        const clonePath = other.path.replace(path, target);
        this.nodes.set(clonePath, {
          ...other,
          path: clonePath,
          name: clonePath === target ? copyName : other.name,
        });
      }
    }
    this.emit([dir]);
    return Promise.resolve(this.entry(this.nodes.get(target)!));
  }

  copy(src: string, destDir: string): Promise<FsEntry> {
    const node = this.nodes.get(src);
    if (!node) return Promise.reject({ kind: 'not found', message: 'not found' });
    const target = this.uniquePath(destDir, node.name);
    for (const other of [...this.nodes.values()]) {
      if (other.path === src || other.path.startsWith(`${src}\\`)) {
        this.nodes.set(other.path.replace(src, target), { ...other, path: other.path.replace(src, target) });
      }
    }
    this.emit([destDir]);
    return Promise.resolve(this.entry(this.nodes.get(target)!));
  }

  move(src: string, destDir: string): Promise<FsEntry> {
    const node = this.nodes.get(src);
    if (!node) return Promise.reject({ kind: 'not found', message: 'not found' });
    if (destDir === src || destDir.startsWith(`${src}\\`)) {
      return Promise.reject({ kind: 'invalid', message: 'cannot move a folder into itself' });
    }
    const target = joinPath(destDir, node.name, this.sep);
    if (this.nodes.has(target)) return Promise.reject({ kind: 'conflict', message: 'already exists' });
    const oldParent = parentOf(src) ?? src;
    for (const other of [...this.nodes.values()]) {
      if (other.path === src || other.path.startsWith(`${src}\\`)) {
        const nextPath = other.path.replace(src, target);
        this.nodes.delete(other.path);
        this.nodes.set(nextPath, { ...other, path: nextPath });
      }
    }
    this.emit([oldParent, destDir]);
    return Promise.resolve(this.entry(this.nodes.get(target)!));
  }

  remove(paths: string[], _permanent: boolean): Promise<{ removed: string[]; errors: { path: string; message: string }[] }> {
    const removed: string[] = [];
    const errors: { path: string; message: string }[] = [];
    const dirs = new Set<string>();
    for (const path of paths) {
      if (!this.nodes.has(path)) {
        errors.push({ path, message: 'not found' });
        continue;
      }
      dirs.add(parentOf(path) ?? path);
      for (const other of [...this.nodes.values()]) {
        if (other.path === path || other.path.startsWith(`${path}\\`)) this.nodes.delete(other.path);
      }
      removed.push(path);
    }
    this.emit([...dirs]);
    return Promise.resolve({ removed, errors });
  }

  openExternal(): Promise<void> {
    return Promise.resolve();
  }

  reveal(): Promise<void> {
    return Promise.resolve();
  }

  search(root: string, query: string, limit: number): Promise<import('../types').SearchHit[]> {
    const lower = query.toLowerCase();
    const prefix = root.endsWith('\\') ? root : `${root}\\`;
    const hits = [...this.nodes.values()]
      .filter((node) => node.path !== root && node.path.startsWith(prefix) && node.name.toLowerCase().includes(lower))
      .slice(0, limit)
      .map((node) => ({
        path: node.path,
        name: node.name,
        isDir: node.isDir,
        kind: classify(node.name, node.isDir),
        parent: parentOf(node.path) ?? root,
        modified: node.modified,
        size: node.isDir ? 0 : node.size ?? 0,
      }));
    return Promise.resolve(hits);
  }

  thumbnail(path: string): Promise<string> {
    const node = this.nodes.get(path);
    if (!node?.media) return Promise.resolve('');
    return Promise.resolve(node.media);
  }

  mediaUrl(path: string): string {
    return this.nodes.get(path)?.media ?? '';
  }

  setWatched(): Promise<void> {
    return Promise.resolve();
  }

  onFsChange(handler: (event: { dirs: string[] }) => void): Promise<() => void> {
    this.listeners.add(handler);
    return Promise.resolve(() => {
      this.listeners.delete(handler);
    });
  }

  pickFolder(): Promise<string | null> {
    return Promise.resolve(this.home);
  }

  private emit(dirs: string[]): void {
    if (dirs.length === 0) return;
    for (const handler of this.listeners) {
      setTimeout(() => handler({ dirs }), 150);
    }
  }
}
