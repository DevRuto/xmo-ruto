import type { PendingFileDto } from "@xmo/shared";
import type { Hono } from "hono";
import { z } from "zod";
import type { AppContext } from "../bootstrap";
import { getSettings } from "../db/misc";
import {
  acceptPendingFile,
  getPendingFile,
  ignoreAllPending,
  ignorePendingFile,
  listPendingFiles,
  reparsePendingFiles,
  restorePendingFile,
  updatePendingDraft,
} from "../db/pending";
import { ingestVideo } from "../media/ingest";
import { badRequest, conflict, idParam, isUniqueError, jsonBody, notFound } from "./helpers";

const draftSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  code: z.string().trim().max(120).optional(),
  performers: z.array(z.string().trim().min(1).max(120)).max(100).optional(),
  recordedAt: z.string().nullable().optional(),
});

const acceptSchema = draftSchema.omit({ recordedAt: true });

const acceptAllSchema = z.object({
  onlyMatched: z.boolean().optional(),
});

function normalizeRecordedAt(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value.trim() === "") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw badRequest("recordedAt must be a valid date/time");
  return date.toISOString();
}

function cleanDraft(body: z.infer<typeof draftSchema>): {
  title?: string;
  code?: string;
  performers?: string[];
  recordedAt?: string | null;
} {
  const out: {
    title?: string;
    code?: string;
    performers?: string[];
    recordedAt?: string | null;
  } = {};
  if (body.title !== undefined) out.title = body.title;
  if (body.code !== undefined) out.code = body.code;
  if (body.performers !== undefined) {
    out.performers = [
      ...new Set(body.performers.map((name) => name.trim().replace(/\s+/g, " ")).filter(Boolean)),
    ];
  }
  if (body.recordedAt !== undefined) out.recordedAt = normalizeRecordedAt(body.recordedAt);
  return out;
}

export function registerPendingRoutes(app: Hono, ctx: AppContext): void {
  app.get("/api/pending", (c) => {
    const raw = c.req.query("includeIgnored");
    const includeIgnored = raw === "1" || raw === "true";
    return c.json(listPendingFiles(ctx.db, includeIgnored));
  });

  app.post("/api/pending/reparse", async (c) => {
    const updated = await reparsePendingFiles(ctx.db, getSettings(ctx.db).filenameRules);
    ctx.bus.publish({ type: "library" });
    return c.json({ updated });
  });

  app.post("/api/pending/ignore-all", (c) => {
    const ignored = ignoreAllPending(ctx.db);
    ctx.bus.publish({ type: "library" });
    return c.json({ ignored });
  });

  app.post("/api/pending/accept-all", async (c) => {
    const body = await jsonBody(c, acceptAllSchema);
    const pending = listPendingFiles(ctx.db, false).filter(
      (item) => !body.onlyMatched || item.matched,
    );
    const accepted: PendingFileDto[] = [];
    const videoIds: number[] = [];
    let processed = 0;
    for (const item of pending) {
      if (processed > 0 && processed % 25 === 0) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      processed++;
      let result: ReturnType<typeof acceptPendingFile> = null;
      try {
        result = acceptPendingFile(ctx.db, item.id);
      } catch (err) {
        if (isUniqueError(err)) continue;
        throw err;
      }
      if (!result) continue;
      accepted.push(item);
      videoIds.push(result.videoId);
    }
    const job = videoIds.length > 0 ? ctx.jobs.enqueue("ingest", { videoIds }) : null;
    ctx.bus.publish({ type: "library" });
    return c.json({ accepted: accepted.length, videoIds, job });
  });

  app.patch("/api/pending/:id", async (c) => {
    const id = idParam(c);
    const body = await jsonBody(c, draftSchema);
    const updated = updatePendingDraft(ctx.db, id, cleanDraft(body));
    if (!updated) throw notFound("Pending file not found");
    ctx.bus.publish({ type: "library" });
    return c.json(updated);
  });

  app.post("/api/pending/:id/accept", async (c) => {
    const id = idParam(c);
    const body = await jsonBody(c, acceptSchema);
    const item = getPendingFile(ctx.db, id);
    if (!item || item.ignored) throw notFound("Pending file not found");
    if (body.title !== undefined || body.code !== undefined || body.performers !== undefined) {
      updatePendingDraft(ctx.db, id, cleanDraft(body));
    }
    let accepted: ReturnType<typeof acceptPendingFile> = null;
    try {
      accepted = acceptPendingFile(ctx.db, id);
    } catch (err) {
      if (isUniqueError(err)) throw conflict("That file is already in the library");
      throw err;
    }
    if (!accepted) throw notFound("Pending file not found");
    await ingestVideo({
      db: ctx.db,
      config: ctx.config,
      env: ctx.env,
      log: ctx.log,
      videoId: accepted.videoId,
      signal: c.req.raw.signal,
    });
    ctx.bus.publish({ type: "library" });
    return c.json({ videoId: accepted.videoId, fileId: accepted.fileId, path: accepted.path });
  });

  app.post("/api/pending/:id/ignore", (c) => {
    const id = idParam(c);
    if (!ignorePendingFile(ctx.db, id)) throw notFound("Pending file not found");
    ctx.bus.publish({ type: "library" });
    return c.json({ ok: true });
  });

  app.post("/api/pending/:id/restore", (c) => {
    const id = idParam(c);
    const restored = restorePendingFile(ctx.db, id, getSettings(ctx.db).filenameRules);
    if (!restored) throw notFound("Pending file not found");
    ctx.bus.publish({ type: "library" });
    return c.json(restored);
  });
}
