import type { Draft } from '../types';

const KEY = 'graph-explorer.drafts.v1';
const MAX_DRAFTS = 20;

function readAll(): Record<string, Draft> {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Draft>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(drafts: Record<string, Draft>): void {
  try {
    const entries = Object.entries(drafts).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_DRAFTS);
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    /* storage full: drafts are best effort */
  }
}

export function loadDraft(path: string): Draft | null {
  return readAll()[path] ?? null;
}

export function saveDraft(path: string, content: string, baseModified: number | null): void {
  const all = readAll();
  all[path] = { content, at: Date.now(), baseModified };
  writeAll(all);
}

export function clearDraft(path: string): void {
  const all = readAll();
  if (!(path in all)) return;
  delete all[path];
  writeAll(all);
}

export function renameDraft(oldPath: string, newPath: string): void {
  const all = readAll();
  if (!(oldPath in all)) return;
  all[newPath] = all[oldPath];
  delete all[oldPath];
  writeAll(all);
}

export function draftCount(): number {
  return Object.keys(readAll()).length;
}
