import type { MisakaMoveDto, MisakaMoveStatus } from "@xmo/shared";
import { type Db, nowIso } from "./database";

function rowToMove(row: any): MisakaMoveDto {
  return {
    id: Number(row.id),
    jobId: Number(row.job_id),
    fileId: Number(row.file_id),
    videoId: Number(row.video_id),
    title: row.title ?? null,
    sourcePath: row.source_path,
    destinationPath: row.destination_path ?? null,
    sizeBytes: Number(row.size_bytes ?? 0),
    status: row.status as MisakaMoveStatus,
    error: row.error ?? null,
    startedAt: row.started_at ?? null,
    finishedAt: row.finished_at ?? null,
  };
}

const SELECT_MOVE = `SELECT m.*, v.title AS title FROM misaka_moves m LEFT JOIN videos v ON v.id = m.video_id`;

export function createMisakaMove(
  db: Db,
  input: {
    jobId: number;
    fileId: number;
    videoId: number;
    sourcePath: string;
    destinationPath: string | null;
    sizeBytes: number;
  },
): MisakaMoveDto {
  const result = db
    .prepare(
      `INSERT INTO misaka_moves(job_id, file_id, video_id, source_path, destination_path, size_bytes, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
    )
    .run(
      input.jobId,
      input.fileId,
      input.videoId,
      input.sourcePath,
      input.destinationPath,
      Math.max(0, Math.round(input.sizeBytes)),
    );
  return getMisakaMove(db, Number(result.lastInsertRowid))!;
}

export function getMisakaMove(db: Db, id: number): MisakaMoveDto | null {
  const row = db.prepare(`${SELECT_MOVE} WHERE m.id = ?`).get(id) as any;
  return row ? rowToMove(row) : null;
}

export function updateMisakaMove(
  db: Db,
  id: number,
  fields: {
    destinationPath?: string | null;
    status?: MisakaMoveStatus;
    error?: string | null;
    startedAt?: string | null;
    finishedAt?: string | null;
  },
): MisakaMoveDto | null {
  const sets: string[] = [];
  const params: any[] = [];
  if (fields.destinationPath !== undefined) {
    sets.push("destination_path = ?");
    params.push(fields.destinationPath);
  }
  if (fields.status !== undefined) {
    sets.push("status = ?");
    params.push(fields.status);
  }
  if (fields.error !== undefined) {
    sets.push("error = ?");
    params.push(fields.error === null ? null : String(fields.error).slice(0, 2000));
  }
  if (fields.startedAt !== undefined) {
    sets.push("started_at = ?");
    params.push(fields.startedAt);
  }
  if (fields.finishedAt !== undefined) {
    sets.push("finished_at = ?");
    params.push(fields.finishedAt);
  }
  if (!sets.length) return getMisakaMove(db, id);
  params.push(id);
  db.prepare(`UPDATE misaka_moves SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  return getMisakaMove(db, id);
}

export function listMisakaMovesByJob(db: Db, jobId: number): MisakaMoveDto[] {
  const rows = db
    .prepare(`${SELECT_MOVE} WHERE m.job_id = ? ORDER BY m.id ASC`)
    .all(jobId) as any[];
  return rows.map(rowToMove);
}

export function listRecentMisakaMoves(db: Db, jobIds: number[]): MisakaMoveDto[] {
  if (!jobIds.length) return [];
  const rows = db
    .prepare(
      `${SELECT_MOVE} WHERE m.job_id IN (${jobIds.map(() => "?").join(",")}) ORDER BY m.job_id DESC, m.id ASC`,
    )
    .all(...jobIds) as any[];
  return rows.map(rowToMove);
}

export function listNonTerminalMisakaMoves(db: Db): MisakaMoveDto[] {
  const rows = db
    .prepare(
      `${SELECT_MOVE} WHERE m.status IN ('pending','copying','copied','relocated') ORDER BY m.id ASC`,
    )
    .all() as any[];
  return rows.map(rowToMove);
}

export function listMisakaMoveJobIdsWithNonTerminal(db: Db): number[] {
  const rows = db
    .prepare(
      "SELECT DISTINCT job_id FROM misaka_moves WHERE status IN ('pending','copying','copied','relocated')",
    )
    .all() as { job_id: number }[];
  return rows.map((row) => Number(row.job_id));
}

export function finishMisakaMove(
  db: Db,
  id: number,
  status: MisakaMoveStatus,
  error: string | null = null,
): MisakaMoveDto | null {
  return updateMisakaMove(db, id, { status, error, finishedAt: nowIso() });
}
