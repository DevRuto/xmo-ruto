import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  SPRITE_COLS,
  SPRITE_ROWS,
  SPRITE_TILE_H,
  SPRITE_TILE_W,
  type SpriteMeta,
  spriteIntervalForDuration,
} from "@xmo/shared";
import type { MediaEnv } from "../config";
import { runChecked } from "./exec";

async function cleanupStaleTemps(outDir: string): Promise<void> {
  const parent = path.dirname(outDir);
  const prefix = `${path.basename(outDir)}.tmp-`;
  const entries = await fs.promises.readdir(parent).catch(() => []);
  await Promise.all(
    entries
      .filter((name) => name.startsWith(prefix))
      .map((name) =>
        fs.promises
          .rm(path.join(parent, name), { recursive: true, force: true })
          .catch(() => undefined),
      ),
  );
}

/**
 * Generates 160x90 scrub tiles tiled 10x10 into WebP sheets stored in outDir.
 * Frames are sampled at a duration-dependent interval (~150 frames per video).
 */
export async function generateSprites(
  env: MediaEnv,
  filePath: string,
  durationMs: number | null,
  outDir: string,
  signal?: AbortSignal,
): Promise<SpriteMeta> {
  const intervalMs = spriteIntervalForDuration(durationMs);
  await cleanupStaleTemps(outDir);
  const tmpDir = `${outDir}.tmp-${crypto.randomBytes(4).toString("hex")}`;
  await fs.promises.mkdir(tmpDir, { recursive: true });

  const filter = [
    `fps=1000/${intervalMs}`,
    `scale=${SPRITE_TILE_W}:${SPRITE_TILE_H}:force_original_aspect_ratio=decrease`,
    `pad=${SPRITE_TILE_W}:${SPRITE_TILE_H}:(ow-iw)/2:(oh-ih)/2:color=0x111111`,
    `tile=${SPRITE_COLS}x${SPRITE_ROWS}`,
  ].join(",");

  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-threads",
    "1",
    "-filter_threads",
    "1",
    "-i",
    filePath,
    "-an",
    "-vf",
    filter,
    "-fps_mode",
    "passthrough",
    "-start_number",
    "0",
    "-c:v",
    "libwebp",
    "-quality",
    "72",
    "-compression_level",
    "6",
    path.join(tmpDir, "sprite-%03d.webp"),
  ];

  try {
    await runChecked(env.ffmpegPath, args, { signal, timeoutMs: 600_000 });
    const sheets = (await fs.promises.readdir(tmpDir))
      .filter((name) => /^sprite-\d+\.webp$/.test(name))
      .sort();
    if (!sheets.length) throw new Error("sprite generation produced no sheets");

    const duration = Math.max(intervalMs, durationMs ?? intervalMs);
    const expectedFrames = Math.max(1, Math.ceil(duration / intervalMs));
    const capacity = sheets.length * SPRITE_COLS * SPRITE_ROWS;
    const meta: SpriteMeta = {
      tileW: SPRITE_TILE_W,
      tileH: SPRITE_TILE_H,
      cols: SPRITE_COLS,
      rows: SPRITE_ROWS,
      intervalMs,
      frameCount: Math.max(1, Math.min(expectedFrames, capacity)),
      sheetCount: sheets.length,
    };

    await fs.promises.rm(outDir, { recursive: true, force: true });
    await fs.promises.mkdir(path.dirname(outDir), { recursive: true });
    await fs.promises.rename(tmpDir, outDir);
    return meta;
  } catch (err) {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}
