import type { Hono } from "hono";
import type { AppContext } from "../bootstrap";
import { getMisakaRoot } from "../db/misc";
import { getCreator } from "../db/taxonomy";
import { getVideoSummary } from "../db/videos";
import {
  getMisakaOverview,
  getMisakaStatus,
  movableVideoIds,
  presentVideoFiles,
  recoverMisakaState,
} from "../media/misaka";
import { badRequest, idParam, notFound } from "./helpers";

export function registerMisakaRoutes(app: Hono, ctx: AppContext): void {
  app.get("/api/misaka/status", (c) => c.json(getMisakaStatus(ctx.db, ctx.config)));

  app.get("/api/misaka/overview", (c) => c.json(getMisakaOverview(ctx.db, ctx.config)));

  app.post("/api/misaka/check", (c) => {
    if (!ctx.config.misakaDir && !getMisakaRoot(ctx.db)) {
      throw badRequest("Misaka storage is not configured on the server (XMO_MISAKA_DIR)");
    }
    const { report, changed } = recoverMisakaState(
      { db: ctx.db, config: ctx.config, log: ctx.log },
      { reason: "manual" },
    );
    if (changed) ctx.bus.publish({ type: "library" });
    return c.json(report);
  });

  app.post("/api/videos/:id/move-to-misaka", (c) => {
    if (!ctx.config.misakaDir) {
      throw badRequest("Misaka storage is not configured on the server (XMO_MISAKA_DIR)");
    }
    const id = idParam(c);
    const video = getVideoSummary(ctx.db, id);
    if (!video) throw notFound("Video not found");
    if (!presentVideoFiles(ctx.db, [id]).length) {
      throw badRequest("No playable file is present for this video");
    }
    if (!movableVideoIds(ctx.db, ctx.config.misakaDir, [id]).length) {
      throw badRequest("Video is already on Misaka");
    }
    const job = ctx.jobs.enqueue("move-misaka", { videoIds: [id] });
    return c.json(job, 202);
  });

  app.post("/api/creators/:id/move-to-misaka", (c) => {
    if (!ctx.config.misakaDir) {
      throw badRequest("Misaka storage is not configured on the server (XMO_MISAKA_DIR)");
    }
    const id = idParam(c);
    if (!getCreator(ctx.db, id)) throw notFound("Creator not found");
    const rows = ctx.db
      .prepare(
        `SELECT DISTINCT v.id FROM videos v
         JOIN video_creators vc ON vc.creator_id = ?
         WHERE v.deleted_at IS NULL ORDER BY v.id`,
      )
      .all(id) as { id: number }[];
    const videoIds = rows.map((row) => Number(row.id));
    if (!videoIds.length) throw badRequest("This creator has no videos");
    const movable = movableVideoIds(ctx.db, ctx.config.misakaDir, videoIds);
    if (!movable.length) throw badRequest("Nothing to move — videos are already on Misaka");
    const job = ctx.jobs.enqueue("move-misaka", { videoIds: movable });
    return c.json(job, 202);
  });
}
