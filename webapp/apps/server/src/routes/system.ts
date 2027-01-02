import type { HealthDto, ServerEvent } from "@xmo/shared";
import { filenameRuleSchema } from "@xmo/shared";
import type { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import type { AppContext } from "../bootstrap";
import { latestSchemaVersion } from "../db/migrations";
import { getSettings, updateSettings } from "../db/misc";
import { reparsePendingFiles } from "../db/pending";
import { getStats, getStorageStats } from "../db/stats";
import { checkTool } from "../media/exec";
import { badRequest, idParam, jsonBody, notFound } from "./helpers";

const settingsPatchSchema = z.object({
  watchEnabled: z.boolean().optional(),
  cacheBudgetMb: z.number().int().min(128).max(65536).optional(),
  autoplay: z.boolean().optional(),
  defaultVolume: z.number().min(0).max(1).optional(),
  ignorePatterns: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
  reviewNewFiles: z.boolean().optional(),
  filenameRules: z.array(filenameRuleSchema).max(50).optional(),
});

export function registerSystemRoutes(app: Hono, ctx: AppContext): void {
  app.get("/api/health", async (c) => {
    const [ffmpeg, ffprobe] = await Promise.all([
      checkTool(ctx.env.ffmpegPath),
      checkTool(ctx.env.ffprobePath),
    ]);
    const health: HealthDto = {
      ok: true,
      version: "0.22.0",
      dbVersion: latestSchemaVersion,
      ffmpeg,
      ffprobe,
      storage: getStorageStats(ctx.db),
      activeJob: ctx.jobs.activeJob(),
      activeJobs: ctx.jobs.activeJobs(),
    };
    return c.json(health);
  });

  app.get("/api/stats", (c) => c.json(getStats(ctx.db)));

  app.get("/api/settings", (c) => c.json(getSettings(ctx.db)));

  app.patch("/api/settings", async (c) => {
    const body = await jsonBody(c, settingsPatchSchema);
    const settings = updateSettings(ctx.db, body);
    if (body.watchEnabled !== undefined || body.ignorePatterns !== undefined) {
      ctx.onSettingsChanged?.();
    }
    if (body.filenameRules !== undefined) {
      await reparsePendingFiles(ctx.db, settings.filenameRules);
      ctx.bus.publish({ type: "library" });
    }
    return c.json(settings);
  });

  app.get("/api/jobs", (c) => {
    const raw = Number(c.req.query("limit") ?? 20);
    const limit = Number.isFinite(raw) ? Math.min(100, Math.max(1, Math.floor(raw))) : 20;
    return c.json(ctx.jobs.list(limit));
  });

  app.get("/api/jobs/:id", (c) => {
    const job = ctx.jobs.get(idParam(c));
    if (!job) throw notFound("Job not found");
    return c.json(job);
  });

  app.post("/api/jobs/:id/cancel", (c) => {
    const id = idParam(c);
    if (!ctx.jobs.cancel(id)) throw badRequest("Job is not queued or running");
    return c.json(ctx.jobs.get(id));
  });

  app.get("/api/events", (c) => {
    return streamSSE(c, async (stream) => {
      let closed = false;
      let unsubscribe = () => {};
      stream.onAbort(() => {
        closed = true;
        unsubscribe();
      });
      try {
        const hello: ServerEvent = { type: "hello" };
        await stream.writeSSE({ event: "message", data: JSON.stringify(hello) });
        if (!closed) {
          unsubscribe = ctx.bus.subscribe((event) => {
            if (closed) return;
            void stream.writeSSE({ event: "message", data: JSON.stringify(event) }).catch(() => {
              closed = true;
              unsubscribe();
            });
          });
        }
        while (!closed) {
          await stream.sleep(15000);
          if (closed) break;
          try {
            await stream.writeSSE({ event: "ping", data: "{}" });
          } catch {
            closed = true;
          }
        }
      } finally {
        closed = true;
        unsubscribe();
      }
    });
  });
}
