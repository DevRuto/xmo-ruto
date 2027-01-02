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

import { isWatchSuppressed } from "./suppress";

const videoExtSet = new Set(VIDEO_EXTENSIONS.map((ext) => `.${ext}`));

export class LibraryWatcher {
  private watcher: FSWatcher | null = null;
  private timers = new Map<number | null, NodeJS.Timeout>();
  private refreshToken = 0;

  constructor(private deps: { db: Db; jobs: JobQueue; log: Logger }) {}

  refresh(): void {
    const token = ++this.refreshToken;
    void this.stop().then(() => {
      if (token === this.refreshToken) this.start();
    });
  }

  private async stop(): Promise<void> {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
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
      rootId: root.id,
      match: createIgnoreMatcher([
        ...loadIgnorePatternsSync(root.path),
        ...settings.ignorePatterns,
      ]),
    }));

    const isIgnored = (p: string, isDir?: boolean): boolean => {
      if (isWatchSuppressed(p)) return true;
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
        const matched = rootMatchers.find(({ root }) => isPathInside(root, p));
        this.schedule(matched?.rootId ?? null);
      });
      watcher.on("error", (err: unknown) => this.deps.log.warn("file watcher error:", err));
      this.watcher = watcher;
    } catch (err) {
      this.deps.log.warn("could not start file watcher:", err);
    }
  }

  private schedule(rootId: number | null): void {
    const existing = this.timers.get(rootId);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      this.timers.delete(rootId);
      try {
        const alreadyQueued = this.deps.jobs.hasQueued("scan", (params) => {
          const queuedRootId = params?.rootId;
          if (queuedRootId === undefined) return true;
          return rootId !== null && queuedRootId === rootId;
        });
        if (alreadyQueued) return;
        this.deps.jobs.enqueue(
          "scan",
          rootId === null ? { trigger: "watch" } : { trigger: "watch", rootId },
        );
      } catch (err) {
        this.deps.log.warn("watcher scan enqueue failed:", err);
      }
    }, 2000);
    this.timers.set(rootId, timer);
  }

  async close(): Promise<void> {
    this.refreshToken++;
    await this.stop();
  }
}
