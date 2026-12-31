import fs from "node:fs";
import type { Hono } from "hono";
import { z } from "zod";
import type { AppContext } from "../bootstrap";
import { getFolderTree } from "../db/folders";
import { addRoot, findRootByPath, getRoot, listRoots, removeRoot, updateRoot } from "../db/misc";
import { normalizeRootPath } from "../paths";
import { badRequest, conflict, idParam, jsonBody, notFound } from "./helpers";

const addRootSchema = z.object({
  path: z.string().trim().min(1).max(2000),
  name: z.string().trim().max(120).optional(),
});

const patchRootSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  scanEnabled: z.boolean().optional(),
});

const scanSchema = z.object({
  rootId: z.number().int().positive().optional(),
});

const maintenanceSchema = z.object({
  task: z.enum(["thumbs", "sprites", "clean"]),
});

const MAINTENANCE_JOBS = {
  thumbs: "thumbs-backfill",
  sprites: "sprites-backfill",
  clean: "clean",
} as const;

export function registerLibraryRoutes(app: Hono, ctx: AppContext): void {
  app.get("/api/library/roots", (c) => c.json(listRoots(ctx.db)));

  app.get("/api/library/folders", (c) => c.json(getFolderTree(ctx.db)));

  app.post("/api/library/roots", async (c) => {
    const body = await jsonBody(c, addRootSchema);
    const normalized = normalizeRootPath(body.path);
    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(normalized);
    } catch {
      throw badRequest(`Folder does not exist: ${normalized}`);
    }
    if (!stat.isDirectory()) throw badRequest("Path is not a folder");
    if (findRootByPath(ctx.db, normalized)) throw conflict("That folder is already a library root");
    const root = addRoot(ctx.db, normalized, body.name);
    ctx.onRootsChanged?.();
    ctx.bus.publish({ type: "library" });
    return c.json(root, 201);
  });

  app.patch("/api/library/roots/:id", async (c) => {
    const id = idParam(c);
    const body = await jsonBody(c, patchRootSchema);
    const updated = updateRoot(ctx.db, id, body);
    if (!updated) throw notFound("Library root not found");
    ctx.onRootsChanged?.();
    ctx.bus.publish({ type: "library" });
    return c.json(updated);
  });

  app.delete("/api/library/roots/:id", (c) => {
    const id = idParam(c);
    if (getRoot(ctx.db, id)?.kind === "misaka") {
      throw badRequest("The Misaka folder is managed by the server and cannot be removed");
    }
    if (!removeRoot(ctx.db, id)) throw notFound("Library root not found");
    ctx.onRootsChanged?.();
    ctx.bus.publish({ type: "library" });
    return c.json({ ok: true });
  });

  app.post("/api/library/scan", async (c) => {
    const body = await jsonBody(c, scanSchema);
    if (body.rootId !== undefined && !getRoot(ctx.db, body.rootId)) {
      throw notFound("Library root not found");
    }
    const job = ctx.jobs.enqueue("scan", body.rootId !== undefined ? { rootId: body.rootId } : {});
    return c.json(job, 202);
  });

  app.post("/api/library/maintenance", async (c) => {
    const body = await jsonBody(c, maintenanceSchema);
    const job = ctx.jobs.enqueue(MAINTENANCE_JOBS[body.task]);
    return c.json(job, 202);
  });
}
