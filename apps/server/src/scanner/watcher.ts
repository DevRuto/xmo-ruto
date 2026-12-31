import fs from "node:fs";
import path from "node:path";
import { VIDEO_EXTENSIONS } from "@xmo/shared";
import { type FSWatcher, watch } from "chokidar";
import type { Db } from "../db/database";
import { getSettings, listRoots } from "../db/misc";
import type { JobQueue } from "../jobs/queue";
import type { Logger } from "../log";
import { isPathInside } from "../paths";
import {
  createIgnoreMatcher,
  isDefaultIgnoredDir,
  isPartialFileName,
  loadIgnorePatternsSync,
} from "./ignore";

const videoExtSet = new Set(VIDEO_EXTENSIONS.map((ext) => `.${ext}`));

export class LibraryWatcher {
  private watcher: FSWatcher | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(private deps: { db: Db; jobs: JobQueue; log: Logger }) {}

  refresh(): void {
    void this.stop().then(() => this.start());
  }

  private async stop(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const watcher = this.watcher;
    this.watcher = null;
    if (watcher) {
      await watcher.close().catch(() => {});
    }
  }

  private start(): void {
    const settings = getSettings(this.deps.db);
    if (!settings.watchEnabled) return;
    const roots = listRoots(this.deps.db).filter(
      (root) => root.scanEnabled && fs.existsSync(root.path),
    );
    if (!roots.length) return;

    const rootMatchers = roots.map((root) => ({
      root: root.path,
      match: createIgnoreMatcher([
        ...loadIgnorePatternsSync(root.path),
        ...settings.ignorePatterns,
      ]),
    }));

    const isIgnored = (p: string, isDir?: boolean): boolean => {
      const base = path.basename(p);
      if (base.startsWith(".") || isDefaultIgnoredDir(base) || base === "node_modules") {
        return true;
      }
      if (isPartialFileName(base)) return true;
      for (const { root, match } of rootMatchers) {
        if (!isPathInside(root, p)) continue;
        const rel = path.relative(root, p).split(path.sep).join("/");
        if (isDir === undefined) {
          if (match(rel, true) || match(rel, false)) return true;
        } else if (match(rel, isDir)) {
          return true;
        }
      }
      return false;
    };

    try {
      const watcher = watch(
        roots.map((root) => root.path),
        {
          ignoreInitial: true,
          depth: 8,
          awaitWriteFinish: { stabilityThreshold: 1500, pollInterval: 200 },
          ignored: (p: string, stats?: fs.Stats) =>
            isIgnored(p, stats ? stats.isDirectory() : undefined),
        },
      );
      watcher.on("all", (event: string, p: string) => {
        const isDirEvent = event === "addDir" || event === "unlinkDir";
        const ext = path.extname(p).toLowerCase();
        if (!isDirEvent && !videoExtSet.has(ext)) return;
        if (isIgnored(p, isDirEvent)) return;
        this.schedule();
      });
      watcher.on("error", (err: unknown) => this.deps.log.warn("file watcher error:", err));
      this.watcher = watcher;
    } catch (err) {
      this.deps.log.warn("could not start file watcher:", err);
    }
  }

  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      try {
        this.deps.jobs.enqueue("scan", { trigger: "watch" });
      } catch (err) {
        this.deps.log.warn("watcher scan enqueue failed:", err);
      }
    }, 2000);
  }

  async close(): Promise<void> {
    await this.stop();
  }
}
