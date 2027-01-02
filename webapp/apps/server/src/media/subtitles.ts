import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { SubtitleTrack, SubtitleTrackInfo } from "@xmo/shared";
import { type AppConfig, dataPaths, type MediaEnv } from "../config";
import { runChecked } from "./exec";
import { subtitleTracksFromProbeJson } from "./probe";

const NUMBER_TOKEN = /^-?\d+(?:\.\d+)?$/;
const DRAWING_COMMANDS = new Set(["m", "n", "l", "b", "s", "p", "c"]);

export function subtitleTracksForFile(file: any): SubtitleTrackInfo[] {
  if (!file?.probed_json) return [];
  try {
    return subtitleTracksFromProbeJson(JSON.parse(file.probed_json));
  } catch {
    return [];
  }
}

export function playbackSubtitleTracks(videoId: number, file: any): SubtitleTrack[] {
  return subtitleTracksForFile(file).map((track) => ({
    ...track,
    url: track.bitmap ? null : `/api/media/videos/${videoId}/subtitles/${track.index}`,
  }));
}

export function subtitleCacheKey(
  videoId: number,
  fileId: number,
  quickHash: string | null,
  trackIndex: number,
): string {
  const hash = (quickHash ?? "nohash").slice(0, 16);
  return `${videoId}-${fileId}-${hash}-${trackIndex}`;
}

export function subtitleCachePath(config: AppConfig, key: string): string {
  return path.join(dataPaths.subtitles(config.dataDir), `${key}.vtt`);
}

function isAssDrawingLine(line: string): boolean {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 3) return false;
  let i = 0;
  while (i < tokens.length) {
    const cmd = tokens[i]!.toLowerCase();
    if (!DRAWING_COMMANDS.has(cmd)) return false;
    i++;
    let numbers = 0;
    while (i < tokens.length && NUMBER_TOKEN.test(tokens[i]!)) {
      i++;
      numbers++;
    }
    if (numbers === 0) {
      if (cmd !== "c") return false;
    } else if (numbers < 2 || numbers % 2 !== 0) {
      return false;
    }
  }
  return true;
}

export function sanitizeWebVtt(input: string): string {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const blocks = text.split(/\n{2,}/);
  const cues: string[] = [];
  let sawHeader = false;
  for (const block of blocks) {
    const lines = block.split("\n");
    if (!sawHeader && lines[0]?.startsWith("WEBVTT")) {
      sawHeader = true;
      continue;
    }
    const timingIndex = lines.findIndex((line) => line.includes("-->"));
    if (timingIndex === -1) continue;
    const header = lines.slice(0, timingIndex + 1).map((line) => line.replace(/\s+$/, ""));
    const body = lines.slice(timingIndex + 1).filter((line) => !isAssDrawingLine(line));
    if (!body.some((line) => line.trim().length > 0)) continue;
    cues.push([...header, ...body].join("\n"));
  }
  return `WEBVTT\n\n${cues.length ? `${cues.join("\n\n")}\n` : ""}`;
}

async function convertSubtitleToVtt(
  env: MediaEnv,
  filePath: string,
  trackIndex: number,
  signal?: AbortSignal,
): Promise<string> {
  const result = await runChecked(
    env.ffmpegPath,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      filePath,
      "-map",
      `0:s:${trackIndex}`,
      "-c:s",
      "webvtt",
      "-f",
      "webvtt",
      "-",
    ],
    { signal, timeoutMs: 120_000, maxStdoutBytes: 64 * 1024 * 1024 },
  );
  return sanitizeWebVtt(result.stdout.toString("utf8"));
}

const inflight = new Map<string, Promise<string>>();

export async function ensureSubtitleVtt(args: {
  config: AppConfig;
  env: MediaEnv;
  videoId: number;
  file: any;
  trackIndex: number;
  signal?: AbortSignal;
}): Promise<string> {
  const { config, env, videoId, file, trackIndex, signal } = args;
  const key = subtitleCacheKey(videoId, Number(file.id), file.quick_hash ?? null, trackIndex);
  const cachePath = subtitleCachePath(config, key);
  try {
    return await fs.promises.readFile(cachePath, "utf8");
  } catch {
    // not cached yet
  }
  const existing = inflight.get(key);
  if (existing) return existing;
  const task = (async () => {
    const vtt = await convertSubtitleToVtt(env, String(file.path), trackIndex, signal);
    await fs.promises.mkdir(path.dirname(cachePath), { recursive: true });
    const tmpPath = `${cachePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    await fs.promises.writeFile(tmpPath, vtt, "utf8");
    try {
      await fs.promises.rename(tmpPath, cachePath);
    } catch (err) {
      await fs.promises.rm(tmpPath, { force: true }).catch(() => {});
      try {
        return await fs.promises.readFile(cachePath, "utf8");
      } catch {
        throw err;
      }
    }
    return vtt;
  })();
  inflight.set(key, task);
  try {
    return await task;
  } finally {
    if (inflight.get(key) === task) inflight.delete(key);
  }
}
