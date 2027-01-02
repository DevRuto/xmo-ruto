import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { PlaybackInfo, PlaybackStrategy } from "@xmo/shared";
import { type AppConfig, dataPaths, type MediaEnv } from "../config";
import type { Db } from "../db/database";
import { getSettings } from "../db/misc";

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
const DIRECT_EXTENSIONS = new Set([".mp4", ".m4v", ".mov", ".webm"]);
const NATIVE_CONTAINERS = new Set([...DIRECT_CONTAINERS, "matroska", "mkv"]);
const NATIVE_VIDEO = new Set([...DIRECT_VIDEO, "hevc", "mpeg4"]);
const NATIVE_AUDIO = new Set([...DIRECT_AUDIO, "flac", "ac3", "eac3"]);
const NATIVE_EXTENSIONS = new Set([...DIRECT_EXTENSIONS, ".mkv"]);

function canRemuxToHls(video: {
  video_codec?: string | null;
  audio_codec?: string | null;
}): boolean {
  const vcodec = (video.video_codec ?? "").toLowerCase();
  const acodec = video.audio_codec ? String(video.audio_codec).toLowerCase() : null;
  return vcodec === "h264" && (acodec === null || acodec === "aac" || acodec === "mp3");
}

export function hlsTranscode(video: {
  video_codec?: string | null;
  audio_codec?: string | null;
}): boolean {
  return !canRemuxToHls(video);
}

function isDirectMedia(
  video: {
    container?: string | null;
    video_codec?: string | null;
    audio_codec?: string | null;
  },
  filePath: string | null | undefined,
  containers: Set<string>,
  videoCodecs: Set<string>,
  audioCodecs: Set<string>,
  extensions: Set<string>,
): boolean {
  const container = (video.container ?? "").toLowerCase();
  const vcodec = (video.video_codec ?? "").toLowerCase();
  const acodec = video.audio_codec ? String(video.audio_codec).toLowerCase() : null;
  if (!container && !vcodec) {
    const ext = filePath ? path.extname(filePath).toLowerCase() : "";
    return extensions.has(ext);
  }
  return (
    containers.has(container) &&
    videoCodecs.has(vcodec) &&
    (acodec === null || audioCodecs.has(acodec))
  );
}

export function chooseStrategy(
  video: {
    container?: string | null;
    video_codec?: string | null;
    audio_codec?: string | null;
  },
  filePath?: string | null,
  opts: { native?: boolean } = {},
): { strategy: PlaybackStrategy; transcode: boolean } {
  const direct = opts.native
    ? isDirectMedia(
        video,
        filePath,
        NATIVE_CONTAINERS,
        NATIVE_VIDEO,
        NATIVE_AUDIO,
        NATIVE_EXTENSIONS,
      )
    : isDirectMedia(
        video,
        filePath,
        DIRECT_CONTAINERS,
        DIRECT_VIDEO,
        DIRECT_AUDIO,
        DIRECT_EXTENSIONS,
      );
  if (direct) return { strategy: "direct", transcode: false };
  return { strategy: "hls", transcode: !canRemuxToHls(video) };
}

export function hlsKey(videoId: number, quickHash: string | null, transcode: boolean): string {
  const hash = (quickHash ?? "nohash").slice(0, 16);
  return `${videoId}-${hash}-${transcode ? "t" : "c"}`;
}

export function hlsDirForKey(dataDir: string, key: string): string {
  return path.join(dataPaths.hls(dataDir), key);
}

export function buildPlaybackInfo(
  db: Db,
  videoId: number,
  opts: { forceHls?: boolean; native?: boolean } = {},
): PlaybackInfo | null {
  const pf = getPrimaryFile(db, videoId);
  if (!pf?.file) return null;
  let { strategy, transcode } = chooseStrategy(pf.video, pf.file.path, { native: opts.native });
  if (opts.forceHls) {
    strategy = "hls";
    transcode = hlsTranscode(pf.video);
  }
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

interface HlsGeneration {
  done: Promise<void>;
}

const inflight = new Map<string, HlsGeneration>();
const MAX_CONCURRENT_GENERATIONS = 3;
const GENERATION_TIMEOUT_MS = 6 * 60 * 60 * 1000;

function activeKey(dataDir: string, key: string): string {
  return `${dataDir}\u0000${key}`;
}

function playlistComplete(indexPath: string): boolean {
  try {
    return fs.readFileSync(indexPath, "utf8").includes("#EXT-X-ENDLIST");
  } catch {
    return false;
  }
}

function hlsArgs(inputPath: string, transcode: boolean, dir: string): string[] {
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
  return [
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
    path.join(dir, "seg-%05d.ts"),
    path.join(dir, "index.m3u8"),
  ];
}

function runGeneration(
  env: MediaEnv,
  inputPath: string,
  transcode: boolean,
  dir: string,
  log?: (message: string) => void,
): Promise<void> {
  const indexPath = path.join(dir, "index.m3u8");
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let stderr = "";
    let timer: NodeJS.Timeout | undefined;

    const child = spawn(env.ffmpegPath, hlsArgs(inputPath, transcode, dir), {
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true,
    });

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (err) reject(err);
      else resolve();
    };

    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
      if (stderr.length > 8000) stderr = stderr.slice(-8000);
    });
    child.on("error", (err) => {
      finish(new Error(`ffmpeg failed: ${err.message}`));
    });
    child.on("close", (code) => {
      if (code === 0 && playlistComplete(indexPath)) {
        finish();
        return;
      }
      const detail = stderr.trim().slice(-800) || `exit code ${code ?? "unknown"}`;
      log?.(`HLS generation failed for ${inputPath}: ${detail}`);
      finish(new Error(`ffmpeg failed: ${detail}`));
    });

    timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new Error("HLS generation timed out"));
    }, GENERATION_TIMEOUT_MS);
  });
}

async function pruneStaleTempDirs(base: string, key: string): Promise<void> {
  const prefix = `.${key}.tmp-`;
  try {
    const entries = await fs.promises.readdir(base, { withFileTypes: true });
    await Promise.all(
      entries
        .filter((entry) => entry.isDirectory() && entry.name.startsWith(prefix))
        .map((entry) =>
          fs.promises.rm(path.join(base, entry.name), { recursive: true, force: true }),
        ),
    );
  } catch {
    // best-effort cleanup
  }
}

export interface EnsureHlsResult {
  dir: string;
  key: string;
}

function raceSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(Object.assign(new Error("Request aborted"), { status: 499 }));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(Object.assign(new Error("Request aborted"), { status: 499 }));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

export async function ensureHlsPlaylist(
  db: Db,
  config: AppConfig,
  env: MediaEnv,
  videoId: number,
  signal?: AbortSignal,
  log?: (message: string) => void,
): Promise<EnsureHlsResult> {
  const pf = getPrimaryFile(db, videoId);
  if (!pf) throw Object.assign(new Error("Video not found"), { status: 404 });
  if (!pf.file)
    throw Object.assign(new Error("No playable file is present for this video"), { status: 404 });
  const transcode = hlsTranscode(pf.video);
  const key = hlsKey(videoId, pf.file.quick_hash, transcode);
  const dir = hlsDirForKey(config.dataDir, key);
  const indexPath = path.join(dir, "index.m3u8");
  if (playlistComplete(indexPath)) return { dir, key };

  const slot = activeKey(config.dataDir, key);
  let generation = inflight.get(slot);
  if (!generation) {
    if (inflight.size >= MAX_CONCURRENT_GENERATIONS) {
      throw Object.assign(new Error("Too many videos are being prepared for HLS; try again"), {
        status: 503,
      });
    }
    const base = dataPaths.hls(config.dataDir);
    const tmpDir = path.join(base, `.${key}.tmp-${crypto.randomBytes(4).toString("hex")}`);
    const done = (async () => {
      try {
        await fs.promises.mkdir(base, { recursive: true });
        await pruneStaleTempDirs(base, key);
        await fs.promises.mkdir(tmpDir, { recursive: true });
        await runGeneration(env, String(pf.file.path), transcode, tmpDir, log);
        await fs.promises.rm(dir, { recursive: true, force: true });
        await fs.promises.rename(tmpDir, dir);
      } catch (err) {
        await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
        throw err;
      }
    })();
    const entry: HlsGeneration = { done };
    inflight.set(slot, entry);
    void done
      .catch(() => {})
      .finally(() => {
        if (inflight.get(slot) === entry) inflight.delete(slot);
      });
    generation = entry;
  }
  await raceSignal(generation.done, signal);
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
    if (inflight.has(activeKey(dataDir, item.name))) continue;
    await fs.promises.rm(item.dir, { recursive: true, force: true }).catch(() => {});
    total -= item.size;
    removed++;
  }
  return removed;
}
