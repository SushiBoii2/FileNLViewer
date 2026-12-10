/** Cross-platform path helpers. Paths come from the Rust backend unchanged. */

export function lastSeparatorIndex(path: string): number {
  return Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
}

export function baseName(path: string): string {
  if (!path) return '';
  const trimmed = path.length > 1 ? path.replace(/[\\/]+$/, '') : path;
  const index = lastSeparatorIndex(trimmed);
  return index >= 0 ? trimmed.slice(index + 1) || trimmed : trimmed;
}

export function parentOf(path: string): string | null {
  if (!path) return null;
  const trimmed = path.length > 1 ? path.replace(/[\\/]+$/, '') : path;
  const index = lastSeparatorIndex(trimmed);
  if (index < 0) return null;
  if (index === 0) return trimmed.slice(0, 1);
  const parent = trimmed.slice(0, index);
  // "C:\" keeps its trailing separator.
  if (/^[A-Za-z]:$/.test(parent)) return `${parent}\\`;
  return parent || null;
}

export function joinPath(dir: string, name: string, sep: string): string {
  if (!dir) return name;
  const endsWithSep = dir.endsWith('/') || dir.endsWith('\\');
  return endsWithSep ? `${dir}${name}` : `${dir}${sep}${name}`;
}

export function isRootPath(path: string, sep: string): boolean {
  if (!path) return false;
  if (path === sep) return true;
  return /^[A-Za-z]:[\\/]?$/.test(path);
}

export function stemOf(name: string): string {
  const index = name.lastIndexOf('.');
  if (index <= 0) return name;
  return name.slice(0, index);
}

export function extensionOf(name: string): string {
  const index = name.lastIndexOf('.');
  if (index <= 0 || index === name.length - 1) return '';
  return name.slice(index + 1).toLowerCase();
}

export function pathSegments(path: string): { label: string; path: string }[] {
  const sep = path.includes('\\') ? '\\' : '/';
  const parts = path.split(/[\\/]+/).filter(Boolean);
  const segments: { label: string; path: string }[] = [];
  if (/^[A-Za-z]:/.test(path)) {
    let current = `${parts[0]}\\`;
    segments.push({ label: parts[0], path: current });
    for (let i = 1; i < parts.length; i += 1) {
      current = joinPath(current, parts[i], sep);
      segments.push({ label: parts[i], path: current });
    }
    return segments;
  }
  let current = sep;
  segments.push({ label: sep, path: sep });
  for (const part of parts) {
    current = joinPath(current, part, sep);
    segments.push({ label: part, path: current });
  }
  return segments;
}

/** Case-insensitive on Windows-style paths, otherwise exact. */
export function samePath(a: string, b: string): boolean {
  if (a === b) return true;
  const windows = /^[A-Za-z]:/.test(a) || a.includes('\\') || /^[A-Za-z]:/.test(b) || b.includes('\\');
  if (!windows) return false;
  return a.replace(/\//g, '\\').toLowerCase() === b.replace(/\//g, '\\').toLowerCase();
}

export function isWithin(path: string, ancestor: string): boolean {
  if (samePath(path, ancestor)) return true;
  const normalized = path.replace(/\//g, '\\').toLowerCase();
  const parent = ancestor.replace(/\//g, '\\').toLowerCase().replace(/\\$/, '');
  return normalized.startsWith(`${parent}\\`);
}

export function relativeLabel(path: string, root: string): string {
  if (samePath(path, root)) return baseName(path);
  const normalized = path.replace(/\//g, '\\');
  const rootNormalized = root.replace(/\//g, '\\').replace(/\\$/, '');
  if (normalized.toLowerCase().startsWith(rootNormalized.toLowerCase())) {
    return normalized.slice(rootNormalized.length + 1);
  }
  return path;
}

export function sanitizeName(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim();
}
