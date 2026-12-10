# Graph Explorer

A Windows desktop file explorer that shows the real filesystem as an interactive
node graph. Folders and files are nodes. Parent-child edges follow the real folder
hierarchy. The graph is the main workspace, not a side view.

Built with **Tauri 2**, **Rust**, **React 18**, **TypeScript** and a virtualised
**HTML Canvas** renderer. Monaco provides text and code editing. Media viewers use
the WebView engine.

## Features

- **Graph workspace** — automatic tidy tree layout, manual drag positions, zoom,
  pan, fit to screen, marquee and multi-selection, keyboard navigation, minimap,
  isolate, hide, collapse and expand.
- **Real filesystem** — Rust commands provide every read and write. Create file,
  create folder, rename, duplicate, copy, cut, paste, move (including drag onto a
  folder), delete to the Recycle Bin, permanent delete, open externally and reveal
  in File Explorer.
- **Navigation** — back, forward, parent, editable path bar, multiple graph tabs,
  bookmarks with saved arrangements, recent folders and saved layouts.
- **Editor** — Monaco with syntax highlighting, line numbers, find/replace,
  multiple files, tabs, undo/redo, Save, Save As, dirty indicators, recovery drafts
  and conflict-safe reloads.
- **Viewers** — image (zoom, pan, rotate, fit, 1:1, info), video (timeline, seek,
  volume, speed, fullscreen) and audio (waveform, seek, volume, speed).
- **Search and filters** — graph highlighting, recursive filename search, quick
  filters and filters by extension, name, modification date and size.
- **Live updates** — Rust `notify` watchers refresh open folders after external
  changes. Editor tabs detect changed files.
- **Persistence** — tabs, node positions, expanded folders, visual links,
  snapshots, bookmarks, recents, settings and inspector width are stored locally.
- **Performance** — directory listings are loaded on demand and capped at 5,000
  entries per folder. The canvas draws only visible nodes and edges. Monaco models
  and image thumbnails are cached. Media elements release their sources on close.

## Requirements

- Windows 10 or 11 with WebView2 (installed by default on current Windows).
- Node.js 20 or newer.
- Rust stable with the MSVC toolchain.
- Microsoft C++ Build Tools ("Desktop development with C++").

## Run the desktop app

```bash
npm install
npm run tauri dev
```

The first Rust build takes several minutes. The Vite dev server uses port 1420
and is started by Tauri.

## Build an installer

```bash
npm run tauri build
```

The MSI and NSIS installers are written under `src-tauri/target/release/bundle/`.

## Browser preview

The browser cannot open local files, so the app shows a landing screen. Add
`?demo=1` to the URL, or press **Open sample workspace**, to use an in-memory
sample filesystem. The preview is labelled **PREVIEW DATA** in the status bar and
never touches the disk. The desktop build never loads the demo backend.

```bash
npm run dev
# open http://localhost:1420/?demo=1
```

## Checks

```bash
npm run typecheck
npm run build
```

The Rust side is built by `npm run tauri dev` or `npm run tauri build`.

## Project layout

```
src/
  backend/     Backend boundary, Tauri invokes, sample demo filesystem
  components/  Shell, toolbar, sidebar, inspector, tabs, modals, menus
  editor/      Monaco setup, reusable models, drafts and editor view
  graph/       Graph model, tidy layout, canvas renderer, minimap
  store/       Application store, selectors, persistence, recovery drafts
  utils/       Path, format and file-type helpers
  viewers/     Image, video and audio viewers
src-tauri/
  src/fs_ops.rs      Filesystem commands and entry metadata
  src/security.rs    Session allow list, path validation, symlink resolution
  src/watch.rs       Debounced filesystem watcher events
  src/search.rs      Recursive filename search
  src/thumbs.rs      Cached PNG thumbnails
  src/platform.rs    Open and reveal helpers
  src/error.rs       Serialised error type and blocking-task helper
```

## Security model

- Every command canonicalises the requested path with `dunce` (no Windows `\\?\`
  prefix) and checks it against an in-session allow list of authorised roots.
- The home folder is authorised at startup. Sidebar, path bar, drive and bookmark
  navigation add a root only after an explicit `authorize_path` request.
- Symlinks are resolved before the scope check, so a link cannot escape an
  authorised location. Recursive copies skip symlinks and directory traversal is
  depth-limited.
- Names are validated for Windows reserved characters, reserved device names and
  trailing dots or spaces.
- Writes use a temporary file in the same folder, then replace the target. Existing
  files are never overwritten by create, copy, move, rename or Save As: the UI
  reports a conflict or picks a numbered name.
- Destructive actions need confirmation. Delete uses the Recycle Bin by default.
  Authorised roots cannot be removed.
- No file is executed automatically. "Open externally" and "Reveal" are explicit
  user actions. The content security policy allows only local scripts, local
  styles, the asset protocol and IPC.

## Persistence and recovery

- UI state: `localStorage` key `graph-explorer.state.v4`.
- Unsaved editor drafts: `graph-explorer.drafts.v1`, restored after a restart.
- Layout snapshots and bookmark arrangements are stored with their folder path.

## Known limits

- The WebView engine decides which media codecs play. MP4 (H.264/AAC), WebM,
  MP3 and WAV are the safest choices. Unsupported codecs show an explicit error.
- SVG is shown as a normal image. Scripts inside SVG are not executed by the image
  element.
- The recursive search skips common heavy folders such as `node_modules`, `.git`
  and `target`, and limits depth and results.
- The browser preview is for interface review. Only the Tauri build has real
  filesystem access.
