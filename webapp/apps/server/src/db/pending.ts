import path from "node:path";
import {
  applyFilenameMapping,
  type FilenameMappingResult,
  type FilenameMappingRule,
  type PendingFileDto,
} from "@xmo/shared";
import { isPathInside } from "../paths";
import { type Db, nowIso, transaction } from "./database";
import { ensureCreators } from "./taxonomy";
import { createVideoRecord } from "./videos";

function parseGroups(json: string | null): Record<string, string> {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function parsePerformers(json: string | null): string[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function rowToPending(row: any): PendingFileDto {
  return {
    id: Number(row.id),
    path: row.path,
    fileName: path.basename(row.path),
    rootId: row.root_id === null || row.root_id === undefined ? null : Number(row.root_id),
    rootName: row.root_name ?? null,
    sizeBytes: Number(row.size_bytes),
    mtimeMs: Number(row.mtime_ms),
    quickHash: row.quick_hash ?? null,
    matched: Boolean(row.matched),
    ruleId: row.rule_id ?? null,
    ruleName: row.rule_name ?? null,
    groups: parseGroups(row.groups_json),
    title: row.title ?? "",
    code: row.code ?? "",
    performers: parsePerformers(row.performers_json),
    recordedAt: row.recorded_at ?? null,
    error: row.error ?? null,
    ignored: Boolean(row.ignored),
    edited: Boolean(row.edited),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const SELECT_WITH_ROOT = `SELECT p.*, r.name AS root_name
  FROM pending_files p LEFT JOIN library_roots r ON r.id = p.root_id`;

export function listPendingFiles(db: Db, includeIgnored = false): PendingFileDto[] {
  const rows = includeIgnored
    ? (db.prepare(`${SELECT_WITH_ROOT} ORDER BY p.created_at DESC, p.id DESC`).all() as any[])
    : (db
        .prepare(`${SELECT_WITH_ROOT} WHERE p.ignored = 0 ORDER BY p.created_at DESC, p.id DESC`)
        .all() as any[]);
  return rows.map(rowToPending);
}

export function getPendingFile(db: Db, id: number): PendingFileDto | null {
  const row = db.prepare(`${SELECT_WITH_ROOT} WHERE p.id = ?`).get(id) as any;
  return row ? rowToPending(row) : null;
}

export function findPendingByPath(db: Db, filePath: string): PendingFileDto | null {
  const row = db.prepare("SELECT * FROM pending_files WHERE path = ?").get(filePath) as any;
  return row ? rowToPending(row) : null;
}

export interface NewPendingInput {
  path: string;
  rootId: number | null;
  sizeBytes: number;
  mtimeMs: number;
  quickHash: string | null;
  mapping: FilenameMappingResult;
}

export function insertPendingFile(db: Db, input: NewPendingInput): PendingFileDto {
  const now = nowIso();
  const { mapping } = input;
  const result = db
    .prepare(
      `INSERT INTO pending_files(
         path, root_id, size_bytes, mtime_ms, quick_hash,
         matched, rule_id, rule_name, groups_json,
         title, code, performers_json, recorded_at, error,
         ignored, edited, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
    )
    .run(
      input.path,
      input.rootId,
      input.sizeBytes,
      input.mtimeMs,
      input.quickHash,
      mapping.matched ? 1 : 0,
      mapping.ruleId,
      mapping.ruleName,
      JSON.stringify(mapping.groups),
      mapping.title,
      mapping.code,
      JSON.stringify(mapping.performers),
      mapping.recordedAt,
      mapping.error,
      now,
      now,
    );
  return getPendingFile(db, Number(result.lastInsertRowid))!;
}

export function updatePendingDraft(
  db: Db,
  id: number,
  patch: { title?: string; code?: string; performers?: string[]; recordedAt?: string | null },
): PendingFileDto | null {
  const current = getPendingFile(db, id);
  if (!current) return null;
  const sets: string[] = [];
  const params: any[] = [];
  let touched = false;
  if (patch.title !== undefined) {
    sets.push("title = ?");
    params.push(patch.title);
    touched = true;
  }
  if (patch.code !== undefined) {
    sets.push("code = ?");
    params.push(patch.code);
    touched = true;
  }
  if (patch.performers !== undefined) {
    sets.push("performers_json = ?");
    params.push(JSON.stringify(patch.performers));
    touched = true;
  }
  if (patch.recordedAt !== undefined) {
    sets.push("recorded_at = ?");
    params.push(patch.recordedAt);
    touched = true;
  }
  if (!touched) return current;
  sets.push("edited = 1", "updated_at = ?");
  params.push(nowIso(), id);
  db.prepare(`UPDATE pending_files SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  return getPendingFile(db, id);
}

function mappingUpdate(db: Db, id: number, mapping: FilenameMappingResult, now: string): void {
  db.prepare(
    `UPDATE pending_files SET
       matched = ?, rule_id = ?, rule_name = ?, groups_json = ?,
       title = ?, code = ?, performers_json = ?, recorded_at = ?, error = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    mapping.matched ? 1 : 0,
    mapping.ruleId,
    mapping.ruleName,
    JSON.stringify(mapping.groups),
    mapping.title,
    mapping.code,
    JSON.stringify(mapping.performers),
    mapping.recordedAt,
    mapping.error,
    now,
    id,
  );
}

const REPARSE_CHUNK_SIZE = 200;

/** Re-applies the current filename rules to pending files that have not been edited by hand. */
export async function reparsePendingFiles(
  db: Db,
  rules: readonly FilenameMappingRule[],
): Promise<number> {
  const rows = db
    .prepare("SELECT id, path FROM pending_files WHERE ignored = 0 AND edited = 0")
    .all() as { id: number; path: string }[];
  if (!rows.length) return 0;
  const now = nowIso();
  for (let index = 0; index < rows.length; index += REPARSE_CHUNK_SIZE) {
    const chunk = rows.slice(index, index + REPARSE_CHUNK_SIZE);
    transaction(db, () => {
      for (const row of chunk) {
        mappingUpdate(db, Number(row.id), applyFilenameMapping(row.path, rules), now);
      }
    });
    if (index + REPARSE_CHUNK_SIZE < rows.length) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  }
  return rows.length;
}

export function restorePendingFile(
  db: Db,
  id: number,
  rules?: readonly FilenameMappingRule[],
): PendingFileDto | null {
  const row = db.prepare("SELECT * FROM pending_files WHERE id = ?").get(id) as any;
  if (!row) return null;
  const now = nowIso();
  transaction(db, () => {
    if (!row.edited && rules) {
      mappingUpdate(db, id, applyFilenameMapping(row.path, rules), now);
    }
    db.prepare("UPDATE pending_files SET ignored = 0, updated_at = ? WHERE id = ?").run(now, id);
  });
  return getPendingFile(db, id);
}

export function ignorePendingFile(db: Db, id: number): boolean {
  const result = db
    .prepare("UPDATE pending_files SET ignored = 1, updated_at = ? WHERE id = ? AND ignored = 0")
    .run(nowIso(), id);
  return Number(result.changes) > 0;
}

export function ignoreAllPending(db: Db): number {
  const result = db
    .prepare("UPDATE pending_files SET ignored = 1, updated_at = ? WHERE ignored = 0")
    .run(nowIso());
  return Number(result.changes);
}

export function createVideoFromMapping(
  db: Db,
  input: {
    title: string;
    code: string;
    performers: string[];
    recordedAt: string | null;
    sizeBytes: number;
  },
): number {
  const videoId = createVideoRecord(db, {
    title: input.title,
    code: input.code,
    recordedAt: input.recordedAt,
    sizeBytes: input.sizeBytes,
  });
  const creatorIds = ensureCreators(db, input.performers);
  const link = db.prepare(
    "INSERT OR IGNORE INTO video_creators(video_id, creator_id) VALUES (?, ?)",
  );
  for (const creatorId of creatorIds) link.run(videoId, creatorId);
  return videoId;
}

export interface AcceptedPendingFile {
  pendingId: number;
  videoId: number;
  fileId: number;
  path: string;
}

export function acceptPendingFile(db: Db, id: number): AcceptedPendingFile | null {
  return transaction(db, () => {
    const row = db
      .prepare("SELECT * FROM pending_files WHERE id = ? AND ignored = 0")
      .get(id) as any;
    if (!row) return null;
    const videoId = createVideoFromMapping(db, {
      title: row.title || path.basename(row.path),
      code: row.code ?? "",
      performers: parsePerformers(row.performers_json),
      recordedAt: row.recorded_at ?? null,
      sizeBytes: Number(row.size_bytes),
    });
    const now = nowIso();
    const inserted = db
      .prepare(
        "INSERT INTO files(video_id, path, size_bytes, mtime_ms, quick_hash, status, is_primary, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'present', 1, ?, ?)",
      )
      .run(
        videoId,
        row.path,
        Number(row.size_bytes),
        Number(row.mtime_ms),
        row.quick_hash ?? null,
        now,
        now,
      );
    db.prepare("DELETE FROM pending_files WHERE id = ?").run(id);
    return {
      pendingId: Number(row.id),
      videoId,
      fileId: Number(inserted.lastInsertRowid),
      path: row.path,
    };
  });
}

/** Drops pending rows whose files disappeared from a scanned root. */
export function prunePendingFiles(db: Db, rootPath: string, existingPaths: Set<string>): number {
  const rows = db.prepare("SELECT id, path FROM pending_files").all() as {
    id: number;
    path: string;
  }[];
  let removed = 0;
  for (const row of rows) {
    if (!isPathInside(rootPath, row.path)) continue;
    if (existingPaths.has(row.path)) continue;
    db.prepare("DELETE FROM pending_files WHERE id = ?").run(row.id);
    removed++;
  }
  return removed;
}
