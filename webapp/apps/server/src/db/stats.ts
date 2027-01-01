import path from "node:path";
import type { RootStats, StatsDto, StorageStatsDto } from "@xmo/shared";
import { isHentaiPath, isJavPath } from "@xmo/shared";
import { isPathInside } from "../paths";
import type { Db } from "./database";
import { getMisakaRoot, listRoots } from "./misc";

export function getStorageStats(db: Db): StorageStatsDto {
  const misakaPath = getMisakaRoot(db)?.path ?? null;
  const rows = db
    .prepare(
      `SELECT f.path, f.size_bytes
       FROM files f JOIN videos v ON v.id = f.video_id
       WHERE f.status = 'present' AND v.deleted_at IS NULL`,
    )
    .all() as { path: string; size_bytes: number }[];
  let totalBytes = 0;
  let b2Bytes = 0;
  let misakaBytes = 0;
  let hentaiBytes = 0;
  let javBytes = 0;
  for (const row of rows) {
    const size = Math.max(0, Number(row.size_bytes ?? 0));
    totalBytes += size;
    if (misakaPath && isPathInside(misakaPath, row.path)) {
      if (isHentaiPath(row.path)) hentaiBytes += size;
      else if (isJavPath(row.path)) javBytes += size;
      else misakaBytes += size;
    } else {
      b2Bytes += size;
    }
  }
  return {
    totalBytes,
    b2Bytes,
    misakaBytes,
    hentaiBytes,
    javBytes,
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function getStats(db: Db): StatsDto {
  const row = db
    .prepare(
      `SELECT
         COUNT(*) AS videos,
         COALESCE(SUM(duration_ms), 0) AS duration_ms,
         COALESCE(SUM(size_bytes), 0) AS bytes,
         COALESCE(SUM(play_count), 0) AS plays,
         COALESCE(SUM(CASE WHEN favorite = 1 THEN 1 ELSE 0 END), 0) AS favorites,
         COALESCE(SUM(CASE WHEN resume_ms > 1000 THEN 1 ELSE 0 END), 0) AS in_progress
       FROM videos WHERE deleted_at IS NULL`,
    )
    .get() as any;

  const count = (table: "tags" | "creators" | "collections" | "markers") =>
    Number((db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as any).c);

  const trash = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM videos WHERE deleted_at IS NOT NULL").get() as any).c ??
      0,
  );
  const durationMs = Number(row.duration_ms ?? 0);
  const roots = listRoots(db);
  const thumbsStmt = db.prepare(
    `SELECT DISTINCT v.id AS video_id, v.thumb_key
     FROM videos v JOIN files f ON f.video_id = v.id
     WHERE f.status = 'present' AND v.deleted_at IS NULL AND v.thumb_key IS NOT NULL
       AND f.path LIKE ? ESCAPE '\\'
     ORDER BY v.created_at DESC, v.id DESC LIMIT 3`,
  );
  const rootVideoCountStmt = db.prepare(
    `SELECT COUNT(DISTINCT f.video_id) AS c
     FROM files f JOIN videos v ON v.id = f.video_id
     WHERE f.status = 'present' AND v.deleted_at IS NULL AND f.path LIKE ? ESCAPE '\\'`,
  );

  const rootStats: RootStats[] = roots.map((root) => {
    const prefix = `${escapeLike(root.path.replace(/[\\/]+$/, ""))}${escapeLike(path.sep)}%`;
    const thumbs = (thumbsStmt.all(prefix) as any[]).map((t) => ({
      videoId: Number(t.video_id),
      thumbKey: String(t.thumb_key),
    }));
    const videos = Number((rootVideoCountStmt.get(prefix) as any).c ?? 0);
    return {
      id: root.id,
      name: root.name,
      path: root.path,
      videos,
      missing: root.missingCount ?? 0,
      thumbs,
    };
  });

  return {
    videos: Number(row.videos ?? 0),
    trash,
    pendingFiles: Number(
      (db.prepare("SELECT COUNT(*) AS c FROM pending_files WHERE ignored = 0").get() as any).c ?? 0,
    ),
    durationMs,
    hours: durationMs / 3_600_000,
    bytes: Number(row.bytes ?? 0),
    plays: Number(row.plays ?? 0),
    favorites: Number(row.favorites ?? 0),
    inProgress: Number(row.in_progress ?? 0),
    tags: count("tags"),
    creators: count("creators"),
    collections: count("collections"),
    markers: count("markers"),
    roots: rootStats,
  };
}
