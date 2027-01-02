import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import type { SpriteMeta } from "@xmo/shared";
import type { Hono } from "hono";
import type { AppContext } from "../bootstrap";
import { listRootPaths } from "../db/misc";
import { creatorImagePath, imageMimeForKey } from "../media/creatorImages";
import {
  ensureHlsPlaylist,
  ensureTranscodeHlsSegment,
  getPrimaryFile,
  hlsDirForKey,
  hlsKey,
  hlsPlaylistForTranscode,
  hlsTranscode,
  transcodeCacheLayout,
} from "../media/hls";
import { spriteSheetPath, thumbFilePath } from "../media/previews";
import { ensureSubtitleVtt, subtitleTracksForFile } from "../media/subtitles";
import { isPathInside } from "../paths";
import { httpError, idParam, notFound } from "./helpers";

const EXT_MIME: Record<string, string> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
  ".wmv": "video/x-ms-wmv",
  ".flv": "video/x-flv",
  ".mpg": "video/mpeg",
  ".mpeg": "video/mpeg",
  ".ts": "video/mp2t",
  ".m2ts": "video/mp2t",
  ".ogv": "video/ogg",
  ".3gp": "video/3gpp",
};

function parseRange(
  header: string | undefined,
  total: number,
): { start: number; end: number } | "invalid" | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return "invalid";
  const startRaw = match[1] ?? "";
  const endRaw = match[2] ?? "";
  if (startRaw === "" && endRaw === "") return "invalid";
  let start: number;
  let end: number;
  if (startRaw === "") {
    const suffix = Number(endRaw);
    if (!Number.isFinite(suffix) || suffix <= 0) return "invalid";
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number(startRaw);
    end = endRaw === "" ? total - 1 : Number(endRaw);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "invalid";
  if (start < 0 || start > end || start >= total) return "invalid";
  return { start, end: Math.min(end, total - 1) };
}

function streamFileResponse(
  filePath: string,
  start: number,
  end: number,
  status: number,
  headers: Record<string, string>,
): Response {
  const stream = fs.createReadStream(filePath, { start, end, highWaterMark: 1024 * 1024 });
  const body = Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;
  return new Response(body, { status, headers });
}

export function registerMediaRoutes(app: Hono, ctx: AppContext): void {
  app.get("/api/media/thumbs/:id", async (c) => {
    const id = idParam(c);
    const row = ctx.db.prepare("SELECT thumb_key FROM videos WHERE id = ?").get(id) as any;
    if (!row?.thumb_key) throw notFound("Thumbnail not available");
    const filePath = thumbFilePath(ctx.config, row.thumb_key);
    let buf: Buffer;
    try {
      buf = await fs.promises.readFile(filePath);
    } catch {
      throw notFound("Thumbnail not available");
    }
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(buf.length),
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  });

  app.get("/api/media/creators/:id/image", async (c) => {
    const id = idParam(c);
    const row = ctx.db.prepare("SELECT image_key FROM creators WHERE id = ?").get(id) as any;
    if (!row?.image_key) throw notFound("Creator image not available");
    const contentType = imageMimeForKey(row.image_key);
    if (!contentType) throw notFound("Creator image not available");
    let buf: Buffer;
    try {
      buf = await fs.promises.readFile(creatorImagePath(ctx.config, id, row.image_key));
    } catch {
      throw notFound("Creator image not available");
    }
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(buf.length),
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  });

  app.get("/api/media/sprites/:id/:sheet", async (c) => {
    const id = idParam(c);
    const sheetRaw = c.req.param("sheet");
    if (!/^\d+$/.test(sheetRaw)) throw notFound("Sprite sheet not found");
    const sheetIndex = Number(sheetRaw);
    const row = ctx.db
      .prepare("SELECT sprite_key, sprite_meta FROM videos WHERE id = ? AND deleted_at IS NULL")
      .get(id) as any;
    if (!row?.sprite_key || !row.sprite_meta) throw notFound("Scrub previews not available");
    let meta: SpriteMeta;
    try {
      meta = JSON.parse(row.sprite_meta) as SpriteMeta;
    } catch {
      throw notFound("Scrub previews not available");
    }
    if (sheetIndex < 0 || sheetIndex >= meta.sheetCount) throw notFound("Sprite sheet not found");
    const filePath = spriteSheetPath(ctx.config, row.sprite_key, sheetIndex);
    let buf: Buffer;
    try {
      buf = await fs.promises.readFile(filePath);
    } catch {
      throw notFound("Sprite sheet not available");
    }
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(buf.length),
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  });

  app.get("/api/media/files/:id/stream", async (c) => {
    const fileId = idParam(c);
    const row = ctx.db
      .prepare(
        "SELECT f.*, v.deleted_at FROM files f JOIN videos v ON v.id = f.video_id WHERE f.id = ?",
      )
      .get(fileId) as any;
    if (!row || row.deleted_at) throw notFound("File not found");
    const roots = listRootPaths(ctx.db);
    if (!roots.some((root) => isPathInside(root, row.path))) {
      throw notFound("File is not inside a library root");
    }
    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(row.path);
    } catch {
      throw notFound("File is missing from disk");
    }
    if (!stat.isFile()) throw notFound("File is missing from disk");
    const total = stat.size;
    const contentType =
      EXT_MIME[path.extname(row.path).toLowerCase()] ?? "application/octet-stream";
    const baseHeaders: Record<string, string> = {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=0, no-cache",
    };
    if (total === 0) return new Response(new Uint8Array(0), { status: 200, headers: baseHeaders });
    const range = parseRange(c.req.header("range"), total);
    if (range === "invalid") {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${total}`, "Accept-Ranges": "bytes" },
      });
    }
    if (c.req.method === "HEAD") {
      return new Response(null, {
        status: 200,
        headers: { ...baseHeaders, "Content-Length": String(total) },
      });
    }
    if (!range) {
      return streamFileResponse(row.path, 0, total - 1, 200, {
        ...baseHeaders,
        "Content-Length": String(total),
      });
    }
    return streamFileResponse(row.path, range.start, range.end, 206, {
      ...baseHeaders,
      "Content-Length": String(range.end - range.start + 1),
      "Content-Range": `bytes ${range.start}-${range.end}/${total}`,
    });
  });

  app.get("/api/media/videos/:id/subtitles/:track", async (c) => {
    const videoId = idParam(c);
    const trackRaw = c.req.param("track");
    if (!/^\d+$/.test(trackRaw)) throw notFound("Subtitle track not found");
    const trackIndex = Number(trackRaw);
    const pf = getPrimaryFile(ctx.db, videoId);
    if (!pf) throw notFound("Video not found");
    if (!pf.file) throw httpError(404, "No playable file is present for this video");
    const track = subtitleTracksForFile(pf.file)[trackIndex];
    if (!track) throw notFound("Subtitle track not found");
    if (track.bitmap) throw httpError(415, "Bitmap subtitles cannot be converted to WebVTT");
    try {
      const vtt = await ensureSubtitleVtt({
        config: ctx.config,
        env: ctx.env,
        videoId,
        file: pf.file,
        trackIndex,
        signal: c.req.raw.signal,
      });
      const buf = Buffer.from(vtt, "utf8");
      return new Response(new Uint8Array(buf), {
        status: 200,
        headers: {
          "Content-Type": "text/vtt; charset=utf-8",
          "Content-Length": String(buf.length),
          "Cache-Control": "private, no-cache",
        },
      });
    } catch (err: any) {
      const status = typeof err?.status === "number" ? err.status : 500;
      if (status >= 500) {
        ctx.log.warn(
          `Subtitle conversion failed for video ${videoId} track ${trackIndex}: ${err?.message ?? err}`,
        );
      }
      throw httpError(status, err?.message ?? "Failed to prepare subtitles");
    }
  });

  app.get("/api/media/videos/:id/hls/:name", async (c) => {
    const videoId = idParam(c);
    const name = c.req.param("name");

    if (name === "index.m3u8") {
      try {
        const pf = getPrimaryFile(ctx.db, videoId);
        if (!pf) throw httpError(404, "Video not found");
        if (!pf.file) throw httpError(404, "No playable file is present for this video");
        const transcode = hlsTranscode(pf.video);
        let buf: Buffer | null = null;
        if (transcode) {
          const key = hlsKey(videoId, pf.file.quick_hash, transcode);
          const dir = hlsDirForKey(ctx.config.dataDir, key);
          if (transcodeCacheLayout(dir) === "legacy") {
            buf = await fs.promises.readFile(path.join(dir, "index.m3u8"));
          } else {
            const playlist = hlsPlaylistForTranscode(pf.video);
            if (playlist) buf = Buffer.from(playlist.text, "utf8");
          }
        }
        if (!buf) {
          const { dir } = await ensureHlsPlaylist(
            ctx.db,
            ctx.config,
            ctx.env,
            videoId,
            c.req.raw.signal,
            (message) => ctx.log.warn(message),
          );
          buf = await fs.promises.readFile(path.join(dir, "index.m3u8"));
        }
        return new Response(new Uint8Array(buf), {
          status: 200,
          headers: {
            "Content-Type": "application/vnd.apple.mpegurl",
            "Cache-Control": "no-cache",
            "Content-Length": String(buf.length),
          },
        });
      } catch (err: any) {
        const status = typeof err?.status === "number" ? err.status : 500;
        if (status >= 500)
          ctx.log.warn(`HLS generation failed for video ${videoId}: ${err?.message ?? err}`);
        throw httpError(status, err?.message ?? "Failed to prepare playback");
      }
    }

    if (!/^seg-\d{5}\.ts$/.test(name)) throw notFound("Segment not found");
    const pf = getPrimaryFile(ctx.db, videoId);
    if (!pf?.file) {
      throw httpError(404, "No playable file is present for this video");
    }
    const transcode = hlsTranscode(pf.video);
    const key = hlsKey(videoId, pf.file.quick_hash, transcode);
    const dir = hlsDirForKey(ctx.config.dataDir, key);
    let segmentPath = path.join(dir, name);
    if (transcode) {
      const playlist = hlsPlaylistForTranscode(pf.video);
      if (playlist && transcodeCacheLayout(dir) !== "legacy") {
        const segmentIndex = Number(name.slice(4, 9));
        if (segmentIndex >= playlist.segmentCount) throw notFound("Segment not found");
        try {
          segmentPath = await ensureTranscodeHlsSegment(
            ctx.db,
            ctx.config,
            ctx.env,
            videoId,
            segmentIndex,
            c.req.raw.signal,
            (message) => ctx.log.warn(message),
          );
        } catch (err: any) {
          const status = typeof err?.status === "number" ? err.status : 500;
          if (status >= 500) {
            ctx.log.warn(`HLS segment failed for video ${videoId}: ${err?.message ?? err}`);
          }
          throw httpError(status, err?.message ?? "Failed to prepare playback");
        }
      }
    }
    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(segmentPath);
    } catch {
      throw notFound("Segment not found");
    }
    if (!stat.isFile()) throw notFound("Segment not found");
    return streamFileResponse(segmentPath, 0, stat.size - 1, 200, {
      "Content-Type": "video/mp2t",
      "Content-Length": String(stat.size),
      "Cache-Control": "public, max-age=31536000, immutable",
    });
  });
}
