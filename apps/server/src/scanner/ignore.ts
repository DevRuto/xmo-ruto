import fs from "node:fs";
import path from "node:path";
import { PARTIAL_FILE_PATTERNS } from "@xmo/shared";

function globToRegExp(pattern: string): { regex: RegExp; dirOnly: boolean } {
  let p = pattern.trim();
  const dirOnly = p.endsWith("/");
  if (dirOnly) p = p.replace(/\/+$/, "");
  const anchored = p.includes("/");
  let out = "";
  for (let i = 0; i < p.length; i++) {
    const ch = p[i]!;
    if (ch === "*") {
      if (p[i + 1] === "*") {
        out += ".*";
        i++;
        if (p[i + 1] === "/") i++;
      } else {
        out += "[^/]*";
      }
    } else if (ch === "?") {
      out += "[^/]";
    } else if ("\\^$.|+()[]{}".includes(ch)) {
      out += `\\${ch}`;
    } else if (ch === "/") {
      out += "\\/";
    } else {
      out += ch;
    }
  }
  const prefix = anchored ? "^" : "(?:^|.*/)";
  return { regex: new RegExp(`${prefix}${out}$`, "i"), dirOnly };
}

export type IgnoreMatcher = (relPath: string, isDir: boolean) => boolean;

export function createIgnoreMatcher(patterns: string[]): IgnoreMatcher {
  const compiled = patterns
    .filter((p) => p && !p.startsWith("#") && !p.startsWith("!"))
    .map(globToRegExp);
  return (relPath, isDir) => {
    const normalized = relPath.split("\\").join("/");
    for (const { regex, dirOnly } of compiled) {
      if (dirOnly && !isDir) continue;
      if (regex.test(normalized)) return true;
    }
    return false;
  };
}

const partialMatcher = createIgnoreMatcher([...PARTIAL_FILE_PATTERNS]);

/** True when a file or folder name looks like an in-progress capture/download. */
export function isPartialFileName(name: string): boolean {
  return partialMatcher(name, false);
}

/** Reads `.xmoignore` lines from a library root (synchronous, for the watcher). */
export function loadIgnorePatternsSync(rootPath: string): string[] {
  try {
    const text = fs.readFileSync(path.join(rootPath, ".xmoignore"), "utf8");
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#") && !line.startsWith("!"));
  } catch {
    return [];
  }
}

const DEFAULT_IGNORED_DIRS = new Set([
  "node_modules",
  "@eaDir",
  "#recycle",
  "$RECYCLE.BIN",
  "System Volume Information",
  ".Trash",
  ".Trashes",
  "lost+found",
  "__pycache__",
]);

export function isDefaultIgnoredDir(name: string): boolean {
  return DEFAULT_IGNORED_DIRS.has(name);
}
