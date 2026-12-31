import crypto from "node:crypto";
import fs from "node:fs";
import type { MediaEnv } from "../config";
import { runCommand } from "./exec";

const HEAD_TAIL = 64 * 1024;

/**
 * oshash-style quick hash: SHA-1 over the first and last 64 KiB plus the file size.
 * Cheap enough for large libraries and stable across renames/moves.
 */
export async function quickHash(filePath: string, sizeBytes: number): Promise<string> {
  const handle = await fs.promises.open(filePath, "r");
  try {
    const hash = crypto.createHash("sha1");
    hash.update("xmo-oshash-v1");
    if (sizeBytes <= HEAD_TAIL * 2) {
      const buf = Buffer.allocUnsafe(Math.max(0, sizeBytes));
      if (sizeBytes > 0) await handle.read(buf, 0, sizeBytes, 0);
      hash.update(buf);
    } else {
      const head = Buffer.allocUnsafe(HEAD_TAIL);
      const tail = Buffer.allocUnsafe(HEAD_TAIL);
      await handle.read(head, 0, HEAD_TAIL, 0);
      await handle.read(tail, 0, HEAD_TAIL, sizeBytes - HEAD_TAIL);
      hash.update(head);
      hash.update(tail);
    }
    hash.update(String(sizeBytes));
    return hash.digest("hex");
  } finally {
    await handle.close();
  }
}

export function quickHashSync(filePath: string, sizeBytes: number): string {
  const fd = fs.openSync(filePath, "r");
  try {
    const hash = crypto.createHash("sha1");
    hash.update("xmo-oshash-v1");
    if (sizeBytes <= HEAD_TAIL * 2) {
      const buf = Buffer.allocUnsafe(Math.max(0, sizeBytes));
      if (sizeBytes > 0) fs.readSync(fd, buf, 0, sizeBytes, 0);
      hash.update(buf);
    } else {
      const head = Buffer.allocUnsafe(HEAD_TAIL);
      const tail = Buffer.allocUnsafe(HEAD_TAIL);
      fs.readSync(fd, head, 0, HEAD_TAIL, 0);
      fs.readSync(fd, tail, 0, HEAD_TAIL, sizeBytes - HEAD_TAIL);
      hash.update(head);
      hash.update(tail);
    }
    hash.update(String(sizeBytes));
    return hash.digest("hex");
  } finally {
    fs.closeSync(fd);
  }
}

const N = 32;
const COS: number[][] = Array.from({ length: N }, (_, x) =>
  Array.from({ length: N }, (_, u) => Math.cos(((2 * x + 1) * u * Math.PI) / (2 * N))),
);

/** 64-bit perceptual hash from a 32x32 grayscale frame (top-left 8x8 DCT block, DC excluded). */
export function dctHash(pixels: Uint8Array): string {
  if (pixels.length < N * N) throw new Error("dctHash requires 1024 grayscale pixels");
  const tmp = new Float64Array(N * 8);
  for (let y = 0; y < N; y++) {
    for (let v = 0; v < 8; v++) {
      let sum = 0;
      const row = y * N;
      for (let x = 0; x < N; x++) sum += pixels[row + x]! * COS[x]![v]!;
      tmp[y * 8 + v] = sum;
    }
  }
  const coeffs = new Float64Array(64);
  for (let u = 0; u < 8; u++) {
    for (let v = 0; v < 8; v++) {
      let sum = 0;
      for (let y = 0; y < N; y++) sum += tmp[y * 8 + v]! * COS[y]![u]!;
      coeffs[u * 8 + v] = sum;
    }
  }
  const values = Array.from(coeffs.slice(1));
  const sorted = [...values].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  let hex = "";
  for (let group = 0; group < 16; group++) {
    let nibble = 0;
    for (let bit = 0; bit < 4; bit++) {
      const idx = group * 4 + bit;
      const coeff = idx === 0 ? 0 : coeffs[idx]!;
      if (coeff > median) nibble |= 1 << (3 - bit);
    }
    hex += nibble.toString(16);
  }
  return hex;
}

export async function phashFromFrame(
  env: MediaEnv,
  filePath: string,
  atMs: number,
  signal?: AbortSignal,
): Promise<string | null> {
  const args = ["-hide_banner", "-loglevel", "error"];
  if (atMs > 1000) args.push("-ss", (atMs / 1000).toFixed(3));
  args.push(
    "-i",
    filePath,
    "-frames:v",
    "1",
    "-vf",
    "scale=32:32:flags=bilinear,format=gray",
    "-f",
    "rawvideo",
    "-",
  );
  try {
    const result = await runCommand(env.ffmpegPath, args, {
      signal,
      timeoutMs: 60_000,
      maxStdoutBytes: 8192,
    });
    if (result.code !== 0 || result.stdout.length < N * N) return null;
    return dctHash(new Uint8Array(result.stdout.subarray(0, N * N)));
  } catch (err) {
    if (signal?.aborted) throw err;
    return null;
  }
}
