import { spawn } from "node:child_process";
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

export function chooseStrategy(
  video: {
    container?: string | null;
    video_codec?: string | null;
    audio_codec?: string | null;
  },
  filePath?: string | null,
): { strategy: PlaybackStrategy; transcode: boolean } {
  const container = (video.container ?? "").toLowerCase();
  const vcodec = (video.video_codec ?? "").toLowerCase();
  const acodec = video.audio_codec ? String(video.audio_codec).toLowerCase() : null;
  if (!container && !vcodec) {
    const ext = filePath ? path.extname(filePath).toLowerCase() : "";
    if (DIRECT_EXTENSIONS.has(ext)) return { strategy: "direct", transcode: false };
    return { strategy: "hls", transcode: true };
  }
  const direct =
    DIRECT_CONTAINERS.has(container) &&
    DIRECT_VIDEO.has(vcodec) &&
    (acodec === null || DIRECT_AUDIO.has(acodec));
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
  opts: { forceHls?: boolean } = {},
): PlaybackInfo | null {
  const pf = getPrimaryFile(db, videoId);
  if (!pf?.file) return null;
  let { strategy, transcode } = chooseStrategy(pf.video, pf.file.path);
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
  ready: Promise<void>;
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
    "event",
    "-hls_flags",
    "independent_segments",
    "-hls_segment_filename",
    path.join(dir, "seg-%05d.ts"),
    path.join(dir, "index.m3u8"),
  ];
}

function startGeneration(
  env: MediaEnv,
  inputPath: string,
  transcode: boolean,
  dir: string,
  log?: (message: string) => void,
): HlsGeneration {
  const indexPath = path.join(dir, "index.m3u8");
  let resolveReady!: () => void;
  let rejectReady!: (err: Error) => void;
  let resolveDone!: () => void;
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  let settled = false;
  let stderr = "";
  let timer: NodeJS.Timeout | undefined;
  let poll: NodeJS.Timeout | undefined;

  const child = spawn(env.ffmpegPath, hlsArgs(inputPath, transcode, dir), {
    stdio: ["ignore", "ignore", "pipe"],
    windowsHide: true,
  });

  const clearTimers = () => {
    if (timer) clearTimeout(timer);
    if (poll) clearInterval(poll);
  };
  const succeed = () => {
    if (settled) return;
    settled = true;
    if (poll) clearInterval(poll);
    resolveReady();
  };
  const fail = (err: Error) => {
    if (settled) return;
    settled = true;
    clearTimers();
    rejectReady(err);
    resolveDone();
    void fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
  };

  child.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString("utf8");
    if (stderr.length > 8000) stderr = stderr.slice(-8000);
  });
  child.on("error", (err) => {
    fail(new Error(`ffmpeg failed: ${err.message}`));
    resolveDone();
  });
  child.on("close", (code) => {
    clearTimers();
    if (!settled && code === 0 && fs.existsSync(indexPath)) {
      succeed();
    } else if (!settled) {
      fail(
        new Error(
          `ffmpeg failed: ${stderr.trim().slice(-800) || `exit code ${code ?? "unknown"}`}`,
        ),
      );
    } else if (code !== 0) {
      log?.(
        `HLS generation failed for ${inputPath}: ${stderr.trim().slice(-500) || `exit code ${code}`}`,
      );
    }
    resolveDone();
  });

  timer = setTimeout(() => {
    if (settled) {
      child.kill("SIGKILL");
      resolveDone();
      return;
    }
    child.kill("SIGKILL");
    fail(new Error("HLS generation timed out"));
  }, GENERATION_TIMEOUT_MS);
  poll = setInterval(() => {
    if (settled) return;
    fs.readFile(indexPath, "utf8", (err, text) => {
      if (settled || err) return;
      if (text.includes("#EXT-X-ENDLIST")) {
        succeed();
        return;
      }
      const segments = (text.match(/#EXTINF:/g) ?? []).length;
      if (segments >= 2) succeed();
    });
  }, 100);

  return { ready, done };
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
    let resolveReady!: () => void;
    let rejectReady!: (err: Error) => void;
    let resolveDone!: () => void;
    const ready = new Promise<void>((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    const done = new Promise<void>((resolve) => {
      resolveDone = resolve;
    });
    const entry: HlsGeneration = { ready, done };
    inflight.set(slot, entry);
    void (async () => {
      try {
        await fs.promises.rm(dir, { recursive: true, force: true });
        await fs.promises.mkdir(dir, { recursive: true });
        const started = startGeneration(env, String(pf.file.path), transcode, dir, log);
        started.ready.then(resolveReady, rejectReady);
        started.done.then(resolveDone);
      } catch (err) {
        rejectReady(err instanceof Error ? err : new Error(String(err)));
        resolveDone();
      }
    })();
    void entry.done.finally(() => {
      if (inflight.get(slot) === entry) inflight.delete(slot);
    });
    generation = entry;
  }
  await raceSignal(generation.ready, signal);
  try {
    await evictHlsCache(config.dataDir, getSettings(db).cacheBudgetMb, key);
  } catch {
    // eviction is best-effort
  }
  return { dir, key };
}

export async function waitForHlsSegment(
  dataDir: string,
  key: string,
  segmentPath: string,
  timeoutMs = 20000,
): Promise<boolean> {
  const slot = activeKey(dataDir, key);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fs.promises.access(segmentPath);
      return true;
    } catch {
      // not written yet
    }
    if (!inflight.has(slot)) return false;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  try {
    await fs.promises.access(segmentPath);
    return true;
  } catch {
    return false;
  }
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
