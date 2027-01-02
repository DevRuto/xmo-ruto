import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { PlaybackInfo, PlaybackStrategy } from "@xmo/shared";
import { type AppConfig, dataPaths, type MediaEnv } from "../config";
import type { Db } from "../db/database";
import { getSettings } from "../db/misc";
import { playbackSubtitleTracks } from "./subtitles";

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

const HLS_SEGMENT_SECONDS = 4;
const HLS_LOOKAHEAD_SEGMENTS = 8;
const HLS_JUMP_AFTER_MS = 2500;
const HLS_IDLE_MS = 30_000;
const HLS_POLL_MS = 100;
const TRANSCODE_MARKER = ".progressive-v1";

export interface HlsPlaylistInfo {
  text: string;
  segmentCount: number;
  durations: number[];
}

function segmentFileName(index: number): string {
  return `seg-${String(index).padStart(5, "0")}.ts`;
}

function segmentStartSeconds(index: number): number {
  return index * HLS_SEGMENT_SECONDS;
}

export function hlsPlaylistForTranscode(video: {
  duration_ms?: number | null;
  fps?: number | null;
}): HlsPlaylistInfo | null {
  const durationMs = Number(video.duration_ms ?? 0);
  if (!Number.isFinite(durationMs) || durationMs <= 0) return null;
  const totalSeconds = durationMs / 1000;
  const segmentCount = Math.max(1, Math.ceil(totalSeconds / HLS_SEGMENT_SECONDS - 1e-6));
  const fps = Number(video.fps ?? 0);
  const frameRate = Number.isFinite(fps) && fps > 0 ? fps : null;
  const durations: number[] = [];
  for (let i = 0; i < segmentCount; i++) {
    const start = segmentStartSeconds(i);
    if (i === segmentCount - 1) {
      const end = frameRate ? Math.ceil(totalSeconds * frameRate) / frameRate : totalSeconds;
      durations.push(Math.max(0.001, end - start));
      continue;
    }
    if (frameRate) {
      const from = Math.ceil(start * frameRate);
      const to = Math.ceil((start + HLS_SEGMENT_SECONDS) * frameRate);
      durations.push(Math.max(0.001, (to - from) / frameRate));
    } else {
      durations.push(HLS_SEGMENT_SECONDS);
    }
  }
  const targetDuration = Math.max(1, ...durations.map((duration) => Math.ceil(duration)));
  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    `#EXT-X-TARGETDURATION:${targetDuration}`,
    "#EXT-X-MEDIA-SEQUENCE:0",
    "#EXT-X-PLAYLIST-TYPE:VOD",
    "#EXT-X-INDEPENDENT-SEGMENTS",
  ];
  durations.forEach((duration, index) => {
    lines.push(`#EXTINF:${duration.toFixed(6)},`, segmentFileName(index));
  });
  lines.push("#EXT-X-ENDLIST");
  return { text: `${lines.join("\n")}\n`, segmentCount, durations };
}

export type TranscodeCacheLayout = "progressive" | "legacy" | "stale" | "none";

export function transcodeCacheLayout(dir: string): TranscodeCacheLayout {
  let entries: string[];
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return "none";
  }
  if (entries.includes(TRANSCODE_MARKER)) return "progressive";
  if (playlistComplete(path.join(dir, "index.m3u8"))) return "legacy";
  return "stale";
}

interface TranscodeGeneration {
  slot: string;
  key: string;
  dir: string;
  startSeg: number;
  frontier: number;
  child: ReturnType<typeof spawn>;
  exit: Promise<void>;
  finished: boolean;
  failed: boolean;
  intentional: boolean;
  error?: Error;
  lastActive: number;
  waiters: number;
  timer?: NodeJS.Timeout;
}

const transcodeActive = new Map<string, TranscodeGeneration>();

function hlsTranscodeArgs(
  inputPath: string,
  dir: string,
  startSeg: number,
  playlistPath: string,
): string[] {
  const startTime = segmentStartSeconds(startSeg);
  return [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-copyts",
    "-start_at_zero",
    ...(startTime > 0 ? ["-ss", String(startTime)] : []),
    "-i",
    inputPath,
    "-map",
    "0:v:0",
    "-map",
    "0:a:0?",
    "-sn",
    "-dn",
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
    "-force_key_frames",
    `expr:gte(t,n_forced*${HLS_SEGMENT_SECONDS})`,
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-ac",
    "2",
    "-max_muxing_queue_size",
    "1024",
    "-f",
    "hls",
    "-hls_time",
    String(HLS_SEGMENT_SECONDS),
    "-hls_playlist_type",
    "vod",
    "-hls_flags",
    "independent_segments+temp_file",
    "-start_number",
    String(startSeg),
    "-hls_segment_filename",
    path.join(dir, "seg-%05d.ts"),
    playlistPath,
  ];
}

async function fileReady(file: string): Promise<boolean> {
  try {
    const stat = await fs.promises.stat(file);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}

async function cleanupTranscodeTemp(dir: string): Promise<void> {
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  await Promise.all(
    entries
      .filter(
        (entry) =>
          entry.isFile() &&
          (entry.name.endsWith(".tmp") ||
            (entry.name.startsWith(".gen-") && entry.name.endsWith(".m3u8"))),
      )
      .map((entry) => fs.promises.rm(path.join(dir, entry.name), { force: true }).catch(() => {})),
  );
}

async function prepareProgressiveDir(dir: string): Promise<void> {
  if (transcodeCacheLayout(dir) === "stale") {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
  await fs.promises.mkdir(dir, { recursive: true });
  const markerPath = path.join(dir, TRANSCODE_MARKER);
  try {
    await fs.promises.access(markerPath);
  } catch {
    await fs.promises.writeFile(markerPath, "1\n").catch(() => {});
  }
}

function stopTranscodeGeneration(gen: TranscodeGeneration): void {
  if (gen.intentional) return;
  gen.intentional = true;
  gen.finished = true;
  if (gen.timer) {
    clearInterval(gen.timer);
    gen.timer = undefined;
  }
  if (transcodeActive.get(gen.slot) === gen) transcodeActive.delete(gen.slot);
  try {
    gen.child.kill("SIGKILL");
  } catch {
    // already exited
  }
}

export function stopAllTranscodeGenerations(): void {
  for (const gen of [...transcodeActive.values()]) stopTranscodeGeneration(gen);
}

async function startTranscodeGeneration(
  db: Db,
  config: AppConfig,
  env: MediaEnv,
  inputPath: string,
  key: string,
  dir: string,
  startSeg: number,
  log?: (message: string) => void,
): Promise<TranscodeGeneration> {
  if (transcodeActive.size >= MAX_CONCURRENT_GENERATIONS) {
    const idle = [...transcodeActive.values()]
      .filter((generation) => generation.waiters === 0)
      .sort((a, b) => a.lastActive - b.lastActive)[0];
    if (idle) {
      stopTranscodeGeneration(idle);
    } else {
      throw Object.assign(new Error("Too many videos are being prepared for HLS; try again"), {
        status: 503,
      });
    }
  }
  await prepareProgressiveDir(dir);
  await cleanupTranscodeTemp(dir);
  const slot = activeKey(config.dataDir, key);
  const playlistPath = path.join(
    dir,
    `.gen-${startSeg}-${crypto.randomBytes(3).toString("hex")}.m3u8`,
  );
  const child = spawn(env.ffmpegPath, hlsTranscodeArgs(inputPath, dir, startSeg, playlistPath), {
    stdio: ["ignore", "ignore", "pipe"],
    windowsHide: true,
  });
  let resolveExit!: () => void;
  const exit = new Promise<void>((resolve) => {
    resolveExit = resolve;
  });
  const gen: TranscodeGeneration = {
    slot,
    key,
    dir,
    startSeg,
    frontier: startSeg - 1,
    child,
    exit,
    finished: false,
    failed: false,
    intentional: false,
    lastActive: Date.now(),
    waiters: 0,
  };
  let stderr = "";
  let closed = false;
  const finish = (error?: Error) => {
    if (closed) return;
    closed = true;
    gen.finished = true;
    if (!gen.intentional && error) {
      gen.failed = true;
      gen.error = error;
      log?.(error.message);
    }
    if (gen.timer) {
      clearInterval(gen.timer);
      gen.timer = undefined;
    }
    if (transcodeActive.get(slot) === gen) transcodeActive.delete(slot);
    void fs.promises.rm(playlistPath, { force: true }).catch(() => {});
    resolveExit();
  };
  child.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString("utf8");
    if (stderr.length > 8000) stderr = stderr.slice(-8000);
  });
  child.on("error", (error) => finish(new Error(`ffmpeg failed: ${error.message}`)));
  child.on("close", (code) => {
    if (code === 0) {
      finish();
    } else {
      const detail = stderr.trim().slice(-800) || `exit code ${code ?? "unknown"}`;
      finish(new Error(`ffmpeg failed: ${detail}`));
    }
  });
  gen.timer = setInterval(() => {
    if (gen.finished) {
      if (gen.timer) clearInterval(gen.timer);
      return;
    }
    if (gen.waiters === 0 && Date.now() - gen.lastActive > HLS_IDLE_MS) {
      stopTranscodeGeneration(gen);
    }
  }, 5000);
  transcodeActive.set(slot, gen);
  void evictHlsCache(config.dataDir, getSettings(db).cacheBudgetMb, key).catch(() => {});
  return gen;
}

async function advanceFrontier(gen: TranscodeGeneration): Promise<void> {
  for (;;) {
    const next = gen.frontier + 1;
    if (!(await fileReady(path.join(gen.dir, segmentFileName(next))))) return;
    if (gen.frontier === next - 1) gen.frontier = next;
    else if (gen.frontier < next - 1) return;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function ensureTranscodeHlsSegment(
  db: Db,
  config: AppConfig,
  env: MediaEnv,
  videoId: number,
  segmentIndex: number,
  signal?: AbortSignal,
  log?: (message: string) => void,
): Promise<string> {
  const pf = getPrimaryFile(db, videoId);
  if (!pf) throw Object.assign(new Error("Video not found"), { status: 404 });
  if (!pf.file) {
    throw Object.assign(new Error("No playable file is present for this video"), { status: 404 });
  }
  const transcode = hlsTranscode(pf.video);
  const key = hlsKey(videoId, pf.file.quick_hash, transcode);
  const dir = hlsDirForKey(config.dataDir, key);
  const slot = activeKey(config.dataDir, key);
  const segmentPath = path.join(dir, segmentFileName(segmentIndex));
  if (transcodeCacheLayout(dir) === "legacy") {
    if (await fileReady(segmentPath)) return segmentPath;
    throw Object.assign(new Error("Segment not found"), { status: 404 });
  }
  await prepareProgressiveDir(dir);
  let failures = 0;
  let failureMessage = "";
  let waitSince = Date.now();
  for (;;) {
    if (signal?.aborted) throw Object.assign(new Error("Request aborted"), { status: 499 });
    const activeNow = transcodeActive.get(slot);
    if (activeNow && !activeNow.finished) activeNow.lastActive = Date.now();
    if (await fileReady(segmentPath)) return segmentPath;
    let gen = transcodeActive.get(slot);
    if (!gen) {
      if (failures >= 2) {
        throw Object.assign(new Error(`Failed to prepare playback: ${failureMessage}`), {
          status: 500,
        });
      }
      gen = await startTranscodeGeneration(
        db,
        config,
        env,
        pf.file.path,
        key,
        dir,
        segmentIndex,
        log,
      );
      waitSince = Date.now();
      continue;
    }
    await advanceFrontier(gen);
    const waited = Date.now() - waitSince;
    const ahead = segmentIndex > gen.frontier;
    const seekableAhead = segmentIndex > gen.startSeg;
    if (
      segmentIndex < gen.startSeg ||
      segmentIndex > gen.frontier + HLS_LOOKAHEAD_SEGMENTS ||
      (ahead && seekableAhead && waited > HLS_JUMP_AFTER_MS)
    ) {
      stopTranscodeGeneration(gen);
      waitSince = Date.now();
      continue;
    }
    gen.waiters++;
    try {
      await Promise.race([delay(HLS_POLL_MS), gen.exit]);
    } finally {
      gen.waiters--;
      gen.lastActive = Date.now();
    }
    if (gen.intentional) continue;
    if (!(await fileReady(segmentPath))) {
      if (gen.finished) {
        if (gen.failed) {
          failures++;
          failureMessage = gen.error?.message ?? "ffmpeg failed";
          waitSince = Date.now();
          continue;
        }
        throw Object.assign(new Error("Segment not found"), { status: 404 });
      }
    }
  }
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
    subtitles: playbackSubtitleTracks(videoId, pf.file),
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
    if (transcodeActive.has(activeKey(dataDir, item.name))) continue;
    await fs.promises.rm(item.dir, { recursive: true, force: true }).catch(() => {});
    total -= item.size;
    removed++;
  }
  return removed;
}
