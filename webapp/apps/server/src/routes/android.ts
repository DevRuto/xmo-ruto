import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import type { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AppContext } from "../bootstrap";
import { dataPaths } from "../config";
import {
  createAndroidRelease,
  deleteAndroidRelease,
  getAndroidRelease,
  getAndroidReleaseByVersionCode,
  getLatestAndroidRelease,
  listAndroidReleases,
} from "../db/releases";
import { badRequest, conflict, idParam, notFound } from "./helpers";

const MAX_APK_BYTES = 300 * 1024 * 1024;
const MAX_APK_FORM_BYTES = MAX_APK_BYTES + 4 * 1024 * 1024;

function isUploadedFile(value: unknown): value is File {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as File).arrayBuffer === "function" &&
    typeof (value as File).size === "number"
  );
}

function releaseFilePath(ctx: AppContext, fileName: string): string {
  const base = dataPaths.androidReleases(ctx.config.dataDir);
  const resolved = path.resolve(base, fileName);
  if (!resolved.startsWith(base + path.sep)) throw badRequest("Invalid release file name");
  return resolved;
}

export function registerAndroidRoutes(app: Hono, ctx: AppContext): void {
  app.get("/api/android/releases", (c) => c.json(listAndroidReleases(ctx.db)));

  app.get("/api/android/releases/latest", (c) => {
    const release = getLatestAndroidRelease(ctx.db);
    if (!release) throw notFound("No Android release has been published yet");
    return c.json(release);
  });

  app.post("/api/android/releases", bodyLimit({ maxSize: MAX_APK_FORM_BYTES }), async (c) => {
    let form: Record<string, string | File | (string | File)[]>;
    try {
      form = (await c.req.parseBody()) as typeof form;
    } catch {
      throw badRequest("Expected a multipart form upload with an apk file");
    }
    const rawApk = form.apk;
    if (!isUploadedFile(rawApk)) throw badRequest("apk: an .apk file is required");
    if (rawApk.size <= 0) throw badRequest("apk: file is empty");
    if (rawApk.size > MAX_APK_BYTES) throw badRequest("apk: file is too large (max 300 MB)");

    const versionCodeRaw = typeof form.versionCode === "string" ? form.versionCode.trim() : "";
    const versionCode = Number(versionCodeRaw);
    if (!Number.isInteger(versionCode) || versionCode <= 0) {
      throw badRequest("versionCode: enter a positive integer");
    }
    const versionName = (typeof form.versionName === "string" ? form.versionName : "").trim();
    if (!versionName) throw badRequest("versionName: is required");
    if (versionName.length > 64) throw badRequest("versionName: is too long");
    const notes = typeof form.notes === "string" ? form.notes.trim().slice(0, 4000) : "";

    if (getAndroidReleaseByVersionCode(ctx.db, versionCode)) {
      throw conflict(`A release with version code ${versionCode} already exists`);
    }

    const bytes = new Uint8Array(await rawApk.arrayBuffer());
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const safeName = versionName.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "app";
    const fileName = `xmo-ruto-${safeName}-${versionCode}.apk`;
    const destination = releaseFilePath(ctx, fileName);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    const temp = `${destination}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.writeFile(temp, bytes);
    await fs.promises.rename(temp, destination);
    try {
      const release = createAndroidRelease(ctx.db, {
        versionCode,
        versionName,
        notes,
        fileName,
        sizeBytes: bytes.byteLength,
        sha256,
      });
      return c.json(release, 201);
    } catch (err) {
      await fs.promises.unlink(destination).catch(() => {});
      if (err instanceof Error && /UNIQUE constraint failed/i.test(err.message)) {
        throw conflict(`A release with version code ${versionCode} already exists`);
      }
      throw err;
    }
  });

  app.on(["GET", "HEAD"], "/api/android/releases/:id/download", async (c) => {
    const id = idParam(c);
    const release = getAndroidRelease(ctx.db, id);
    if (!release) throw notFound("Android release not found");
    const filePath = releaseFilePath(ctx, release.fileName);
    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(filePath);
    } catch {
      throw notFound("Android release file is missing");
    }
    const headers = {
      "Content-Type": "application/vnd.android.package-archive",
      "Content-Disposition": `attachment; filename="${release.fileName}"`,
      "Content-Length": String(stat.size),
      "Cache-Control": "private, max-age=0, no-cache",
      "X-Content-SHA256": release.sha256,
    };
    if (c.req.method === "HEAD") return new Response(null, { status: 200, headers });
    const stream = fs.createReadStream(filePath);
    const body = Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;
    return new Response(body, { status: 200, headers });
  });

  app.delete("/api/android/releases/:id", async (c) => {
    const id = idParam(c);
    const release = deleteAndroidRelease(ctx.db, id);
    if (!release) throw notFound("Android release not found");
    await fs.promises.unlink(releaseFilePath(ctx, release.fileName)).catch(() => {});
    return c.json({ ok: true });
  });
}
