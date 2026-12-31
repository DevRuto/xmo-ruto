import fs from "node:fs";
import path from "node:path";
import { VIDEO_EXTENSIONS } from "@xmo/shared";
import { type FSWatcher, watch } from "chokidar";
import type { Db } from "../db/database";
import { getSettings, listRoots } from "../db/misc";
import type { JobQueue } from "../jobs/queue";
import type { Logger } from "../log";
import { isDefaultIgnoredDir } from "./ignore";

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
    const paths = listRoots(this.deps.db)
      .filter((root) => root.scanEnabled)
      .map((root) => root.path)
      .filter((p) => fs.existsSync(p));
    if (!paths.length) return;

    try {
      const watcher = watch(paths, {
        ignoreInitial: true,
        depth: 8,
        awaitWriteFinish: { stabilityThreshold: 1500, pollInterval: 200 },
        ignored: (p: string) => {
          const base = path.basename(p);
          return base.startsWith(".") || isDefaultIgnoredDir(base) || base === "node_modules";
        },
      });
      watcher.on("all", (event: string, p: string) => {
        const ext = path.extname(p).toLowerCase();
        if (event === "addDir" || event === "unlinkDir" || videoExtSet.has(ext)) {
          this.schedule();
        }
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
