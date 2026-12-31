import type { AppConfig, MediaEnv } from "../config";
import { type Db, nowIso } from "../db/database";
import { updateVideo } from "../db/videos";
import type { Logger } from "../log";
import { phashFromFrame } from "./hash";
import { getPrimaryFile } from "./hls";
import { ensureVideoSprite, ensureVideoThumb } from "./previews";
import { probeFile } from "./probe";

export async function probeAndUpdate(args: {
  db: Db;
  env: MediaEnv;
  videoId: number;
  fileId: number;
  filePath: string;
  sizeBytes: number;
  log: Logger;
  signal?: AbortSignal;
}): Promise<void> {
  const { db, env, videoId, fileId, filePath, sizeBytes, log, signal } = args;
  try {
    const { result, raw } = await probeFile(env, filePath, signal);
    const atMs = result.durationMs ? Math.round(result.durationMs * 0.25) : 0;
    let phash: string | null = null;
    try {
      phash = await phashFromFrame(env, filePath, atMs, signal);
    } catch (err) {
      if (signal?.aborted) throw err;
    }
    updateVideo(db, videoId, {
      durationMs: result.durationMs,
      width: result.width,
      height: result.height,
      fps: result.fps,
      videoCodec: result.videoCodec,
      audioCodec: result.audioCodec,
      container: result.container,
      bitRate: result.bitRate,
      sizeBytes: result.sizeBytes > 0 ? result.sizeBytes : sizeBytes,
      phash,
    });
    db.prepare("UPDATE files SET probed_json = ?, updated_at = ? WHERE id = ?").run(
      JSON.stringify(raw),
      nowIso(),
      fileId,
    );
  } catch (err: any) {
    if (signal?.aborted) throw err;
    log.warn(`Probe failed for ${filePath}: ${err?.message ?? err}`);
  }
}

export interface IngestResult {
  thumbOk: boolean;
  spriteOk: boolean;
}

/** Probes a newly accepted video and generates its poster and scrub previews. */
export async function ingestVideo(args: {
  db: Db;
  config: AppConfig;
  env: MediaEnv;
  log: Logger;
  videoId: number;
  signal?: AbortSignal;
}): Promise<IngestResult> {
  const { db, config, env, log, videoId, signal } = args;
  const pf = getPrimaryFile(db, videoId);
  if (!pf?.file) return { thumbOk: false, spriteOk: false };
  await probeAndUpdate({
    db,
    env,
    videoId,
    fileId: Number(pf.file.id),
    filePath: String(pf.file.path),
    sizeBytes: Number(pf.file.size_bytes),
    log,
    signal,
  });
  const thumbOk = await ensureVideoThumb(db, config, env, videoId, signal);
  const spriteOk = await ensureVideoSprite(db, config, env, videoId, signal);
  return { thumbOk, spriteOk };
}
