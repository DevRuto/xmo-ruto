import path from "node:path";

const DEFAULT_TTL_MS = 15_000;
const suppressed = new Map<string, number>();

export function suppressWatchPath(filePath: string, ttlMs = DEFAULT_TTL_MS): void {
  const now = Date.now();
  for (const [entry, expiresAt] of suppressed) {
    if (expiresAt <= now) suppressed.delete(entry);
  }
  suppressed.set(path.resolve(filePath), now + ttlMs);
}

export function isWatchSuppressed(filePath: string): boolean {
  const key = path.resolve(filePath);
  const expiresAt = suppressed.get(key);
  if (expiresAt === undefined) return false;
  if (expiresAt <= Date.now()) {
    suppressed.delete(key);
    return false;
  }
  return true;
}
