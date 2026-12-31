import path from "node:path";
import { applyFilenameMapping, type FilenameMappingRule } from "@xmo/shared";
import { type Db, nowIso, transaction } from "../db/database";
import { createVideoFromMapping, insertPendingFile } from "../db/pending";

export type RegisterOutcome = "relinked" | "added" | "pending" | "duplicate";

export interface RegisterResult {
  outcome: RegisterOutcome;
  videoId: number | null;
  fileId: number | null;
  pendingId: number | null;
}

function findFileByHash(
  db: Db,
  hash: string,
  size: number,
  status: "missing" | "present",
): { id: number; video_id: number } | null {
  const row = db
    .prepare(
      "SELECT id, video_id FROM files WHERE quick_hash = ? AND size_bytes = ? AND status = ? ORDER BY id LIMIT 1",
    )
    .get(hash, size, status) as { id: number; video_id: number } | undefined;
  return row ?? null;
}

/** Registers a newly discovered or uploaded file in the catalog using scanner invariants. */
export function registerDiscoveredFile(args: {
  db: Db;
  filePath: string;
  size: number;
  mtimeMs: number;
  hash: string;
  rootId: number | null;
  mappingRules: readonly FilenameMappingRule[];
  reviewNewFiles: boolean;
}): RegisterResult {
  const { db, filePath, size, mtimeMs, hash, rootId, mappingRules, reviewNewFiles } = args;
  const now = nowIso();

  const missingMatch = findFileByHash(db, hash, size, "missing");
  if (missingMatch) {
    db.prepare(
      "UPDATE files SET path = ?, size_bytes = ?, mtime_ms = ?, status = 'present', updated_at = ? WHERE id = ?",
    ).run(filePath, size, mtimeMs, now, missingMatch.id);
    const hasPrimary = db
      .prepare(
        "SELECT 1 AS x FROM files WHERE video_id = ? AND is_primary = 1 AND status = 'present'",
      )
      .get(missingMatch.video_id);
    if (!hasPrimary) {
      db.prepare("UPDATE files SET is_primary = 1 WHERE id = ?").run(missingMatch.id);
      db.prepare("UPDATE videos SET size_bytes = ?, updated_at = ? WHERE id = ?").run(
        size,
        now,
        missingMatch.video_id,
      );
    }
    return {
      outcome: "relinked",
      videoId: Number(missingMatch.video_id),
      fileId: Number(missingMatch.id),
      pendingId: null,
    };
  }

  const presentMatch = findFileByHash(db, hash, size, "present");
  if (presentMatch) {
    const inserted = db
      .prepare(
        "INSERT INTO files(video_id, path, size_bytes, mtime_ms, quick_hash, status, is_primary, probed_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'present', 0, ?, ?, ?)",
      )
      .run(presentMatch.video_id, filePath, size, mtimeMs, hash, null, now, now);
    return {
      outcome: "duplicate",
      videoId: Number(presentMatch.video_id),
      fileId: Number(inserted.lastInsertRowid),
      pendingId: null,
    };
  }

  const mapping = applyFilenameMapping(path.basename(filePath), mappingRules);

  if (reviewNewFiles) {
    const pending = insertPendingFile(db, {
      path: filePath,
      rootId,
      sizeBytes: size,
      mtimeMs,
      quickHash: hash,
      mapping,
    });
    return { outcome: "pending", videoId: null, fileId: null, pendingId: pending.id };
  }

  const created = transaction(db, () => {
    const videoId = createVideoFromMapping(db, {
      title: mapping.title,
      code: mapping.code,
      performers: mapping.performers,
      recordedAt: mapping.recordedAt,
      sizeBytes: size,
    });
    const inserted = db
      .prepare(
        "INSERT INTO files(video_id, path, size_bytes, mtime_ms, quick_hash, status, is_primary, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'present', 1, ?, ?)",
      )
      .run(videoId, filePath, size, mtimeMs, hash, now, now);
    return { videoId, fileId: Number(inserted.lastInsertRowid) };
  });
  return {
    outcome: "added",
    videoId: created.videoId,
    fileId: created.fileId,
    pendingId: null,
  };
}
