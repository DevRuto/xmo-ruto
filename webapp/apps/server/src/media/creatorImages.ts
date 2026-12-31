import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { type AppConfig, dataPaths } from "../config";

export const MAX_CREATOR_IMAGE_BYTES = 5 * 1024 * 1024;

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

const IMAGE_KEY_RE = /^[a-f0-9]{16}\.(jpg|png|webp|gif)$/;

export function detectImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return "image/gif";
  }
  return null;
}

export function creatorImageKey(bytes: Uint8Array, mime: string): string {
  const ext = MIME_TO_EXT[mime];
  if (!ext) throw new Error(`Unsupported creator image mime: ${mime}`);
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  return `${hash}.${ext}`;
}

export function imageMimeForKey(imageKey: string): string | null {
  if (!IMAGE_KEY_RE.test(imageKey)) return null;
  const ext = imageKey.slice(imageKey.lastIndexOf(".") + 1);
  return EXT_TO_MIME[ext] ?? null;
}

export function creatorImagePath(config: AppConfig, creatorId: number, imageKey: string): string {
  if (!IMAGE_KEY_RE.test(imageKey)) throw new Error("Invalid creator image key");
  const base = dataPaths.creatorImages(config.dataDir);
  const resolved = path.resolve(base, `${creatorId}-${imageKey}`);
  if (!resolved.startsWith(base + path.sep)) throw new Error("Invalid creator image path");
  return resolved;
}

export async function saveCreatorImage(
  config: AppConfig,
  creatorId: number,
  imageKey: string,
  bytes: Uint8Array,
): Promise<void> {
  const destination = creatorImagePath(config, creatorId, imageKey);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const temp = `${destination}.${process.pid}.${Date.now()}.tmp`;
  await fs.promises.writeFile(temp, bytes);
  await fs.promises.rename(temp, destination);
}

export async function deleteCreatorImageFile(
  config: AppConfig,
  creatorId: number,
  imageKey: string | null | undefined,
): Promise<void> {
  if (!imageKey) return;
  try {
    await fs.promises.unlink(creatorImagePath(config, creatorId, imageKey));
  } catch {
    // missing files are fine to clean up
  }
}
