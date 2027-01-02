import path from "node:path";
import {
  defaultFilenameRules,
  type FilenameMappingRule,
  type JobDto,
  type JobStatus,
  type LibraryRootDto,
  type LibraryRootKind,
  type SettingsDto,
  sanitizeFilenameRules,
} from "@xmo/shared";
import { isPathInside, normalizeRootPath, samePath } from "../paths";
import { type Db, nowIso, transaction } from "./database";

export const DEFAULT_SETTINGS: SettingsDto = {
  watchEnabled: true,
  cacheBudgetMb: 2048,
  autoplay: false,
  defaultVolume: 1,
  ignorePatterns: [],
  reviewNewFiles: true,
  filenameRules: defaultFilenameRules(),
};

export function getSettings(db: Db): SettingsDto {
  const rows = db.prepare("SELECT key, value_json FROM settings").all() as {
    key: string;
    value_json: string;
  }[];
  const out: SettingsDto = {
    ...DEFAULT_SETTINGS,
    ignorePatterns: [],
    filenameRules: defaultFilenameRules(),
  };
  for (const row of rows) {
    if (!(row.key in DEFAULT_SETTINGS)) continue;
    try {
      const value = JSON.parse(row.value_json);
      if (row.key === "watchEnabled" && typeof value === "boolean") out.watchEnabled = value;
      if (row.key === "autoplay" && typeof value === "boolean") out.autoplay = value;
      if (row.key === "reviewNewFiles" && typeof value === "boolean") out.reviewNewFiles = value;
      if (row.key === "cacheBudgetMb" && typeof value === "number" && Number.isFinite(value)) {
        out.cacheBudgetMb = Math.max(128, Math.min(65536, Math.round(value)));
      }
      if (row.key === "defaultVolume" && typeof value === "number") {
        out.defaultVolume = Math.max(0, Math.min(1, value));
      }
      if (row.key === "ignorePatterns" && Array.isArray(value)) {
        out.ignorePatterns = value
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
          .slice(0, 100);
      }
      if (row.key === "filenameRules" && Array.isArray(value)) {
        out.filenameRules = sanitizeFilenameRules(value) as FilenameMappingRule[];
      }
    } catch {
      // ignore corrupt values
    }
  }
  return out;
}

export function updateSettings(db: Db, patch: Partial<SettingsDto>): SettingsDto {
  const stmt = db.prepare(
    "INSERT INTO settings(key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
  );
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof SettingsDto)[]) {
    if (patch[key] === undefined) continue;
    stmt.run(key, JSON.stringify(patch[key]));
  }
  return getSettings(db);
}

// ---------------------------------------------------------------------------
// Library roots
// ---------------------------------------------------------------------------

function rowToRoot(row: any): LibraryRootDto {
  return {
    id: Number(row.id),
    path: row.path,
    name: row.name,
    scanEnabled: Boolean(row.scan_enabled),
    kind: row.kind === "misaka" ? "misaka" : "library",
    createdAt: row.created_at,
  };
}

export function listRootPaths(db: Db): string[] {
  return (db.prepare("SELECT path FROM library_roots ORDER BY id").all() as { path: string }[]).map(
    (row) => row.path,
  );
}

export function listRoots(db: Db): LibraryRootDto[] {
  const rows = db
    .prepare("SELECT * FROM library_roots ORDER BY name COLLATE NOCASE, id")
    .all() as any[];
  const files = db.prepare("SELECT path, status FROM files").all() as {
    path: string;
    status: string;
  }[];
  return rows.map((row) => {
    const root = rowToRoot(row);
    let fileCount = 0;
    let missingCount = 0;
    for (const file of files) {
      if (file.status === "trashed") continue;
      if (isPathInside(root.path, file.path)) {
        fileCount++;
        if (file.status === "missing") missingCount++;
      }
    }
    return { ...root, videoCount: fileCount, missingCount };
  });
}

export function getRoot(db: Db, id: number): LibraryRootDto | null {
  const row = db.prepare("SELECT * FROM library_roots WHERE id = ?").get(id) as any;
  return row ? rowToRoot(row) : null;
}

export function findRootByPath(db: Db, rawPath: string): LibraryRootDto | null {
  const normalized = normalizeRootPath(rawPath);
  const rows = db.prepare("SELECT * FROM library_roots").all() as any[];
  const match = rows.find((row) => samePath(row.path, normalized));
  return match ? rowToRoot(match) : null;
}

export function addRoot(
  db: Db,
  rawPath: string,
  name?: string,
  opts: { kind?: LibraryRootKind; scanEnabled?: boolean } = {},
): LibraryRootDto {
  const normalized = normalizeRootPath(rawPath);
  const finalName = (name?.trim() || path.basename(normalized) || normalized).slice(0, 120);
  const result = db
    .prepare(
      "INSERT INTO library_roots(path, name, scan_enabled, kind, created_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(
      normalized,
      finalName,
      opts.scanEnabled === false ? 0 : 1,
      opts.kind ?? "library",
      nowIso(),
    );
  return getRoot(db, Number(result.lastInsertRowid))!;
}

export function ensureMisakaRoot(db: Db, misakaDir: string): LibraryRootDto {
  const normalized = normalizeRootPath(misakaDir);
  const existing = findRootByPath(db, normalized);
  if (existing) {
    if (existing.kind !== "misaka" || existing.scanEnabled) {
      db.prepare("UPDATE library_roots SET kind = 'misaka', scan_enabled = 0 WHERE id = ?").run(
        existing.id,
      );
    }
    return getRoot(db, existing.id)!;
  }
  return addRoot(db, normalized, "Misaka", { kind: "misaka", scanEnabled: false });
}

export function getMisakaRoot(db: Db): LibraryRootDto | null {
  const row = db
    .prepare("SELECT * FROM library_roots WHERE kind = 'misaka' ORDER BY id LIMIT 1")
    .get() as any;
  return row ? rowToRoot(row) : null;
}

export function updateRoot(
  db: Db,
  id: number,
  patch: { name?: string; scanEnabled?: boolean },
): LibraryRootDto | null {
  const current = getRoot(db, id);
  if (!current) return null;
  const name =
    patch.name !== undefined ? patch.name.trim().slice(0, 120) || current.name : current.name;
  const scanEnabled = patch.scanEnabled !== undefined ? patch.scanEnabled : current.scanEnabled;
  db.prepare("UPDATE library_roots SET name = ?, scan_enabled = ? WHERE id = ?").run(
    name,
    scanEnabled ? 1 : 0,
    id,
  );
  return getRoot(db, id);
}

export function removeRoot(db: Db, id: number): boolean {
  const root = getRoot(db, id);
  if (!root) return false;
  transaction(db, () => {
    const files = db.prepare("SELECT id, path FROM files WHERE status = 'present'").all() as {
      id: number;
      path: string;
    }[];
    const mark = db.prepare("UPDATE files SET status = 'missing', updated_at = ? WHERE id = ?");
    const now = nowIso();
    for (const file of files) {
      if (isPathInside(root.path, file.path)) mark.run(now, file.id);
    }
    const pending = db.prepare("SELECT id, path FROM pending_files").all() as {
      id: number;
      path: string;
    }[];
    const deletePending = db.prepare("DELETE FROM pending_files WHERE id = ?");
    for (const item of pending) {
      if (isPathInside(root.path, item.path)) deletePending.run(item.id);
    }
    db.prepare("DELETE FROM library_roots WHERE id = ?").run(id);
  });
  return true;
}

// ---------------------------------------------------------------------------
// Jobs persistence
// ---------------------------------------------------------------------------

export function rowToJob(row: any): JobDto {
  let files: string[] = [];
  if (typeof row.files_json === "string" && row.files_json.length > 0) {
    try {
      const parsed: unknown = JSON.parse(row.files_json);
      if (Array.isArray(parsed)) files = parsed.filter((f): f is string => typeof f === "string");
    } catch {
      files = [];
    }
  }
  return {
    id: Number(row.id),
    type: row.type,
    status: row.status as JobStatus,
    progress: Number(row.progress ?? 0),
    message: row.message ?? "",
    files,
    error: row.error ?? null,
    paramsJson: row.params_json ?? null,
    createdAt: row.created_at,
    startedAt: row.started_at ?? null,
    finishedAt: row.finished_at ?? null,
  };
}

export function createJobRow(db: Db, type: string, params?: unknown): JobDto {
  const result = db
    .prepare(
      "INSERT INTO jobs(type, status, progress, message, params_json, created_at) VALUES (?, 'queued', 0, '', ?, ?)",
    )
    .run(type, params === undefined ? null : JSON.stringify(params), nowIso());
  return getJobRow(db, Number(result.lastInsertRowid))!;
}

export function getJobRow(db: Db, id: number): JobDto | null {
  const row = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as any;
  return row ? rowToJob(row) : null;
}

export function listJobRows(db: Db, limit = 20): JobDto[] {
  const rows = db.prepare("SELECT * FROM jobs ORDER BY id DESC LIMIT ?").all(limit) as any[];
  return rows.map(rowToJob);
}

export function listJobRowsByType(db: Db, type: string, limit = 20): JobDto[] {
  const rows = db
    .prepare("SELECT * FROM jobs WHERE type = ? ORDER BY id DESC LIMIT ?")
    .all(type, limit) as any[];
  return rows.map(rowToJob);
}

export function getRawSetting<T = unknown>(db: Db, key: string): T | null {
  const row = db.prepare("SELECT value_json FROM settings WHERE key = ?").get(key) as
    | { value_json: string }
    | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return null;
  }
}

export function setRawSetting(db: Db, key: string, value: unknown): void {
  db.prepare(
    "INSERT INTO settings(key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
  ).run(key, JSON.stringify(value));
}

export function updateJobRow(
  db: Db,
  id: number,
  fields: {
    status?: JobStatus;
    progress?: number;
    message?: string;
    files?: string[] | null;
    error?: string | null;
    startedAt?: string | null;
    finishedAt?: string | null;
  },
): JobDto | null {
  const sets: string[] = [];
  const params: any[] = [];
  if (fields.status !== undefined) {
    sets.push("status = ?");
    params.push(fields.status);
  }
  if (fields.progress !== undefined) {
    sets.push("progress = ?");
    params.push(fields.progress);
  }
  if (fields.message !== undefined) {
    sets.push("message = ?");
    params.push(fields.message);
  }
  if (fields.files !== undefined) {
    sets.push("files_json = ?");
    params.push(fields.files && fields.files.length > 0 ? JSON.stringify(fields.files) : null);
  }
  if (fields.error !== undefined) {
    sets.push("error = ?");
    params.push(fields.error);
  }
  if (fields.startedAt !== undefined) {
    sets.push("started_at = ?");
    params.push(fields.startedAt);
  }
  if (fields.finishedAt !== undefined) {
    sets.push("finished_at = ?");
    params.push(fields.finishedAt);
  }
  if (!sets.length) return getJobRow(db, id);
  params.push(id);
  db.prepare(`UPDATE jobs SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  return getJobRow(db, id);
}

export function markInterruptedJobs(db: Db): void {
  db.prepare(
    "UPDATE jobs SET status = 'error', error = 'Interrupted by server restart', finished_at = ? WHERE status IN ('queued', 'running')",
  ).run(nowIso());
}

export function listVideoIdsNeedingIngest(db: Db): number[] {
  const rows = db
    .prepare(
      `SELECT DISTINCT v.id FROM videos v
       JOIN files f ON f.video_id = v.id AND f.is_primary = 1 AND f.status = 'present'
       WHERE v.deleted_at IS NULL
         AND (f.probed_json IS NULL OR v.thumb_state = 'pending' OR v.sprite_state = 'pending')
       ORDER BY v.id`,
    )
    .all() as { id: number }[];
  return rows.map((row) => Number(row.id));
}

export function pruneOldJobs(db: Db, keep = 200): void {
  db.prepare("DELETE FROM jobs WHERE id NOT IN (SELECT id FROM jobs ORDER BY id DESC LIMIT ?)").run(
    keep,
  );
}
