import fs from "node:fs";
import path from "node:path";
import type { SubtitleTrackInfo } from "@xmo/shared";
import type { MediaEnv } from "../config";
import { runChecked } from "./exec";

export interface ProbeResult {
  durationMs: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  container: string | null;
  bitRate: number | null;
  sizeBytes: number;
  subtitles: SubtitleTrackInfo[];
}

export interface ProbeOutput {
  result: ProbeResult;
  raw: unknown;
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseFraction(value: unknown): number | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parts = value.split("/");
  if (parts.length === 2) {
    const a = Number(parts[0]);
    const b = Number(parts[1]);
    if (Number.isFinite(a) && Number.isFinite(b) && b !== 0) {
      const fps = a / b;
      return fps > 0 ? Math.round(fps * 1000) / 1000 : null;
    }
    return null;
  }
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const EXT_CONTAINER: Record<string, string> = {
  ".mkv": "matroska",
  ".webm": "webm",
  ".mp4": "mp4",
  ".m4v": "mp4",
  ".mov": "mov",
  ".avi": "avi",
  ".wmv": "asf",
  ".asf": "asf",
  ".flv": "flv",
  ".mpg": "mpeg",
  ".mpeg": "mpeg",
  ".ts": "mpegts",
  ".m2ts": "mpegts",
  ".mts": "mpegts",
  ".3gp": "3gp",
  ".ogv": "ogg",
  ".vob": "mpeg",
};

const CONTAINER_PRIORITY = [
  "matroska",
  "webm",
  "mp4",
  "mov",
  "avi",
  "mpegts",
  "flv",
  "asf",
  "ogg",
  "mpeg",
  "3gp",
];

function resolveContainer(fileName: string | undefined, formatName: string): string | null {
  if (fileName) {
    const byExt = EXT_CONTAINER[path.extname(fileName).toLowerCase()];
    if (byExt) return byExt;
  }
  const tokens = formatName
    .split(",")
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean);
  for (const candidate of CONTAINER_PRIORITY) {
    if (tokens.includes(candidate)) return candidate;
  }
  return tokens[0] ?? null;
}

const TEXT_SUBTITLE_FORMATS = new Set([
  "ass",
  "ssa",
  "subrip",
  "srt",
  "webvtt",
  "mov_text",
  "text",
  "microdvd",
  "jacosub",
  "mpl2",
  "pjs",
  "realtext",
  "sami",
  "stl",
  "subviewer",
  "subviewer1",
  "vplayer",
  "ttml",
]);

function cleanTag(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

export function subtitleTracksFromProbeJson(json: any): SubtitleTrackInfo[] {
  const streams: any[] = Array.isArray(json?.streams) ? json.streams : [];
  return streams
    .filter((stream) => stream?.codec_type === "subtitle")
    .map((stream, index) => {
      const format = cleanTag(stream.codec_name)?.toLowerCase() ?? "unknown";
      return {
        index,
        format,
        language: cleanTag(stream.tags?.language),
        title: cleanTag(stream.tags?.title),
        default: stream.disposition?.default === 1,
        forced: stream.disposition?.forced === 1,
        bitmap: !TEXT_SUBTITLE_FORMATS.has(format),
      };
    });
}

export function parseProbeJson(json: any, fileName?: string): ProbeResult {
  const format = json?.format ?? {};
  const streams: any[] = Array.isArray(json?.streams) ? json.streams : [];
  const videoStream =
    streams.find((s) => s.codec_type === "video" && s.disposition?.attached_pic !== 1) ??
    streams.find((s) => s.codec_type === "video");
  const audioStream = streams.find((s) => s.codec_type === "audio");

  const rawDuration = toNumber(format.duration) ?? toNumber(videoStream?.duration);
  const durationMs = rawDuration !== null ? Math.round(rawDuration * 1000) : null;
  const bitRate = toNumber(format.bit_rate);
  const sizeBytes = Math.round(toNumber(format.size) ?? 0);
  const formatName = typeof format.format_name === "string" ? format.format_name : "";

  return {
    durationMs: durationMs !== null && durationMs > 0 ? durationMs : null,
    width: videoStream ? toNumber(videoStream.width) : null,
    height: videoStream ? toNumber(videoStream.height) : null,
    fps: parseFraction(videoStream?.avg_frame_rate) ?? parseFraction(videoStream?.r_frame_rate),
    videoCodec: videoStream?.codec_name ?? null,
    audioCodec: audioStream?.codec_name ?? null,
    container: resolveContainer(fileName, formatName),
    bitRate: bitRate !== null ? Math.round(bitRate) : null,
    sizeBytes,
    subtitles: subtitleTracksFromProbeJson(json),
  };
}

export async function probeFile(
  env: MediaEnv,
  filePath: string,
  signal?: AbortSignal,
): Promise<ProbeOutput> {
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile() || stat.size === 0) {
    throw new Error(`Source file is missing or empty: ${path.basename(filePath)}`);
  }
  const result = await runChecked(
    env.ffprobePath,
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", filePath],
    { signal, timeoutMs: 60_000, maxStdoutBytes: 16 * 1024 * 1024 },
  );
  const raw = JSON.parse(result.stdout.toString("utf8") || "{}");
  return { result: parseProbeJson(raw, filePath), raw };
}
