import fs from "node:fs";
import path from "node:path";
import type { SpriteMeta } from "@xmo/shared";
import { type AppConfig, dataPaths, type MediaEnv } from "../config";
import type { Db } from "../db/database";
import { getPrimaryFile } from "./hls";
import { generateSprites } from "./sprites";
import { generateThumb } from "./thumbs";

function previewKey(fileId: number, quickHash: string | null): string {
  return `${fileId}-${(quickHash ?? "nohash").slice(0, 16)}`;
}

async function assertSourceAvailable(filePath: string): Promise<void> {
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile() || stat.size === 0) {
    throw new Error(`Source file is missing or empty: ${path.basename(filePath)}`);
  }
}

export function thumbFilePath(config: AppConfig, thumbKey: string): string {
  return path.join(dataPaths.thumbs(config.dataDir), `${thumbKey}.webp`);
}

export function spriteDir(config: AppConfig, spriteKey: string): string {
  return path.join(dataPaths.sprites(config.dataDir), spriteKey);
}

export function spriteSheetPath(config: AppConfig, spriteKey: string, sheetIndex: number): string {
  return path.join(
    spriteDir(config, spriteKey),
    `sprite-${String(sheetIndex).padStart(3, "0")}.webp`,
  );
}

export function videoThumbReady(db: Db, config: AppConfig, videoId: number): boolean {
  const pf = getPrimaryFile(db, videoId);
  if (!pf?.file) return false;
  const key = previewKey(Number(pf.file.id), pf.file.quick_hash);
  return (
    pf.video.thumb_state === "ready" &&
    pf.video.thumb_key === key &&
    fs.existsSync(thumbFilePath(config, key))
  );
}

export function videoSpriteReady(db: Db, config: AppConfig, videoId: number): boolean {
  const pf = getPrimaryFile(db, videoId);
  if (!pf?.file) return false;
  const key = previewKey(Number(pf.file.id), pf.file.quick_hash);
  return (
    pf.video.sprite_state === "ready" &&
    pf.video.sprite_key === key &&
    fs.existsSync(spriteDir(config, key))
  );
}

/** Generates (or verifies) the poster thumbnail for a video. Returns true when a thumb is ready. */
export async function ensureVideoThumb(
  db: Db,
  config: AppConfig,
  env: MediaEnv,
  videoId: number,
  signal?: AbortSignal,
  opts: { force?: boolean } = {},
): Promise<boolean> {
  const pf = getPrimaryFile(db, videoId);
  if (!pf?.file) return false;
  const key = previewKey(Number(pf.file.id), pf.file.quick_hash);
  const out = thumbFilePath(config, key);
  const update = db.prepare("UPDATE videos SET thumb_key = ?, thumb_state = ? WHERE id = ?");

  if (!opts.force && videoThumbReady(db, config, videoId)) {
    return true;
  }
  try {
    await assertSourceAvailable(pf.file.path);
    await generateThumb(env, pf.file.path, pf.video.duration_ms, out, signal);
    update.run(key, "ready", videoId);
    return true;
  } catch (err) {
    if (signal?.aborted) throw err;
    update.run(null, "failed", videoId);
    return false;
  }
}

/** Generates (or verifies) scrub sprite sheets for a video. Returns true when sprites are ready. */
export async function ensureVideoSprite(
  db: Db,
  config: AppConfig,
  env: MediaEnv,
  videoId: number,
  signal?: AbortSignal,
  opts: { force?: boolean } = {},
): Promise<boolean> {
  const pf = getPrimaryFile(db, videoId);
  if (!pf?.file) return false;
  const key = previewKey(Number(pf.file.id), pf.file.quick_hash);
  const dir = spriteDir(config, key);
  const update = db.prepare(
    "UPDATE videos SET sprite_key = ?, sprite_meta = ?, sprite_state = ? WHERE id = ?",
  );

  if (!opts.force && videoSpriteReady(db, config, videoId)) {
    return true;
  }
  try {
    await assertSourceAvailable(pf.file.path);
    const meta: SpriteMeta = await generateSprites(
      env,
      pf.file.path,
      pf.video.duration_ms,
      dir,
      signal,
    );
    update.run(key, JSON.stringify(meta), "ready", videoId);
    return true;
  } catch (err) {
    if (signal?.aborted) throw err;
    update.run(null, null, "failed", videoId);
    return false;
  }
}
