import fs from "node:fs/promises";
import path from "node:path";
import { VIDEO_EXTENSIONS } from "@xmo/shared";
import { createIgnoreMatcher, isDefaultIgnoredDir } from "./ignore";

const videoExtSet = new Set<string>(VIDEO_EXTENSIONS);

export interface WalkedFile {
  path: string;
  size: number;
  mtimeMs: number;
}

export async function loadIgnorePatterns(rootPath: string): Promise<string[]> {
  try {
    const text = await fs.readFile(path.join(rootPath, ".xmoignore"), "utf8");
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#") && !line.startsWith("!"));
  } catch {
    return [];
  }
}

/** Recursively lists candidate video files under rootPath, honouring dotfiles and .xmoignore. */
export async function walkMediaFiles(
  rootPath: string,
  onWarning?: (message: string) => void,
): Promise<WalkedFile[]> {
  const patterns = await loadIgnorePatterns(rootPath);
  const matchesIgnore = createIgnoreMatcher(patterns);
  const results: WalkedFile[] = [];

  async function walk(dir: string): Promise<void> {
    let entries: import("node:fs").Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (err) {
      onWarning?.(`Cannot read directory ${dir}: ${(err as Error).message}`);
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const name = entry.name;
      if (name.startsWith(".")) continue;
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, name);
      const rel = path.relative(rootPath, full).split(path.sep).join("/");
      if (entry.isDirectory()) {
        if (isDefaultIgnoredDir(name)) continue;
        if (matchesIgnore(rel, true)) continue;
        await walk(full);
      } else if (entry.isFile()) {
        const ext = path.extname(name).slice(1).toLowerCase();
        if (!videoExtSet.has(ext)) continue;
        if (/\.(tmp|part|crdownload)$/i.test(name)) continue;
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
