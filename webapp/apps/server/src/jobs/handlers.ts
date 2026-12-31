import type { AppConfig, MediaEnv } from "../config";
import type { Db } from "../db/database";
import { getSettings } from "../db/misc";
import type { Logger } from "../log";
import { evictHlsCache } from "../media/hls";
import { ingestVideo } from "../media/ingest";
import { ensureVideoSprite, ensureVideoThumb } from "../media/previews";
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
    let done = 0;
    for (const videoId of videoIds) {
      ctx.throwIfAborted();
      await ingestVideo({ db, config, env, log, videoId, signal: ctx.signal });
      done++;
      ctx.progress(
        videoIds.length ? done / videoIds.length : 1,
        `Importing new videos ${done}/${videoIds.length}`,
      );
    }
    ctx.progress(1, `Imported ${done} video${done === 1 ? "" : "s"}`);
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
    for (const row of rows) {
      ctx.throwIfAborted();
      const success = await ensureVideoThumb(db, config, env, row.id, ctx.signal, { force: true });
      if (success) ok++;
      done++;
      ctx.progress(rows.length ? done / rows.length : 1, `Thumbnails ${done}/${rows.length}`);
    }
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
    for (const row of rows) {
      ctx.throwIfAborted();
      const success = await ensureVideoSprite(db, config, env, row.id, ctx.signal, { force: true });
      if (success) ok++;
      done++;
      ctx.progress(rows.length ? done / rows.length : 1, `Scrub previews ${done}/${rows.length}`);
    }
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
}
