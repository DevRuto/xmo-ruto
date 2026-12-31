import type { Hono } from "hono";
import { z } from "zod";
import type { AppContext } from "../bootstrap";
import {
  addVideosToCollection,
  createCollection,
  createCreator,
  createSavedFilter,
  createTag,
  deleteCollection,
  deleteCreator,
  deleteSavedFilter,
  deleteTag,
  getCollection,
  getCollectionDetail,
  listCollections,
  listCreators,
  listSavedFilters,
  listTags,
  mergeTag,
  removeVideoFromCollection,
  reorderCollection,
  updateCollection,
  updateCreator,
  updateSavedFilter,
  updateTag,
} from "../db/taxonomy";
import { badRequest, conflict, idParam, isUniqueError, jsonBody, notFound } from "./helpers";

const colorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a hex value like #a1b2c3")
  .nullable()
  .optional();

const tagCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  color: colorSchema,
  description: z.string().max(2000).optional(),
});

const tagPatchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  color: colorSchema,
  description: z.string().max(2000).optional(),
  mergeIntoId: z.number().int().positive().optional(),
});

const creatorCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).optional(),
});

const creatorPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(2000).optional(),
});

const collectionCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(4000).optional(),
});

const collectionPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(4000).optional(),
});

const collectionVideosSchema = z.object({
  videoIds: z.array(z.number().int().positive()).min(1).max(2000),
});

const collectionOrderSchema = z.object({
  videoIds: z.array(z.number().int().positive()).max(5000),
});

const savedFilterSchema = z.object({
  name: z.string().trim().min(1).max(100),
  filter: z.record(z.string(), z.string()).default({}),
});

const savedFilterPatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  filter: z.record(z.string(), z.string()).optional(),
});

export function registerTaxonomyRoutes(app: Hono, ctx: AppContext): void {
  // -------------------------------------------------------------------------
  // Tags
  // -------------------------------------------------------------------------
  app.get("/api/tags", (c) => {
    const q = c.req.query("q")?.trim();
    return c.json(listTags(ctx.db, q || undefined));
  });

  app.post("/api/tags", async (c) => {
    const body = await jsonBody(c, tagCreateSchema);
    try {
      const tag = createTag(ctx.db, {
        name: body.name,
        color: body.color ?? null,
        description: body.description ?? "",
      });
      ctx.bus.publish({ type: "library" });
      return c.json(tag, 201);
    } catch (err) {
      if (isUniqueError(err)) throw conflict(`A tag named "${body.name}" already exists`);
      throw err;
    }
  });

  app.patch("/api/tags/:id", async (c) => {
    const id = idParam(c);
    const body = await jsonBody(c, tagPatchSchema);
    try {
      if (body.mergeIntoId !== undefined) {
        if (!mergeTag(ctx.db, id, body.mergeIntoId)) {
          throw badRequest("Cannot merge: source and target must be different existing tags");
        }
        ctx.bus.publish({ type: "library" });
        return c.json({ ok: true, mergedInto: body.mergeIntoId });
      }
      const tag = updateTag(ctx.db, id, {
        name: body.name,
        color: body.color,
        description: body.description,
      });
      if (!tag) throw notFound("Tag not found");
      ctx.bus.publish({ type: "library" });
      return c.json(tag);
    } catch (err) {
      if (isUniqueError(err)) throw conflict("A tag with that name already exists");
      throw err;
    }
  });

  app.delete("/api/tags/:id", (c) => {
    const id = idParam(c);
    if (!deleteTag(ctx.db, id)) throw notFound("Tag not found");
    ctx.bus.publish({ type: "library" });
    return c.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Creators
  // -------------------------------------------------------------------------
  app.get("/api/creators", (c) => {
    const q = c.req.query("q")?.trim();
    return c.json(listCreators(ctx.db, q || undefined));
  });

  app.post("/api/creators", async (c) => {
    const body = await jsonBody(c, creatorCreateSchema);
    try {
      const creator = createCreator(ctx.db, {
        name: body.name,
        description: body.description ?? "",
      });
      ctx.bus.publish({ type: "library" });
      return c.json(creator, 201);
    } catch (err) {
      if (isUniqueError(err)) throw conflict(`A creator named "${body.name}" already exists`);
      throw err;
    }
  });

  app.patch("/api/creators/:id", async (c) => {
    const id = idParam(c);
    const body = await jsonBody(c, creatorPatchSchema);
    try {
      const creator = updateCreator(ctx.db, id, body);
      if (!creator) throw notFound("Creator not found");
      ctx.bus.publish({ type: "library" });
      return c.json(creator);
    } catch (err) {
      if (isUniqueError(err)) throw conflict("A creator with that name already exists");
      throw err;
    }
  });

  app.delete("/api/creators/:id", (c) => {
    const id = idParam(c);
    if (!deleteCreator(ctx.db, id)) throw notFound("Creator not found");
    ctx.bus.publish({ type: "library" });
    return c.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Collections
  // -------------------------------------------------------------------------
  app.get("/api/collections", (c) => c.json(listCollections(ctx.db)));

  app.post("/api/collections", async (c) => {
    const body = await jsonBody(c, collectionCreateSchema);
    try {
      const collection = createCollection(ctx.db, {
        name: body.name,
        description: body.description ?? "",
      });
      ctx.bus.publish({ type: "library" });
      return c.json(collection, 201);
    } catch (err) {
      if (isUniqueError(err)) throw conflict(`A collection named "${body.name}" already exists`);
      throw err;
    }
  });

  app.get("/api/collections/:id", (c) => {
    const detail = getCollectionDetail(ctx.db, idParam(c));
    if (!detail) throw notFound("Collection not found");
    return c.json(detail);
  });

  app.patch("/api/collections/:id", async (c) => {
    const id = idParam(c);
    const body = await jsonBody(c, collectionPatchSchema);
    try {
      const collection = updateCollection(ctx.db, id, body);
      if (!collection) throw notFound("Collection not found");
      ctx.bus.publish({ type: "library" });
      return c.json(collection);
    } catch (err) {
      if (isUniqueError(err)) throw conflict("A collection with that name already exists");
      throw err;
    }
  });

  app.delete("/api/collections/:id", (c) => {
    const id = idParam(c);
    if (!deleteCollection(ctx.db, id)) throw notFound("Collection not found");
    ctx.bus.publish({ type: "library" });
    return c.json({ ok: true });
  });

  app.post("/api/collections/:id/videos", async (c) => {
    const id = idParam(c);
    if (!getCollection(ctx.db, id)) throw notFound("Collection not found");
    const body = await jsonBody(c, collectionVideosSchema);
    const added = addVideosToCollection(ctx.db, id, body.videoIds);
    ctx.bus.publish({ type: "library" });
    return c.json({ added });
  });

  app.delete("/api/collections/:id/videos/:videoId", (c) => {
    const id = idParam(c);
    const videoId = idParam(c, "videoId");
    if (!getCollection(ctx.db, id)) throw notFound("Collection not found");
    const removed = removeVideoFromCollection(ctx.db, id, videoId);
    if (!removed) throw notFound("Video is not in this collection");
    ctx.bus.publish({ type: "library" });
    return c.json({ ok: true });
  });

  app.patch("/api/collections/:id/order", async (c) => {
    const id = idParam(c);
    const body = await jsonBody(c, collectionOrderSchema);
    if (!reorderCollection(ctx.db, id, body.videoIds)) throw notFound("Collection not found");
    ctx.bus.publish({ type: "library" });
    return c.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Saved filters
  // -------------------------------------------------------------------------
  app.get("/api/saved-filters", (c) => c.json(listSavedFilters(ctx.db)));

  app.post("/api/saved-filters", async (c) => {
    const body = await jsonBody(c, savedFilterSchema);
    const saved = createSavedFilter(ctx.db, {
      name: body.name,
      filterJson: JSON.stringify(body.filter),
    });
    return c.json(saved, 201);
  });

  app.patch("/api/saved-filters/:id", async (c) => {
    const id = idParam(c);
    const body = await jsonBody(c, savedFilterPatchSchema);
    const saved = updateSavedFilter(ctx.db, id, {
      name: body.name,
      filterJson: body.filter !== undefined ? JSON.stringify(body.filter) : undefined,
    });
    if (!saved) throw notFound("Saved filter not found");
    return c.json(saved);
  });

  app.delete("/api/saved-filters/:id", (c) => {
    const id = idParam(c);
    if (!deleteSavedFilter(ctx.db, id)) throw notFound("Saved filter not found");
    return c.json({ ok: true });
  });
}
