import type { Hono } from "hono";
import type { AppContext } from "../bootstrap";
import { deleteTrashedVideo, listTrash, restoreTrashedVideo } from "../media/trash";
import { conflict, idParam, notFound } from "./helpers";

export function registerTrashRoutes(app: Hono, ctx: AppContext): void {
  app.get("/api/trash", (c) => c.json(listTrash(ctx.db)));

  app.post("/api/trash/:id/restore", async (c) => {
    const id = idParam(c);
    const result = await restoreTrashedVideo(ctx.db, ctx.config, id);
    if (result === "not-found") throw notFound("Trashed video not found");
    if (result === "conflict") {
      throw conflict("The original file path is already occupied. Move or remove that file first.");
    }
    ctx.bus.publish({ type: "library" });
    return c.json({ ok: true });
  });

  app.delete("/api/trash/:id", async (c) => {
    const id = idParam(c);
    if (!(await deleteTrashedVideo(ctx.db, ctx.config, id))) {
      throw notFound("Trashed video not found");
    }
    ctx.bus.publish({ type: "library" });
    return c.json({ ok: true });
  });
}
