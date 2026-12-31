import type { Hono } from "hono";
import { z } from "zod";
import { requireAccountAuth } from "../auth";
import type { AppContext } from "../bootstrap";
import { createApiKey, deleteApiKey, listApiKeys } from "../db/auth";
import { idParam, jsonBody, notFound } from "./helpers";

const createKeySchema = z.object({
  name: z.string().trim().min(1).max(80),
});

export function registerKeyRoutes(app: Hono, ctx: AppContext): void {
  app.get("/api/keys", (c) => {
    const auth = requireAccountAuth(c);
    return c.json(listApiKeys(ctx.db, auth.user.id));
  });

  app.post("/api/keys", async (c) => {
    const auth = requireAccountAuth(c);
    const body = await jsonBody(c, createKeySchema);
    c.header("Cache-Control", "no-store");
    return c.json(createApiKey(ctx.db, auth.user.id, body.name), 201);
  });

  app.delete("/api/keys/:id", (c) => {
    const auth = requireAccountAuth(c);
    const id = idParam(c);
    if (!deleteApiKey(ctx.db, auth.user.id, id)) throw notFound("API key not found");
    return c.json({ ok: true });
  });
}
