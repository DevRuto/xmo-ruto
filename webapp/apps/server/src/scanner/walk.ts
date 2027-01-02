import fs from "node:fs/promises";
import path from "node:path";
import { VIDEO_EXTENSIONS } from "@xmo/shared";
import {
  createIgnoreMatcher,
  isDefaultIgnoredDir,
  isPartialFileName,
  loadIgnorePatternsSync,
} from "./ignore";

const videoExtSet = new Set<string>(VIDEO_EXTENSIONS);

export interface WalkedFile {
  path: string;
  size: number;
  mtimeMs: number;
}

export interface WalkOptions {
  onWarning?: (message: string) => void;
  /** Extra glob patterns from settings (matched against names / root-relative paths). */
  extraPatterns?: string[];
  signal?: AbortSignal;
}

/** Recursively lists candidate video files under rootPath, skipping partial and ignored files. */
export async function walkMediaFiles(
  rootPath: string,
  options: WalkOptions | ((message: string) => void) = {},
): Promise<WalkedFile[]> {
  const opts: WalkOptions = typeof options === "function" ? { onWarning: options } : options;
  const patterns = [...loadIgnorePatternsSync(rootPath), ...(opts.extraPatterns ?? [])];
  const matchesIgnore = createIgnoreMatcher(patterns);
  const onWarning = opts.onWarning;
  const results: WalkedFile[] = [];

  async function walk(dir: string): Promise<void> {
    opts.signal?.throwIfAborted();
    let entries: import("node:fs").Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (err) {
      onWarning?.(`Cannot read directory ${dir}: ${(err as Error).message}`);
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      opts.signal?.throwIfAborted();
      const name = entry.name;
      if (name.startsWith(".")) continue;
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, name);
      const rel = path.relative(rootPath, full).split(path.sep).join("/");
      if (entry.isDirectory()) {
        if (isDefaultIgnoredDir(name)) continue;
        if (isPartialFileName(name)) continue;
        if (matchesIgnore(rel, true)) continue;
        await walk(full);
      } else if (entry.isFile()) {
        const ext = path.extname(name).slice(1).toLowerCase();
        if (!videoExtSet.has(ext)) continue;
        if (isPartialFileName(name)) continue;
        if (matchesIgnore(rel, false)) continue;
        try {
          const stat = await fs.stat(full);
          if (stat.size <= 0) continue;
          results.push({ path: full, size: stat.size, mtimeMs: Math.round(stat.mtimeMs) });
        } catch {
          // file vanished or unreadable; ignore
        }
      }
    }
  }

  await walk(rootPath);
  return results;
}
