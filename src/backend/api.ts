import { invoke, convertFileSrc } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import type {
  BackendInfo,
  DirListing,
  Drive,
  FsChangeEvent,
  FsEntry,
  QuickLocation,
  RemoveResult,
  SearchHit,
  TextPayload,
} from '../types';

/**
 * The filesystem boundary. Every screen talks to the disk through this
 * interface, so the desktop backend and the sample-data preview never mix.
 */
export interface Backend {
  readonly mode: 'desktop' | 'preview';
  info(): Promise<BackendInfo>;
  drives(): Promise<Drive[]>;
  quickLocations(): Promise<QuickLocation[]>;
  authorize(path: string): Promise<string>;
  listDir(path: string, includeHidden: boolean): Promise<DirListing>;
  readText(path: string): Promise<TextPayload>;
  writeText(path: string, content: string): Promise<FsEntry>;
  createFolder(dir: string, name: string): Promise<FsEntry>;
  createFile(dir: string, name: string, content: string): Promise<FsEntry>;
  rename(path: string, newName: string): Promise<FsEntry>;
  duplicate(path: string): Promise<FsEntry>;
  copy(src: string, destDir: string): Promise<FsEntry>;
  move(src: string, destDir: string): Promise<FsEntry>;
  remove(paths: string[], permanent: boolean): Promise<RemoveResult>;
  openExternal(path: string): Promise<void>;
  reveal(path: string): Promise<void>;
  search(root: string, query: string, limit: number): Promise<SearchHit[]>;
  thumbnail(path: string, size: number, modified: number | null): Promise<string>;
  mediaUrl(path: string): string;
  setWatched(paths: string[]): Promise<void>;
  onFsChange(handler: (event: FsChangeEvent) => void): Promise<UnlistenFn>;
  pickFolder(): Promise<string | null>;
}

export function isDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function errorMessage(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    if (typeof record.message === 'string') return record.message;
    if (typeof record.error === 'string') return record.error;
  }
  return 'Unknown filesystem error';
}

/** Turn a backend error into a short, non-technical message. */
export function describeError(error: unknown): string {
  const message = errorMessage(error);
  if (message.includes('forbidden')) return 'This location is not authorised. Open it from the sidebar first.';
  if (message.includes('conflict') || message.includes('already exists')) return 'A file or folder with that name already exists.';
  if (message.includes('not found')) return 'The file or folder is no longer there.';
  if (message.includes('permission') || message.includes('access denied')) return 'Windows denied access to this location.';
  if (message.includes('binary')) return 'This file is not valid UTF-8 text, so it cannot be edited here.';
  if (message.includes('too large')) return 'This file is too large to open in the editor.';
  return message;
}

export const tauriBackend: Backend = {
  mode: 'desktop',
  info: () => invoke<BackendInfo>('app_info'),
  drives: () => invoke<Drive[]>('list_drives'),
  quickLocations: () => invoke<QuickLocation[]>('quick_locations'),
  authorize: (path) => invoke<string>('authorize_path', { path }),
  listDir: (path, includeHidden) => invoke<DirListing>('list_dir', { path, includeHidden }),
  readText: (path) => invoke<TextPayload>('read_text', { path }),
  writeText: (path, content) => invoke<FsEntry>('write_text', { path, content }),
  createFolder: (dir, name) => invoke<FsEntry>('create_folder', { dir, name }),
  createFile: (dir, name, content) => invoke<FsEntry>('create_file', { dir, name, content }),
  rename: (path, newName) => invoke<FsEntry>('rename_path', { path, newName }),
  duplicate: (path) => invoke<FsEntry>('duplicate_path', { path }),
  copy: (src, destDir) => invoke<FsEntry>('copy_path', { src, destDir }),
  move: (src, destDir) => invoke<FsEntry>('move_path', { src, destDir }),
  remove: (paths, permanent) => invoke<RemoveResult>('remove_paths', { paths, permanent }),
  openExternal: (path) => invoke<void>('open_external', { path }),
  reveal: (path) => invoke<void>('reveal_path', { path }),
  search: (root, query, limit) => invoke<SearchHit[]>('search_files', { root, query, limit }),
  thumbnail: (path, size, modified) => invoke<string>('thumbnail', { path, size, modified }),
  mediaUrl: (path) => convertFileSrc(path, 'asset'),
  setWatched: (paths) => invoke<void>('set_watched', { paths }),
  onFsChange: (handler) =>
    listen<FsChangeEvent>('fs-change', (event) => {
      handler(event.payload);
    }),
  pickFolder: async () => {
    const result = await openDialog({ directory: true, multiple: false, title: 'Add a location' });
    return typeof result === 'string' ? result : null;
  },
};
