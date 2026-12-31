import path from "node:path";

const caseInsensitive = process.platform === "win32";

function comparable(p: string): string {
  const resolved = path.resolve(p);
  return caseInsensitive ? resolved.toLowerCase() : resolved;
}

export function normalizeRootPath(p: string): string {
  const resolved = path.resolve(p.trim());
  return resolved.length > 1 ? resolved.replace(/[\\/]+$/, "") : resolved;
}

export function isPathInside(root: string, filePath: string): boolean {
  const rel = path.relative(comparable(root), comparable(filePath));
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

export function samePath(a: string, b: string): boolean {
  return comparable(a) === comparable(b);
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Validates a "/"-separated folder path relative to a library root, or null when unsafe. */
export function normalizeFolderPath(folder: string): string | null {
  const trimmed = folder.trim();
  if (!trimmed) return null;
  const segments = trimmed.split("/");
  for (const segment of segments) {
    if (!segment || segment === "." || segment === ".." || /[\\\0]/.test(segment)) return null;
  }
  return segments.join("/");
}
