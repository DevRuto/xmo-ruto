import fs from "node:fs";
import path from "node:path";
import { applyFilenameMapping, decodeVideoFilter } from "@xmo/shared";
import type { Hono } from "hono";
import { z } from "zod";
import type { AppContext } from "../bootstrap";
import { nowIso } from "../db/database";
import { getSettings, listRootPaths } from "../db/misc";
import {
  addVideoProgress,
  bulkUpdateVideos,
  createMarker,
  deleteMarker,
  getVideoDetail,
  getVideoSummary,
  listVideos,
  markVideoPlayed,
  setVideoCreators,
  setVideoTags,
  similarVideos,
  updateMarker,
  updateVideo,
} from "../db/videos";
import { quickHash } from "../media/hash";
import { buildPlaybackInfo } from "../media/hls";
import { isPathInside, normalizeRootPath } from "../paths";
import {
  badRequest,
  conflict,
  httpError,
  idParam,
  isForeignKeyError,
  isUniqueError,
  jsonBody,
  notFound,
} from "./helpers";

const patchVideoSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  code: z.string().trim().max(120).optional(),
  details: z.string().max(20000).optional(),
  recordedAt: z.string().nullable().optional(),
  rating: z.number().int().min(0).max(5).optional(),
  favorite: z.boolean().optional(),
  tagIds: z.array(z.number().int().positive()).max(500).optional(),
  creatorIds: z.array(z.number().int().positive()).max(500).optional(),
});

const filePathSchema = z.object({
  path: z.string().trim().min(1).max(2000),
});

const bulkSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(5000),
  addTagIds: z.array(z.number().int().positive()).max(200).optional(),
  removeTagIds: z.array(z.number().int().positive()).max(200).optional(),
  addCollectionId: z.number().int().positive().optional(),
  removeCollectionId: z.number().int().positive().optional(),
  rating: z.number().int().min(0).max(5).optional(),
  favorite: z.boolean().optional(),
});

const progressSchema = z.object({
  positionMs: z
    .number()
    .min(0)
    .max(24 * 60 * 60 * 1000),
  completed: z.boolean().optional(),
});

const markerCreateSchema = z.object({
  startMs: z
    .number()
    .min(0)
    .max(24 * 60 * 60 * 1000),
  endMs: z
    .number()
    .min(0)
    .max(24 * 60 * 60 * 1000)
    .nullable()
    .optional(),
  title: z.string().max(200).optional(),
  tagId: z.number().int().positive().nullable().optional(),
});

const markerPatchSchema = z.object({
  startMs: z
    .number()
    .min(0)
    .max(24 * 60 * 60 * 1000)
    .optional(),
  endMs: z
    .number()
    .min(0)
    .max(24 * 60 * 60 * 1000)
    .nullable()
    .optional(),
  title: z.string().max(200).optional(),
  tagId: z.number().int().positive().nullable().optional(),
});

function normalizeRecordedAt(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value.trim() === "") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw badRequest("recordedAt must be a valid date/time");
  return date.toISOString();
}

function requireVideo(ctx: AppContext, id: number) {
  const video = getVideoDetail(ctx.db, id);
  if (!video) throw notFound("Video not found");
  return video;
}

export function registerVideoRoutes(app: Hono, ctx: AppContext): void {
  app.get("/api/videos", (c) => {
    const filter = decodeVideoFilter(c.req.query());
    return c.json(listVideos(ctx.db, filter));
  });

  app.post("/api/videos/bulk", async (c) => {
    const body = await jsonBody(c, bulkSchema);
    const ids = [...new Set(body.ids)];
    const chunkSize = 100;
    let updated = 0;
    for (let index = 0; index < ids.length; index += chunkSize) {
      updated += bulkUpdateVideos(ctx.db, ids.slice(index, index + chunkSize), body);
      if (index + chunkSize < ids.length) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    }
    return c.json({ updated });
  });

  app.get("/api/videos/:id", (c) => {
    const video = requireVideo(ctx, idParam(c));
    return c.json(video);
  });

  app.patch("/api/videos/:id", async (c) => {
    const id = idParam(c);
    const body = await jsonBody(c, patchVideoSchema);
    requireVideo(ctx, id);
    const recordedAt = normalizeRecordedAt(body.recordedAt);
    updateVideo(ctx.db, id, {
      title: body.title,
      code: body.code,
      details: body.details,
      recordedAt,
      rating: body.rating,
      favorite: body.favorite,
    });
    if (body.tagIds !== undefined) setVideoTags(ctx.db, id, body.tagIds);
    if (body.creatorIds !== undefined) setVideoCreators(ctx.db, id, body.creatorIds);
    return c.json(requireVideo(ctx, id));
  });

  app.patch("/api/videos/:id/files/:fileId", async (c) => {
    const videoId = idParam(c);
    const fileId = idParam(c, "fileId");
    requireVideo(ctx, videoId);
    const body = await jsonBody(c, filePathSchema);
    if (body.path.includes("\0")) throw badRequest("Invalid file path");
    if (!path.isAbsolute(body.path)) throw badRequest("File path must be absolute");
    const normalized = normalizeRootPath(body.path);
    const roots = listRootPaths(ctx.db);
    if (!roots.some((root) => isPathInside(root, normalized))) {
      throw badRequest("File path must be inside a configured library root");
    }
    const file = ctx.db
      .prepare(
        "SELECT id, is_primary, size_bytes, quick_hash FROM files WHERE id = ? AND video_id = ?",
      )
      .get(fileId, videoId) as
      | { id: number; is_primary: number; size_bytes: number; quick_hash: string | null }
      | undefined;
    if (!file) throw notFound("File not found");
    const taken = ctx.db
      .prepare("SELECT id FROM files WHERE path = ? AND id != ?")
      .get(normalized, fileId) as { id: number } | undefined;
    if (taken) throw conflict("Another file already uses that path");
    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(normalized);
    } catch {
      throw badRequest("File does not exist at path");
    }
    if (!stat.isFile()) throw badRequest("Path is not a file");
    const hash = await quickHash(normalized, stat.size);
    if (
      stat.size !== Number(file.size_bytes) ||
      (file.quick_hash !== null && hash !== file.quick_hash)
    ) {
      throw badRequest("File at path does not match the recorded size and hash");
    }
    const now = nowIso();
    try {
      ctx.db
        .prepare(
          "UPDATE files SET path = ?, size_bytes = ?, mtime_ms = ?, quick_hash = ?, status = 'present', updated_at = ? WHERE id = ?",
        )
        .run(normalized, stat.size, Math.round(stat.mtimeMs), hash, now, fileId);
    } catch (err) {
      if (isUniqueError(err)) throw conflict("Another file already uses that path");
      throw err;
    }
    if (file.is_primary) {
      ctx.db
        .prepare("UPDATE videos SET size_bytes = ?, updated_at = ? WHERE id = ?")
        .run(stat.size, now, videoId);
    }
    ctx.bus.publish({ type: "library" });
    return c.json(requireVideo(ctx, videoId));
  });

  app.delete("/api/videos/:id", (c) => {
    const id = idParam(c);
    const video = ctx.db
      .prepare("SELECT id FROM videos WHERE id = ? AND deleted_at IS NULL")
      .get(id);
    if (!video) throw notFound("Video not found");
    const job = ctx.jobs.enqueue("trash-video", { videoId: id });
    return c.json(job, 202);
  });

  app.post("/api/videos/:id/progress", async (c) => {
    const id = idParam(c);
    const body = await jsonBody(c, progressSchema);
    const video = addVideoProgress(ctx.db, id, body);
    if (!video) throw notFound("Video not found");
    return c.json(video);
  });

  app.post("/api/videos/:id/played", (c) => {
    const id = idParam(c);
    const video = markVideoPlayed(ctx.db, id);
    if (!video) throw notFound("Video not found");
    return c.json(video);
  });

  app.post("/api/videos/:id/reparse", (c) => {
    const id = idParam(c);
    const video = requireVideo(ctx, id);
    const primary = video.files.find((file) => file.isPrimary) ?? video.files[0];
    if (!primary) throw badRequest("Video has no file to parse");
    const mapping = applyFilenameMapping(primary.path, getSettings(ctx.db).filenameRules);
    updateVideo(ctx.db, id, {
      title: mapping.title,
      code: mapping.code,
      recordedAt: mapping.recordedAt,
    });
    ctx.bus.publish({ type: "library" });
    return c.json(requireVideo(ctx, id));
  });

  app.get("/api/videos/:id/similar", (c) => {
    const id = idParam(c);
    requireVideo(ctx, id);
    return c.json({ items: similarVideos(ctx.db, id) });
  });

  app.get("/api/videos/:id/playback", (c) => {
    const id = idParam(c);
    const summary = getVideoSummary(ctx.db, id);
    if (!summary) throw notFound("Video not found");
    const raw = (c.req.query("forceHls") ?? "").toLowerCase();
    const forceHls = raw === "1" || raw === "true";
    const nativeRaw = (c.req.query("native") ?? "").toLowerCase();
    const native = nativeRaw === "1" || nativeRaw === "true";
    const info = buildPlaybackInfo(ctx.db, id, { forceHls, native });
    if (!info) throw httpError(404, "No playable file is present for this video");
    return c.json(info);
  });

  // -------------------------------------------------------------------------
  // Markers (nested create under video, then flat update/delete)
  // -------------------------------------------------------------------------

  app.post("/api/videos/:id/markers", async (c) => {
    const videoId = idParam(c);
    requireVideo(ctx, videoId);
    const body = await jsonBody(c, markerCreateSchema);
    try {
      return c.json(
        createMarker(ctx.db, videoId, {
          startMs: body.startMs,
          endMs: body.endMs ?? null,
          title: body.title ?? "",
          tagId: body.tagId ?? null,
        }),
        201,
      );
    } catch (err) {
      if (isForeignKeyError(err)) throw badRequest("Unknown tag");
      throw err;
    }
  });

  app.patch("/api/markers/:id", async (c) => {
    const id = idParam(c);
    const body = await jsonBody(c, markerPatchSchema);
    try {
      const marker = updateMarker(ctx.db, id, body);
      if (!marker) throw notFound("Marker not found");
      return c.json(marker);
    } catch (err) {
      if (isForeignKeyError(err)) throw badRequest("Unknown tag");
      throw err;
    }
  });

  app.delete("/api/markers/:id", (c) => {
    const id = idParam(c);
    if (!deleteMarker(ctx.db, id)) throw notFound("Marker not found");
    return c.json({ ok: true });
  });
}
