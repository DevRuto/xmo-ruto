import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import type { AppContext } from "../bootstrap";
import {
  addVideosToCollection,
  createCollection,
  createCreator,
  createSavedFilter,
  createTag,
  deleteCollection,
  deleteSavedFilter,
  deleteTag,
  getCollection,
  getCollectionDetail,
  getCreator,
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
import {
  creatorImageKey,
  deleteCreatorImageFile,
  detectImageMime,
  MAX_CREATOR_IMAGE_BYTES,
  saveCreatorImage,
} from "../media/creatorImages";
import { badRequest, conflict, idParam, isUniqueError, jsonBody, notFound } from "./helpers";

const MAX_CREATOR_IMAGE_BODY_BYTES = 10 * 1024 * 1024;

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
  rating: z.number().int().min(0).max(5).optional(),
});

const creatorPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(2000).optional(),
  rating: z.number().int().min(0).max(5).optional(),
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

function isUploadedFile(value: unknown): value is File {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as File).arrayBuffer === "function" &&
    typeof (value as File).size === "number"
  );
}

async function readCreatorImageBytes(c: Context): Promise<Uint8Array> {
  const contentType = c.req.header("content-type") ?? "";
  if (contentType.toLowerCase().includes("application/json")) {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      throw badRequest("Invalid JSON body");
    }
    const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    const base64 = typeof record.imageBase64 === "string" ? record.imageBase64 : "";
    if (!base64.trim()) throw badRequest("imageBase64 is required");
    if (!/^[A-Za-z0-9+/=\s]+$/.test(base64)) throw badRequest("imageBase64 must be valid base64");
    const bytes = Buffer.from(base64.replace(/\s+/g, ""), "base64");
    if (bytes.byteLength === 0) throw badRequest("Image is empty");
    return new Uint8Array(bytes);
  }
  let form: Record<string, string | File | (string | File)[]>;
  try {
    form = await c.req.parseBody();
  } catch {
    throw badRequest("Expected a multipart form upload with an image file");
  }
  const image = form.image;
  if (!isUploadedFile(image)) throw badRequest("image: an image file is required");
  if (image.size <= 0) throw badRequest("Image is empty");
  if (image.size > MAX_CREATOR_IMAGE_BYTES) {
    throw badRequest("Image is too large (max 5 MB)");
  }
  return new Uint8Array(await image.arrayBuffer());
}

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
        rating: body.rating,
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

  app.put(
    "/api/creators/:id/image",
    bodyLimit({ maxSize: MAX_CREATOR_IMAGE_BODY_BYTES }),
    async (c) => {
      const id = idParam(c);
      const current = getCreator(ctx.db, id);
      if (!current) throw notFound("Creator not found");
      const bytes = await readCreatorImageBytes(c);
      if (bytes.byteLength > MAX_CREATOR_IMAGE_BYTES) {
        throw badRequest("Image is too large (max 5 MB)");
      }
      const mime = detectImageMime(bytes);
      if (!mime) throw badRequest("Unsupported image (use JPEG, PNG, WebP or GIF)");
      const imageKey = creatorImageKey(bytes, mime);
      await saveCreatorImage(ctx.config, id, imageKey, bytes);
      try {
        ctx.db.prepare("UPDATE creators SET image_key = ? WHERE id = ?").run(imageKey, id);
      } catch (err) {
        await deleteCreatorImageFile(ctx.config, id, imageKey);
        throw err;
      }
      if (current.imageKey && current.imageKey !== imageKey) {
        await deleteCreatorImageFile(ctx.config, id, current.imageKey);
      }
      ctx.bus.publish({ type: "library" });
      return c.json(getCreator(ctx.db, id));
    },
  );

  app.delete("/api/creators/:id/image", async (c) => {
    const id = idParam(c);
    const current = getCreator(ctx.db, id);
    if (!current) throw notFound("Creator not found");
    if (current.imageKey) {
      ctx.db.prepare("UPDATE creators SET image_key = NULL WHERE id = ?").run(id);
      await deleteCreatorImageFile(ctx.config, id, current.imageKey);
      ctx.bus.publish({ type: "library" });
    }
    return c.json(getCreator(ctx.db, id));
  });

  app.delete("/api/creators/:id", (c) => {
    const id = idParam(c);
    if (!getCreator(ctx.db, id)) throw notFound("Creator not found");
    const job = ctx.jobs.enqueue("delete-creator", { creatorId: id, deleteVideos: false });
    return c.json(job, 202);
  });

  app.post("/api/creators/:id/delete-videos", (c) => {
    const id = idParam(c);
    if (!getCreator(ctx.db, id)) throw notFound("Creator not found");
    const job = ctx.jobs.enqueue("delete-creator", { creatorId: id, deleteVideos: true });
    return c.json(job, 202);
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
