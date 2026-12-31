import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { PlaybackInfo, PlaybackStrategy } from "@xmo/shared";
import { type AppConfig, dataPaths, type MediaEnv } from "../config";
import type { Db } from "../db/database";
import { getSettings } from "../db/misc";
import { runChecked } from "./exec";

export interface PrimaryFile {
  video: any;
  file: any;
}

export function getPrimaryFile(db: Db, videoId: number): PrimaryFile | null {
  const video = db
    .prepare("SELECT * FROM videos WHERE id = ? AND deleted_at IS NULL")
    .get(videoId) as any;
  if (!video) return null;
  const file = db
    .prepare(
      "SELECT * FROM files WHERE video_id = ? AND status = 'present' ORDER BY is_primary DESC, id ASC LIMIT 1",
    )
    .get(videoId) as any;
  if (!file) return { video, file: null };
  return { video, file };
}

const DIRECT_CONTAINERS = new Set(["mp4", "m4v", "mov", "webm"]);
const DIRECT_VIDEO = new Set(["h264", "vp8", "vp9", "av1"]);
const DIRECT_AUDIO = new Set(["aac", "mp3", "opus", "vorbis"]);

export function chooseStrategy(video: {
  container?: string | null;
  video_codec?: string | null;
  audio_codec?: string | null;
}): { strategy: PlaybackStrategy; transcode: boolean } {
  const container = (video.container ?? "").toLowerCase();
  const vcodec = (video.video_codec ?? "").toLowerCase();
  const acodec = video.audio_codec ? String(video.audio_codec).toLowerCase() : null;
  const direct =
    DIRECT_CONTAINERS.has(container) &&
    DIRECT_VIDEO.has(vcodec) &&
    (acodec === null || DIRECT_AUDIO.has(acodec));
  if (direct) return { strategy: "direct", transcode: false };
  const canRemux = vcodec === "h264" && (acodec === null || acodec === "aac" || acodec === "mp3");
  return { strategy: "hls", transcode: !canRemux };
}

export function hlsKey(videoId: number, quickHash: string | null, transcode: boolean): string {
  const hash = (quickHash ?? "nohash").slice(0, 16);
  return `${videoId}-${hash}-${transcode ? "t" : "c"}`;
}

export function hlsDirForKey(dataDir: string, key: string): string {
  return path.join(dataPaths.hls(dataDir), key);
}

export function buildPlaybackInfo(db: Db, videoId: number): PlaybackInfo | null {
  const pf = getPrimaryFile(db, videoId);
  if (!pf?.file) return null;
  const { strategy, transcode } = chooseStrategy(pf.video);
  return {
    strategy,
    url:
      strategy === "direct"
        ? `/api/media/files/${pf.file.id}/stream`
        : `/api/media/videos/${videoId}/hls/index.m3u8`,
    container: pf.video.container ?? null,
    videoCodec: pf.video.video_codec ?? null,
    audioCodec: pf.video.audio_codec ?? null,
    durationMs: pf.video.duration_ms === null ? null : Number(pf.video.duration_ms),
    fileId: Number(pf.file.id),
    transcoded: transcode,
  };
}

const inflight = new Map<string, Promise<string>>();

async function generateHls(
  _config: AppConfig,
  env: MediaEnv,
  inputPath: string,
  transcode: boolean,
  finalDir: string,
  signal?: AbortSignal,
): Promise<string> {
  const tmpDir = `${finalDir}.tmp-${crypto.randomBytes(4).toString("hex")}`;
  await fs.promises.mkdir(tmpDir, { recursive: true });
  const codecArgs = transcode
    ? [
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "21",
        "-pix_fmt",
        "yuv420p",
        "-vf",
        "scale=w='min(1920,iw)':h=-2",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-ac",
        "2",
      ]
    : ["-c", "copy"];
  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    inputPath,
    "-map",
    "0:v:0",
    "-map",
    "0:a:0?",
    "-sn",
    "-dn",
    ...codecArgs,
    "-max_muxing_queue_size",
    "1024",
    "-f",
    "hls",
    "-hls_time",
    "4",
    "-hls_playlist_type",
    "vod",
    "-hls_flags",
    "independent_segments",
    "-hls_segment_filename",
    path.join(tmpDir, "seg-%05d.ts"),
    path.join(tmpDir, "index.m3u8"),
  ];
  try {
    await runChecked(env.ffmpegPath, args, { signal, timeoutMs: 6 * 60 * 60 * 1000 });
    if (!fs.existsSync(path.join(tmpDir, "index.m3u8"))) {
      throw new Error("HLS playlist was not produced");
    }
    await fs.promises.rm(finalDir, { recursive: true, force: true });
    await fs.promises.mkdir(path.dirname(finalDir), { recursive: true });
    await fs.promises.rename(tmpDir, finalDir);
    return finalDir;
  } catch (err) {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

export interface EnsureHlsResult {
  dir: string;
  key: string;
}

export async function ensureHlsPlaylist(
  db: Db,
  config: AppConfig,
  env: MediaEnv,
  videoId: number,
  signal?: AbortSignal,
): Promise<EnsureHlsResult> {
  const pf = getPrimaryFile(db, videoId);
  if (!pf) throw Object.assign(new Error("Video not found"), { status: 404 });
  if (!pf.file)
    throw Object.assign(new Error("No playable file is present for this video"), { status: 404 });
  const { transcode } = chooseStrategy(pf.video);
  const key = hlsKey(videoId, pf.file.quick_hash, transcode);
  const dir = hlsDirForKey(config.dataDir, key);
  const indexPath = path.join(dir, "index.m3u8");
  if (fs.existsSync(indexPath)) return { dir, key };

  let promise = inflight.get(key);
  if (!promise) {
    promise = generateHls(config, env, pf.file.path, transcode, dir, signal).finally(() => {
      inflight.delete(key);
    });
    inflight.set(key, promise);
  }
  await promise;
  try {
    await evictHlsCache(config.dataDir, getSettings(db).cacheBudgetMb, key);
  } catch {
    // eviction is best-effort
  }
  return { dir, key };
}

async function directorySize(dir: string): Promise<number> {
  let total = 0;
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += await directorySize(full);
    else {
      try {
        total += (await fs.promises.stat(full)).size;
      } catch {
        // ignore vanished files
      }
    }
  }
  return total;
}

export async function evictHlsCache(
  dataDir: string,
  budgetMb: number,
  keepKey?: string,
): Promise<number> {
  const base = dataPaths.hls(dataDir);
  if (!fs.existsSync(base)) return 0;
  const entries = await fs.promises.readdir(base, { withFileTypes: true });
  const items: { name: string; dir: string; mtime: number; size: number }[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const dir = path.join(base, entry.name);
    try {
      const stat = await fs.promises.stat(dir);
      items.push({ name: entry.name, dir, mtime: stat.mtimeMs, size: await directorySize(dir) });
    } catch {
      // ignore
    }
  }
  let total = items.reduce((sum, item) => sum + item.size, 0);
  const budget = budgetMb * 1024 * 1024;
  items.sort((a, b) => a.mtime - b.mtime);
  let removed = 0;
  for (const item of items) {
    if (total <= budget) break;
    if (keepKey && item.name === keepKey) continue;
    await fs.promises.rm(item.dir, { recursive: true, force: true }).catch(() => {});
    total -= item.size;
    removed++;
  }
  return removed;
}
