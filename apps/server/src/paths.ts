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
