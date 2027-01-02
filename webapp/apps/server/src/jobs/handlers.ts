import { availableParallelism } from "node:os";
import type { AppConfig, MediaEnv } from "../config";
import type { Db } from "../db/database";
import { getSettings } from "../db/misc";
import { deleteCreator, getCreator } from "../db/taxonomy";
import type { Logger } from "../log";
import { deleteCreatorImageFile } from "../media/creatorImages";
import { evictHlsCache, getPrimaryFile } from "../media/hls";
import { probeAndUpdate } from "../media/ingest";
import { moveVideosToMisaka } from "../media/misaka";
import {
  ensureVideoSprite,
  ensureVideoThumb,
  videoSpriteReady,
  videoThumbReady,
} from "../media/previews";
import { deleteTrashedVideo, deleteVideoPermanently, trashVideo } from "../media/trash";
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

const CPU_COUNT = Math.max(1, availableParallelism());
const PROBE_CONCURRENCY = Math.max(1, Math.min(5, CPU_COUNT));
const PREVIEW_CONCURRENCY = Math.max(1, Math.min(5, CPU_COUNT - 1));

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
      ? [...new Set(raw.filter((id): id is number => Number.isInteger(id) && id > 0))]
      : [];
    if (videoIds.length === 0) {
      ctx.progress(1, "Imported 0 videos");
      return;
    }
    ctx.progress(0, `Preparing ${videoIds.length} videos`, []);

    const probeTargets: {
      videoId: number;
      fileId: number;
      filePath: string;
      sizeBytes: number;
    }[] = [];
    const previewIds: number[] = [];
    const pathByVideo = new Map<number, string>();
    for (const videoId of videoIds) {
      ctx.throwIfAborted();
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
    const activeSuffix = () => (activeFiles.size > 0 ? ` — ${activeFiles.size} active` : "");

    let probed = 0;
    let nextProbe = 0;
    const probeMessage = () =>
      `Probing new videos ${probed}/${probeTargets.length}${activeSuffix()}`;
    const probeWorker = async () => {
      while (true) {
        const idx = nextProbe++;
        if (idx >= probeTargets.length) return;
        ctx.throwIfAborted();
        const target = probeTargets[idx]!;
        activeFiles.add(target.filePath);
        ctx.progress(
          probeTargets.length ? 0.15 * (probed / probeTargets.length) : 0.15,
          probeMessage(),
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
          probeMessage(),
          [...activeFiles],
        );
      }
    };
    if (probeTargets.length > 0) ctx.progress(0, probeMessage(), []);
    const probeWorkers = Math.max(1, Math.min(PROBE_CONCURRENCY, probeTargets.length));
    await Promise.all(Array.from({ length: probeWorkers }, () => probeWorker()));
    ctx.throwIfAborted();

    const thumbIds = previewIds.filter((videoId) => !videoThumbReady(db, config, videoId));
    let thumbsDone = 0;
    let thumbFailures = 0;
    const thumbMessage = () =>
      `Generating thumbnails ${thumbsDone}/${thumbIds.length}${activeSuffix()}`;
    if (thumbIds.length > 0) ctx.progress(0.15, thumbMessage(), []);
    await runPool(thumbIds, PREVIEW_CONCURRENCY, async (videoId) => {
      ctx.throwIfAborted();
      const filePath = pathByVideo.get(videoId);
      if (filePath) activeFiles.add(filePath);
      ctx.progress(
        thumbIds.length ? 0.15 + 0.2 * (thumbsDone / thumbIds.length) : 0.35,
        thumbMessage(),
        [...activeFiles],
      );
      try {
        const ok = await ensureVideoThumb(db, config, env, videoId, ctx.signal);
        if (!ok) thumbFailures++;
      } finally {
        if (filePath) activeFiles.delete(filePath);
      }
      thumbsDone++;
      ctx.progress(
        thumbIds.length ? 0.15 + 0.2 * (thumbsDone / thumbIds.length) : 0.35,
        thumbMessage(),
        [...activeFiles],
      );
    });
    ctx.throwIfAborted();

    const spriteIds = previewIds.filter((videoId) => !videoSpriteReady(db, config, videoId));
    let spritesDone = 0;
    let spriteFailures = 0;
    const spriteMessage = () =>
      `Generating scrub previews ${spritesDone}/${spriteIds.length}${activeSuffix()}`;
    if (spriteIds.length > 0) ctx.progress(0.35, spriteMessage(), []);
    await runPool(spriteIds, PREVIEW_CONCURRENCY, async (videoId) => {
      ctx.throwIfAborted();
      const filePath = pathByVideo.get(videoId);
      if (filePath) activeFiles.add(filePath);
      ctx.progress(
        spriteIds.length ? 0.35 + 0.65 * (spritesDone / spriteIds.length) : 1,
        spriteMessage(),
        [...activeFiles],
      );
      try {
        const ok = await ensureVideoSprite(db, config, env, videoId, ctx.signal);
        if (!ok) spriteFailures++;
      } finally {
        if (filePath) activeFiles.delete(filePath);
      }
      spritesDone++;
      ctx.progress(
        spriteIds.length ? 0.35 + 0.65 * (spritesDone / spriteIds.length) : 1,
        spriteMessage(),
        [...activeFiles],
      );
    });

    const failures: string[] = [];
    if (thumbFailures > 0) {
      failures.push(`${thumbFailures} thumbnail${thumbFailures === 1 ? "" : "s"} failed`);
    }
    if (spriteFailures > 0) {
      failures.push(`${spriteFailures} scrub preview${spriteFailures === 1 ? "" : "s"} failed`);
    }
    const summary = `Imported ${videoIds.length} video${videoIds.length === 1 ? "" : "s"}${failures.length ? ` (${failures.join(", ")})` : ""}`;
    if (failures.length > 0) log.warn(`ingest: ${summary}`);
    ctx.progress(1, summary);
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

  jobs.register("trash-video", async (ctx, params) => {
    const videoId = Number(params?.videoId);
    if (!Number.isInteger(videoId) || videoId <= 0) {
      throw new Error("Invalid video id");
    }
    const row = db
      .prepare("SELECT id, title FROM videos WHERE id = ? AND deleted_at IS NULL")
      .get(videoId) as { id: number; title: string } | undefined;
    if (!row) {
      ctx.progress(1, "Video already flagged for deletion");
      return;
    }
    ctx.progress(0.1, `Flagging “${row.title}” for deletion`);
    ctx.throwIfAborted();
    await trashVideo(db, videoId);
    ctx.progress(1, `Flagged “${row.title}” for deletion`);
    bus.publish({ type: "library" });
  });

  jobs.register("delete-video", async (ctx, params) => {
    const videoId = Number(params?.videoId);
    if (!Number.isInteger(videoId) || videoId <= 0) {
      throw new Error("Invalid video id");
    }
    const row = db.prepare("SELECT id, title, deleted_at FROM videos WHERE id = ?").get(videoId) as
      | { id: number; title: string; deleted_at: string | null }
      | undefined;
    if (!row) {
      ctx.progress(1, "Video already deleted");
      return;
    }
    if (row.deleted_at === null) {
      ctx.progress(1, "Video was restored; delete cancelled");
      return;
    }
    ctx.progress(0.1, `Deleting “${row.title}”`);
    ctx.throwIfAborted();
    await deleteVideoPermanently(db, config, videoId, log);
    await pruneDerived(db, config.dataDir);
    ctx.progress(1, `Deleted “${row.title}”`);
    bus.publish({ type: "library" });
  });

  jobs.register("empty-trash", async (ctx) => {
    const rows = db
      .prepare("SELECT id, title FROM videos WHERE deleted_at IS NOT NULL ORDER BY id")
      .all() as { id: number; title: string }[];
    const total = rows.length;
    if (total === 0) {
      ctx.progress(1, "Trash is already empty");
      return;
    }
    let deleted = 0;
    for (let index = 0; index < total; index++) {
      ctx.throwIfAborted();
      const row = rows[index]!;
      ctx.progress(
        total ? index / total : 0,
        `Deleting videos ${index + 1}/${total} — ${row.title}`,
      );
      if (await deleteTrashedVideo(db, config, Number(row.id), log)) deleted++;
    }
    ctx.progress(0.95, "Cleaning preview caches");
    await pruneDerived(db, config.dataDir);
    ctx.progress(1, `Deleted ${deleted} video${deleted === 1 ? "" : "s"} from trash`);
    bus.publish({ type: "library" });
  });

  jobs.register("delete-creator", async (ctx, params) => {
    const creatorId = Number(params?.creatorId);
    if (!Number.isInteger(creatorId) || creatorId <= 0) {
      throw new Error("Invalid creator id");
    }
    const creator = getCreator(db, creatorId);
    if (!creator) {
      ctx.progress(1, "Creator already deleted");
      return;
    }
    if (params?.deleteVideos === false) {
      ctx.progress(0.5, `Deleting creator ${creator.name}`);
      ctx.throwIfAborted();
      await deleteCreatorImageFile(config, creatorId, creator.imageKey);
      deleteCreator(db, creatorId);
      await pruneDerived(db, config.dataDir);
      ctx.progress(1, `Deleted creator ${creator.name}`);
      bus.publish({ type: "library" });
      return;
    }
    const rows = db
      .prepare(
        `SELECT DISTINCT v.id, v.title FROM videos v
         JOIN video_creators vc ON vc.video_id = v.id
         WHERE vc.creator_id = ? ORDER BY v.id`,
      )
      .all(creatorId) as { id: number; title: string }[];
    const total = rows.length;
    let deleted = 0;
    for (let index = 0; index < total; index++) {
      ctx.throwIfAborted();
      const row = rows[index]!;
      ctx.progress(
        total ? index / total : 0,
        `Deleting videos ${index + 1}/${total} — ${row.title}`,
      );
      if (await deleteVideoPermanently(db, config, Number(row.id), log)) deleted++;
    }
    ctx.progress(total ? 0.95 : 0.5, "Deleting creator");
    await deleteCreatorImageFile(config, creatorId, creator.imageKey);
    deleteCreator(db, creatorId);
    await pruneDerived(db, config.dataDir);
    ctx.progress(
      1,
      `Deleted ${deleted} video${deleted === 1 ? "" : "s"} and creator ${creator.name}`,
    );
    bus.publish({ type: "library" });
  });
}
