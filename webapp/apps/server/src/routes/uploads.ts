import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { type UploadResultDto, VIDEO_EXTENSIONS } from "@xmo/shared";
import type { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AppContext } from "../bootstrap";
import { dataPaths } from "../config";
import { addRoot, findRootByPath, getSettings } from "../db/misc";
import { quickHash } from "../media/hash";
import { isPartialFileName } from "../scanner/ignore";
import { registerDiscoveredFile } from "../scanner/register";
import { suppressWatchPath } from "../scanner/suppress";
import { badRequest, httpError } from "./helpers";

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024 * 1024;
const VIDEO_EXTENSION_SET = new Set<string>(VIDEO_EXTENSIONS);
const UPLOADS_ROOT_NAME = "Uploads";

function stripUnsafeChars(value: string): string {
  let out = "";
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    out += code < 32 || code === 127 || '<>:"/\\|?*'.includes(ch) ? "_" : ch;
  }
  return out;
}

function sanitizeFileName(raw: string | undefined): string {
  const base = path.basename((raw ?? "").trim().replace(/\\/g, "/"));
  const cleaned = stripUnsafeChars(base).replace(/^\.+/, "").trim();
  if (!cleaned) throw badRequest("fileName: a valid file name is required");
  const ext = path.extname(cleaned).toLowerCase();
  if (!VIDEO_EXTENSION_SET.has(ext.slice(1))) {
    throw badRequest(`fileName: unsupported video file type${ext ? ` (${ext})` : ""}`);
  }
  const stem = cleaned.slice(0, cleaned.length - ext.length).trim() || "video";
  const fileName = `${stem.slice(0, Math.max(1, 200 - ext.length))}${ext}`;
  if (isPartialFileName(fileName)) {
    throw badRequest("fileName: in-progress or partial files cannot be uploaded");
  }
  return fileName;
}

function uniqueDestination(dir: string, fileName: string): string {
  const ext = path.extname(fileName);
  const stem = fileName.slice(0, fileName.length - ext.length);
  let candidate = path.join(dir, fileName);
  for (let index = 1; index < 1000 && fs.existsSync(candidate); index++) {
    candidate = path.join(dir, `${stem} (${index})${ext}`);
  }
  return candidate;
}

export function registerUploadRoutes(app: Hono, ctx: AppContext): void {
  app.post("/api/library/uploads", async (c) => {
    const fileName = sanitizeFileName(c.req.query("fileName") ?? c.req.header("x-file-name"));
    const body = c.req.raw.body;
    if (!body) throw badRequest("Upload body is empty");
    const lengthHeader = c.req.header("content-length");
    if (lengthHeader !== undefined) {
      const declared = Number(lengthHeader);
      if (!Number.isFinite(declared) || declared <= 0) throw badRequest("Uploaded file is empty");
      if (declared > MAX_UPLOAD_BYTES) throw httpError(413, "File is too large (max 8 GB)");
    }

    const uploadsDir = dataPaths.uploads(ctx.config.dataDir);
    fs.mkdirSync(uploadsDir, { recursive: true });
    let uploadsRoot = findRootByPath(ctx.db, uploadsDir);
    if (!uploadsRoot) {
      uploadsRoot = addRoot(ctx.db, uploadsDir, UPLOADS_ROOT_NAME);
      ctx.onRootsChanged?.();
    }

    const tempPath = path.join(
      uploadsDir,
      `.upload-${process.pid}-${Date.now()}-${randomBytes(6).toString("hex")}.part`,
    );
    let bytes = 0;
    const counter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        bytes += chunk.length;
        if (bytes > MAX_UPLOAD_BYTES) {
          callback(httpError(413, "File is too large (max 8 GB)"));
          return;
        }
        callback(null, chunk);
      },
    });
    try {
      await pipeline(Readable.fromWeb(body as never), counter, fs.createWriteStream(tempPath), {
        signal: c.req.raw.signal,
      });
    } catch (err) {
      await fs.promises.unlink(tempPath).catch(() => {});
      if (err instanceof HTTPException) throw err;
      throw badRequest("Upload was interrupted before the file finished");
    }
    if (bytes === 0) {
      await fs.promises.unlink(tempPath).catch(() => {});
      throw badRequest("Uploaded file is empty");
    }

    let hash: string;
    let mtimeMs: number;
    try {
      hash = await quickHash(tempPath, bytes);
      mtimeMs = Math.round(fs.statSync(tempPath).mtimeMs);
    } catch (err) {
      await fs.promises.unlink(tempPath).catch(() => {});
      throw err;
    }

    const destination = uniqueDestination(uploadsDir, fileName);
    suppressWatchPath(destination);
    fs.renameSync(tempPath, destination);

    let result: ReturnType<typeof registerDiscoveredFile>;
    try {
      const settings = getSettings(ctx.db);
      result = registerDiscoveredFile({
        db: ctx.db,
        filePath: destination,
        size: bytes,
        mtimeMs,
        hash,
        rootId: uploadsRoot.id,
        mappingRules: settings.filenameRules,
        reviewNewFiles: settings.reviewNewFiles,
      });
    } catch (err) {
      await fs.promises.unlink(destination).catch(() => {});
      throw err;
    }

    let jobId: number | null = null;
    if ((result.outcome === "added" || result.outcome === "relinked") && result.videoId !== null) {
      jobId = ctx.jobs.enqueue("ingest", { videoIds: [result.videoId] }).id;
    }
    ctx.bus.publish({ type: "library" });
    const response: UploadResultDto = {
      fileName: path.basename(destination),
      sizeBytes: bytes,
      outcome: result.outcome,
      pendingId: result.pendingId,
      videoId: result.videoId,
      jobId,
    };
    return c.json(response, 201);
  });
}
