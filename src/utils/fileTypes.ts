import type { FileKind, FilterState, FsEntry, QuickFilter } from '../types';
import { isWithin } from './path';

/** Extensions that the integrated editor can edit. */
export const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'rst', 'log', 'csv', 'tsv', 'json', 'jsonc', 'xml', 'html', 'htm',
  'css', 'scss', 'sass', 'less', 'js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'py', 'rs', 'c', 'h',
  'cc', 'cpp', 'cxx', 'hpp', 'hh', 'cs', 'java', 'kt', 'kts', 'go', 'rb', 'php', 'swift', 'lua',
  'sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'cmd', 'sql', 'yaml', 'yml', 'toml', 'ini', 'cfg',
  'conf', 'properties', 'env', 'gitignore', 'editorconfig', 'dockerfile', 'makefile', 'gradle',
  'graphql', 'proto', 'svelte', 'vue', 'tf', 'hcl',
]);

const CODE_EXTENSIONS = new Set([
  'js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'py', 'rs', 'c', 'h', 'cc', 'cpp', 'cxx', 'hpp', 'hh',
  'cs', 'java', 'kt', 'kts', 'go', 'rb', 'php', 'swift', 'lua', 'sh', 'bash', 'zsh', 'fish',
  'ps1', 'bat', 'cmd', 'sql', 'html', 'htm', 'css', 'scss', 'sass', 'less', 'vue', 'svelte',
  'json', 'jsonc', 'yaml', 'yml', 'toml', 'xml', 'ini', 'cfg', 'conf', 'env', 'gradle', 'tf', 'hcl',
]);

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico', 'avif', 'tif', 'tiff']);
const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogv', 'avi', 'mkv']);
const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'opus', 'wma']);
const ARCHIVE_EXTENSIONS = new Set(['zip', 'tar', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar', 'iso']);
const DOCUMENT_EXTENSIONS = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'epub', 'rtf']);

const SPECIAL_TEXT_NAMES = new Set([
  'dockerfile', 'makefile', 'license', 'readme', 'changelog', '.gitignore', '.gitattributes',
  '.editorconfig', '.npmrc', '.prettierrc', '.eslintrc', 'cargo.lock', 'package-lock.json',
]);

export function classify(name: string, isDir: boolean): FileKind {
  if (isDir) return 'folder';
  const lower = name.toLowerCase();
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.') + 1) : '';
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (VIDEO_EXTENSIONS.has(ext)) return 'video';
  if (AUDIO_EXTENSIONS.has(ext)) return 'audio';
  if (ARCHIVE_EXTENSIONS.has(ext)) return 'archive';
  if (CODE_EXTENSIONS.has(ext)) return 'code';
  if (['txt', 'md', 'markdown', 'rst', 'log', 'csv', 'tsv'].includes(ext)) return 'text';
  if (SPECIAL_TEXT_NAMES.has(lower) || SPECIAL_TEXT_NAMES.has(lower.split('.')[0])) return 'text';
  return 'other';
}

export function canEdit(entry: FsEntry): boolean {
  if (entry.isDir) return false;
  if (entry.kind === 'text' || entry.kind === 'code') return true;
  return TEXT_EXTENSIONS.has(entry.extension);
}

export function previewKind(entry: FsEntry): 'editor' | 'image' | 'video' | 'audio' | 'none' {
  if (entry.isDir) return 'none';
  if (canEdit(entry)) return 'editor';
  if (entry.kind === 'image') return 'image';
  if (entry.kind === 'video') return 'video';
  if (entry.kind === 'audio') return 'audio';
  return 'none';
}

export function monacoLanguage(extension: string, name: string): string {
  const ext = extension.toLowerCase();
  const lower = name.toLowerCase();
  if (lower === 'dockerfile') return 'dockerfile';
  if (lower === 'makefile') return 'makefile';
  if (['ts', 'tsx'].includes(ext)) return 'typescript';
  if (['js', 'jsx', 'mjs', 'cjs'].includes(ext)) return 'javascript';
  if (['json', 'jsonc'].includes(ext)) return 'json';
  if (['md', 'markdown'].includes(ext)) return 'markdown';
  if (['html', 'htm'].includes(ext)) return 'html';
  if (['css', 'scss', 'sass', 'less'].includes(ext)) return 'css';
  if (['xml', 'svg'].includes(ext)) return 'xml';
  if (['yaml', 'yml'].includes(ext)) return 'yaml';
  if (ext === 'py') return 'python';
  if (ext === 'rs') return 'rust';
  if (['c', 'h'].includes(ext)) return 'c';
  if (['cc', 'cpp', 'cxx', 'hpp', 'hh'].includes(ext)) return 'cpp';
  if (ext === 'cs') return 'csharp';
  if (ext === 'java') return 'java';
  if (['kt', 'kts'].includes(ext)) return 'kotlin';
  if (ext === 'go') return 'go';
  if (ext === 'rb') return 'ruby';
  if (ext === 'php') return 'php';
  if (ext === 'swift') return 'swift';
  if (ext === 'lua') return 'lua';
  if (['sh', 'bash', 'zsh'].includes(ext)) return 'shell';
  if (ext === 'ps1') return 'powershell';
  if (['bat', 'cmd'].includes(ext)) return 'bat';
  if (ext === 'sql') return 'sql';
  if (['ini', 'cfg', 'conf', 'properties', 'env'].includes(ext)) return 'ini';
  if (['toml'].includes(ext)) return 'ini';
  if (['svelte'].includes(ext)) return 'html';
  if (['vue'].includes(ext)) return 'html';
  if (ext === 'graphql') return 'graphql';
  if (ext === 'proto') return 'proto';
  return 'plaintext';
}

export function quickFilterLabel(filter: QuickFilter): string {
  const labels: Record<QuickFilter, string> = {
    all: 'All',
    folders: 'Folders',
    documents: 'Documents',
    code: 'Code',
    images: 'Images',
    video: 'Video',
    audio: 'Audio',
    archives: 'Archives',
  };
  return labels[filter];
}

export function matchesQuickFilter(entry: FsEntry, quick: QuickFilter): boolean {
  switch (quick) {
    case 'folders':
      return entry.isDir;
    case 'documents':
      return entry.kind === 'text' || DOCUMENT_EXTENSIONS.has(entry.extension);
    case 'code':
      return entry.kind === 'code';
    case 'images':
      return entry.kind === 'image';
    case 'video':
      return entry.kind === 'video';
    case 'audio':
      return entry.kind === 'audio';
    case 'archives':
      return entry.kind === 'archive';
    default:
      return true;
  }
}

export function defaultFilter(): FilterState {
  return {
    quick: 'all',
    extensions: '',
    name: '',
    folder: '',
    modifiedWithin: 'any',
    minSizeKb: null,
    maxSizeKb: null,
  };
}

export function filterIsActive(filter: FilterState): boolean {
  return (
    filter.quick !== 'all' ||
    filter.extensions.trim() !== '' ||
    filter.name.trim() !== '' ||
    filter.folder.trim() !== '' ||
    filter.modifiedWithin !== 'any' ||
    filter.minSizeKb !== null ||
    filter.maxSizeKb !== null
  );
}

export function matchesFilter(entry: FsEntry, filter: FilterState): boolean {
  if (filter.folder && !isWithin(entry.path, filter.folder)) return false;
  if (!matchesQuickFilter(entry, filter.quick)) return false;

  const extensions = filter.extensions
    .split(/[\s,;]+/)
    .map((value) => value.trim().replace(/^\./, '').toLowerCase())
    .filter(Boolean);
  if (extensions.length > 0) {
    const nameExt = entry.extension || (entry.name.includes('.') ? entry.name.split('.').pop()!.toLowerCase() : '');
    const rawExt = entry.name.includes('.') ? entry.name.split('.').pop()!.toLowerCase() : '';
    if (!extensions.includes(nameExt) && !extensions.includes(rawExt)) return false;
  }

  if (filter.name.trim() && !entry.name.toLowerCase().includes(filter.name.trim().toLowerCase())) {
    return false;
  }

  if (filter.modifiedWithin !== 'any') {
    if (!entry.modified) return false;
    const spans = { day: 86_400_000, week: 604_800_000, month: 2_592_000_000, year: 31_536_000_000 };
    if (Date.now() - entry.modified > spans[filter.modifiedWithin]) return false;
  }

  if (!entry.isDir) {
    if (filter.minSizeKb !== null && entry.size < filter.minSizeKb * 1024) return false;
    if (filter.maxSizeKb !== null && entry.size > filter.maxSizeKb * 1024) return false;
  }

  return true;
}

export const KIND_TINTS: Record<FileKind, string> = {
  folder: '#cfcac0',
  text: '#a7a7b0',
  code: '#9db4c2',
  image: '#a8bda3',
  video: '#c2a69f',
  audio: '#b7a9c7',
  archive: '#bfb093',
  other: '#8d8d95',
};

export const KIND_LABELS: Record<FileKind, string> = {
  folder: 'Folder',
  text: 'Text document',
  code: 'Source file',
  image: 'Image',
  video: 'Video',
  audio: 'Audio',
  archive: 'Archive',
  other: 'File',
};
