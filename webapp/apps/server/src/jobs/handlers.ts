import type { AppConfig, MediaEnv } from "../config";
import type { Db } from "../db/database";
import { getSettings } from "../db/misc";
import type { Logger } from "../log";
import { evictHlsCache, getPrimaryFile } from "../media/hls";
import { probeAndUpdate } from "../media/ingest";
import { moveVideosToMisaka } from "../media/misaka";
import {
  ensureVideoSprite,
  ensureVideoThumb,
  videoSpriteReady,
  videoThumbReady,
} from "../media/previews";
import { pruneDerived } from "../scanner/prune";
import { runScan } from "../scanner/scan";
import type { EventBus } from "./bus";
import type { JobQueue } from "./queue";

export interface HandlerDeps {
  db: Db;
  config: AppConfig;
  env: MediaEnv;
  log: Logger;
  jobs: JobQueue;
  bus: EventBus;
}

const PROBE_CONCURRENCY = 5;
const PREVIEW_CONCURRENCY = 5;

async function runPool<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  const size = Math.max(1, Math.min(concurrency, items.length));
  let next = 0;
  const run = async () => {
    while (true) {
      const idx = next++;
      if (idx >= items.length) return;
      await worker(items[idx]!);
    }
  };
  await Promise.all(Array.from({ length: size }, run));
}

export function registerJobHandlers(deps: HandlerDeps): void {
  const { db, config, env, log, jobs, bus } = deps;

  jobs.register("scan", async (ctx, params) => {
    const summary = await runScan({ db, config, env, log, ctx }, { rootId: params?.rootId });
    bus.publish({ type: "library" });
    log.info(`scan complete: ${JSON.stringify(summary)}`);
  });

  jobs.register("ingest", async (ctx, params) => {
    const raw: unknown = params?.videoIds;
    const videoIds = Array.isArray(raw)
      ? raw.filter((id): id is number => Number.isInteger(id) && id > 0)
      : [];
    if (videoIds.length === 0) {
      ctx.progress(1, "Imported 0 videos");
      return;
    }

    const probeTargets: {
      videoId: number;
      fileId: number;
      filePath: string;
      sizeBytes: number;
    }[] = [];
    const previewIds: number[] = [];
    const pathByVideo = new Map<number, string>();
    for (const videoId of videoIds) {
      const pf = getPrimaryFile(db, videoId);
      if (!pf?.file) continue;
      const filePath = String(pf.file.path);
      pathByVideo.set(videoId, filePath);
      previewIds.push(videoId);
      if (!pf.file.probed_json) {
        probeTargets.push({
          videoId,
          fileId: Number(pf.file.id),
          filePath,
          sizeBytes: Number(pf.file.size_bytes),
        });
      }
    }

    const activeFiles = new Set<string>();
    let probed = 0;
    let nextProbe = 0;
    const probeWorker = async () => {
      while (true) {
        const idx = nextProbe++;
        if (idx >= probeTargets.length) return;
        ctx.throwIfAborted();
        const target = probeTargets[idx]!;
        activeFiles.add(target.filePath);
        ctx.progress(
          probeTargets.length ? 0.15 * (probed / probeTargets.length) : 0.15,
          `Probing new videos ${probed}/${probeTargets.length}`,
          [...activeFiles],
        );
        try {
          await probeAndUpdate({
            db,
            env,
            videoId: target.videoId,
            fileId: target.fileId,
            filePath: target.filePath,
            sizeBytes: target.sizeBytes,
            log,
            signal: ctx.signal,
          });
        } finally {
          activeFiles.delete(target.filePath);
        }
        probed++;
        ctx.progress(
          probeTargets.length ? 0.15 * (probed / probeTargets.length) : 0.15,
          `Probing new videos ${probed}/${probeTargets.length}`,
          [...activeFiles],
        );
      }
    };
    const probeWorkers = Math.max(1, Math.min(PROBE_CONCURRENCY, probeTargets.length));
    await Promise.all(Array.from({ length: probeWorkers }, () => probeWorker()));

    const thumbIds = previewIds.filter((videoId) => !videoThumbReady(db, config, videoId));
    let done = 0;
    await runPool(thumbIds, PREVIEW_CONCURRENCY, async (videoId) => {
      ctx.throwIfAborted();
      const filePath = pathByVideo.get(videoId);
      if (filePath) activeFiles.add(filePath);
      try {
        await ensureVideoThumb(db, config, env, videoId, ctx.signal);
      } finally {
        if (filePath) activeFiles.delete(filePath);
      }
      done++;
      ctx.progress(
        thumbIds.length ? 0.15 + 0.2 * (done / thumbIds.length) : 0.35,
        `Generating thumbnails ${done}/${thumbIds.length}`,
        [...activeFiles],
      );
    });
    const spriteIds = previewIds.filter((videoId) => !videoSpriteReady(db, config, videoId));
    done = 0;
    await runPool(spriteIds, PREVIEW_CONCURRENCY, async (videoId) => {
      ctx.throwIfAborted();
      const filePath = pathByVideo.get(videoId);
      if (filePath) activeFiles.add(filePath);
      try {
        await ensureVideoSprite(db, config, env, videoId, ctx.signal);
      } finally {
        if (filePath) activeFiles.delete(filePath);
      }
      done++;
      ctx.progress(
        spriteIds.length ? 0.35 + 0.65 * (done / spriteIds.length) : 1,
        `Generating scrub previews ${done}/${spriteIds.length}`,
        [...activeFiles],
      );
    });
    ctx.progress(1, `Imported ${videoIds.length} video${videoIds.length === 1 ? "" : "s"}`);
    bus.publish({ type: "library" });
  });

  jobs.register("thumbs-backfill", async (ctx) => {
    const rows = db
      .prepare(
        `SELECT DISTINCT v.id FROM videos v
         JOIN files f ON f.video_id = v.id AND f.is_primary = 1 AND f.status = 'present'
         WHERE v.deleted_at IS NULL AND (v.thumb_state != 'ready' OR v.thumb_key IS NULL)
         ORDER BY v.id`,
      )
      .all() as { id: number }[];
    let done = 0;
    let ok = 0;
    const activeFiles = new Set<string>();
    await runPool(rows, PREVIEW_CONCURRENCY, async (row) => {
      ctx.throwIfAborted();
      const filePath = getPrimaryFile(db, row.id)?.file?.path;
      if (filePath) activeFiles.add(filePath);
      try {
        const success = await ensureVideoThumb(db, config, env, row.id, ctx.signal, {
          force: true,
        });
        if (success) ok++;
      } finally {
        if (filePath) activeFiles.delete(filePath);
      }
      done++;
      ctx.progress(rows.length ? done / rows.length : 1, `Thumbnails ${done}/${rows.length}`, [
        ...activeFiles,
      ]);
    });
    ctx.progress(1, `Generated ${ok}/${rows.length} thumbnails`);
    bus.publish({ type: "library" });
  });

  jobs.register("sprites-backfill", async (ctx) => {
    const rows = db
      .prepare(
        `SELECT DISTINCT v.id FROM videos v
         JOIN files f ON f.video_id = v.id AND f.is_primary = 1 AND f.status = 'present'
         WHERE v.deleted_at IS NULL AND (v.sprite_state != 'ready' OR v.sprite_key IS NULL OR v.sprite_meta IS NULL)
         ORDER BY v.id`,
      )
      .all() as { id: number }[];
    let done = 0;
    let ok = 0;
    const activeFiles = new Set<string>();
    await runPool(rows, PREVIEW_CONCURRENCY, async (row) => {
      ctx.throwIfAborted();
      const filePath = getPrimaryFile(db, row.id)?.file?.path;
      if (filePath) activeFiles.add(filePath);
      try {
        const success = await ensureVideoSprite(db, config, env, row.id, ctx.signal, {
          force: true,
        });
        if (success) ok++;
      } finally {
        if (filePath) activeFiles.delete(filePath);
      }
      done++;
      ctx.progress(rows.length ? done / rows.length : 1, `Scrub previews ${done}/${rows.length}`, [
        ...activeFiles,
      ]);
    });
    ctx.progress(1, `Generated ${ok}/${rows.length} scrub previews`);
    bus.publish({ type: "library" });
  });

  jobs.register("clean", async (ctx) => {
    ctx.throwIfAborted();
    const pruned = await pruneDerived(db, config.dataDir);
    const removed = await evictHlsCache(config.dataDir, getSettings(db).cacheBudgetMb);
    ctx.progress(
      1,
      `Removed ${pruned.thumbs} thumbs, ${pruned.sprites} sprite dirs, ${removed} HLS caches`,
    );
  });

  jobs.register("move-misaka", async (ctx, params) => {
    await moveVideosToMisaka({ db, config, log }, ctx, params?.videoIds);
    bus.publish({ type: "library" });
  });
}
