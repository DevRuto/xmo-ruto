import type { Hono } from "hono";
import type { AppContext } from "../bootstrap";
import { getShowDetail, listShows } from "../db/shows";
import { notFound } from "./helpers";

export function registerShowRoutes(app: Hono, ctx: AppContext): void {
  app.get("/api/shows", (c) => c.json(listShows(ctx.db)));

  app.get("/api/shows/:id", (c) => {
    const detail = getShowDetail(ctx.db, c.req.param("id"));
    if (!detail) throw notFound("Show not found");
    return c.json(detail);
  });
}
