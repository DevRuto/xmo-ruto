import fs from "node:fs";
import path from "node:path";
import { dataPaths } from "../config";
import type { Db } from "../db/database";

/** Deletes thumbnail files and sprite directories that are no longer referenced by any video. */
export async function pruneDerived(
  db: Db,
  dataDir: string,
): Promise<{ thumbs: number; sprites: number }> {
  let removedThumbs = 0;
  let removedSprites = 0;

  const thumbKeys = new Set(
    (
      db.prepare("SELECT thumb_key FROM videos WHERE thumb_key IS NOT NULL").all() as {
        thumb_key: string;
      }[]
    ).map((row) => `${row.thumb_key}.webp`),
  );
  const thumbDir = dataPaths.thumbs(dataDir);
  if (fs.existsSync(thumbDir)) {
    for (const name of await fs.promises.readdir(thumbDir)) {
      if (thumbKeys.has(name)) continue;
      try {
        await fs.promises.rm(path.join(thumbDir, name), { force: true, recursive: true });
        removedThumbs++;
      } catch {
        // ignore
      }
    }
  }

  const spriteKeys = new Set(
    (
      db.prepare("SELECT sprite_key FROM videos WHERE sprite_key IS NOT NULL").all() as {
        sprite_key: string;
      }[]
    ).map((row) => row.sprite_key),
  );
  const spriteDir = dataPaths.sprites(dataDir);
  if (fs.existsSync(spriteDir)) {
    for (const name of await fs.promises.readdir(spriteDir)) {
      if (spriteKeys.has(name)) continue;
      try {
        await fs.promises.rm(path.join(spriteDir, name), { recursive: true, force: true });
        removedSprites++;
      } catch {
        // ignore
      }
    }
  }

  return { thumbs: removedThumbs, sprites: removedSprites };
}
