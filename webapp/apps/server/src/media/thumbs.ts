import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { MediaEnv } from "../config";
import { runChecked } from "./exec";

async function cleanupStaleTemps(outFile: string): Promise<void> {
  const parent = path.dirname(outFile);
  const prefix = `${path.basename(outFile)}.tmp-`;
  const entries = await fs.promises.readdir(parent).catch(() => []);
  await Promise.all(
    entries
      .filter((name) => name.startsWith(prefix))
      .map((name) =>
        fs.promises.rm(path.join(parent, name), { force: true }).catch(() => undefined),
      ),
  );
}

/** Writes a 640px-wide WebP poster to outFile, sampling at ~25% of the duration. */
export async function generateThumb(
  env: MediaEnv,
  filePath: string,
  durationMs: number | null,
  outFile: string,
  signal?: AbortSignal,
): Promise<void> {
  await fs.promises.mkdir(path.dirname(outFile), { recursive: true });
  await cleanupStaleTemps(outFile);
  const tmp = `${outFile}.tmp-${crypto.randomBytes(4).toString("hex")}.webp`;
  const atMs = durationMs && durationMs > 10_000 ? Math.round(durationMs * 0.25) : 0;
  const args = ["-y", "-hide_banner", "-loglevel", "error"];
  if (atMs > 1000) args.push("-ss", (atMs / 1000).toFixed(3));
  args.push(
    "-i",
    filePath,
    "-frames:v",
    "1",
    "-vf",
    "scale=w='min(640,iw)':h=-2",
    "-c:v",
    "libwebp",
    "-quality",
    "80",
    "-compression_level",
    "6",
    tmp,
  );
  try {
    await runChecked(env.ffmpegPath, args, { signal, timeoutMs: 120_000 });
    await fs.promises.rename(tmp, outFile);
  } catch (err) {
    await fs.promises.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}
