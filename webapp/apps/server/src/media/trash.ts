import fs from "node:fs";
import path from "node:path";
import type { TrashItemDto } from "@xmo/shared";
import { type AppConfig, dataPaths } from "../config";
import { type Db, nowIso, transaction } from "../db/database";
import { listRoots } from "../db/misc";
import { deleteVideoRecord, hydrateVideos, toFileDto } from "../db/videos";
import type { Logger } from "../log";
import { isPathInside } from "../paths";

interface TrashFileRow {
  id: number;
  video_id: number;
  path: string;
  status: string;
  trash_path: string | null;
}

interface MovedFile {
  fileId: number;
  from: string;
  to: string;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.promises.stat(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function moveFile(source: string, destination: string): Promise<void> {
  await fs.promises.mkdir(path.dirname(destination), { recursive: true });
  try {
    await fs.promises.rename(source, destination);
    return;
  } catch (error: any) {
    if (error?.code !== "EXDEV") throw error;
  }
  await fs.promises.copyFile(source, destination);
  await fs.promises.unlink(source);
}

async function rollbackMoves(moved: MovedFile[]): Promise<void> {
  for (const item of [...moved].reverse()) {
    try {
      await moveFile(item.to, item.from);
    } catch {
      // best-effort rollback
    }
  }
}

function uniqueDestination(dir: string, name: string): string {
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let candidate = path.join(dir, name);
  let suffix = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${stem}-${suffix}${ext}`);
    suffix++;
  }
  return candidate;
}

export function listTrash(db: Db): TrashItemDto[] {
  const rows = db
    .prepare("SELECT * FROM videos WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC, id DESC")
    .all() as any[];
  if (!rows.length) return [];
  const summaries = hydrateVideos(db, rows);
  const filesStmt = db.prepare(
    "SELECT * FROM files WHERE video_id = ? ORDER BY is_primary DESC, id ASC",
  );
  return rows.map((row, index) => {
    const summary = summaries[index]!;
    const files = (filesStmt.all(summary.id) as any[]).map(toFileDto);
    return {
      id: summary.id,
      title: summary.title,
      code: summary.code,
      details: summary.details,
      recordedAt: summary.recordedAt,
      durationMs: summary.durationMs,
      sizeBytes: summary.sizeBytes,
      thumbKey: summary.thumbKey,
      deletedAt: row.deleted_at,
      tags: summary.tags,
      creators: summary.creators,
      files,
    };
  });
}

export async function trashVideo(db: Db, config: AppConfig, videoId: number): Promise<boolean> {
  const video = db
    .prepare("SELECT id FROM videos WHERE id = ? AND deleted_at IS NULL")
    .get(videoId);
  if (!video) return false;

  const files = db
    .prepare(
      "SELECT id, video_id, path, status, trash_path FROM files WHERE video_id = ? ORDER BY is_primary DESC, id ASC",
    )
    .all(videoId) as unknown as TrashFileRow[];
  const trashDir = path.join(dataPaths.trash(config.dataDir), String(videoId));
  const moved: MovedFile[] = [];

  try {
    for (const file of files) {
      if (file.status !== "present" || !(await fileExists(file.path))) continue;
      const baseName = path.basename(file.path) || `file-${file.id}`;
      const destination = uniqueDestination(trashDir, `${file.id}-${baseName}`);
      await moveFile(file.path, destination);
      moved.push({ fileId: file.id, from: file.path, to: destination });
    }
  } catch (error) {
    await rollbackMoves(moved);
    throw error;
  }

  const movedByFile = new Map(moved.map((item) => [item.fileId, item]));
  try {
    transaction(db, () => {
      const now = nowIso();
      const updateFile = db.prepare(
        "UPDATE files SET status = ?, trash_path = ?, updated_at = ? WHERE id = ?",
      );
      for (const file of files) {
        const item = movedByFile.get(file.id);
        if (item) {
          updateFile.run("trashed", item.to, now, file.id);
        } else if (file.status === "present") {
          updateFile.run("missing", null, now, file.id);
        }
      }
      db.prepare("UPDATE videos SET deleted_at = ?, updated_at = ? WHERE id = ?").run(
        now,
        now,
        videoId,
      );
    });
  } catch (error) {
    await rollbackMoves(moved);
    throw error;
  }

  return true;
}

export async function restoreTrashedVideo(
  db: Db,
  config: AppConfig,
  videoId: number,
): Promise<"ok" | "not-found" | "conflict"> {
  const video = db
    .prepare("SELECT id FROM videos WHERE id = ? AND deleted_at IS NOT NULL")
    .get(videoId);
  if (!video) return "not-found";

  const trashRoot = dataPaths.trash(config.dataDir);
  const files = db
    .prepare(
      "SELECT id, video_id, path, status, trash_path FROM files WHERE video_id = ? AND status = 'trashed' ORDER BY is_primary DESC, id ASC",
    )
    .all(videoId) as unknown as TrashFileRow[];

  for (const file of files) {
    if (!file.trash_path || !isPathInside(trashRoot, file.trash_path)) {
      throw new Error("Trash file is outside the trash folder");
    }
    if (!(await fileExists(file.trash_path))) continue;
    if (await fileExists(file.path)) return "conflict";
  }

  const moved: MovedFile[] = [];
  try {
    for (const file of files) {
      if (!(await fileExists(file.trash_path!))) continue;
      await moveFile(file.trash_path!, file.path);
      moved.push({ fileId: file.id, from: file.trash_path!, to: file.path });
    }
  } catch (error) {
    await rollbackMoves(moved);
    throw error;
  }

  const movedByFile = new Set(moved.map((item) => item.fileId));
  try {
    transaction(db, () => {
      const now = nowIso();
      const updateFile = db.prepare(
        "UPDATE files SET status = ?, trash_path = NULL, updated_at = ? WHERE id = ?",
      );
      for (const file of files) {
        updateFile.run(movedByFile.has(file.id) ? "present" : "missing", now, file.id);
      }
      db.prepare("UPDATE videos SET deleted_at = NULL, updated_at = ? WHERE id = ?").run(
        now,
        videoId,
      );
    });
  } catch (error) {
    await rollbackMoves(moved);
    throw error;
  }

  await fs.promises
    .rm(path.join(trashRoot, String(videoId)), { recursive: true, force: true })
    .catch(() => {});
  return "ok";
}

export async function deleteVideoPermanently(
  db: Db,
  config: AppConfig,
  videoId: number,
  log?: Logger,
): Promise<boolean> {
  const video = db.prepare("SELECT id FROM videos WHERE id = ?").get(videoId);
  if (!video) return false;

  const roots = listRoots(db).map((root) => root.path);
  const trashRoot = dataPaths.trash(config.dataDir);
  const files = db
    .prepare("SELECT id, path, status, trash_path FROM files WHERE video_id = ?")
    .all(videoId) as unknown as TrashFileRow[];
  const errors: string[] = [];

  for (const file of files) {
    const targets: { path: string; bases: string[] }[] = [];
    if (file.status === "present" && file.path) {
      targets.push({ path: file.path, bases: roots });
    }
    if (file.trash_path) {
      targets.push({ path: file.trash_path, bases: [trashRoot] });
    }
    for (const target of targets) {
      if (!target.bases.some((base) => isPathInside(base, target.path))) {
        log?.warn(`Skipped deleting file outside managed storage: ${target.path}`);
        continue;
      }
      try {
        await fs.promises.unlink(target.path);
      } catch (error: any) {
        if (error?.code === "ENOENT") continue;
        errors.push(`${path.basename(target.path)}: ${error?.message ?? error}`);
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(`Could not delete ${errors.join("; ")}`);
  }
  await fs.promises
    .rm(path.join(trashRoot, String(videoId)), { recursive: true, force: true })
    .catch(() => {});
  return deleteVideoRecord(db, videoId);
}

export async function deleteTrashedVideo(
  db: Db,
  config: AppConfig,
  videoId: number,
): Promise<boolean> {
  const video = db
    .prepare("SELECT id FROM videos WHERE id = ? AND deleted_at IS NOT NULL")
    .get(videoId);
  if (!video) return false;

  const trashRoot = dataPaths.trash(config.dataDir);
  const files = db
    .prepare("SELECT id, trash_path FROM files WHERE video_id = ? AND trash_path IS NOT NULL")
    .all(videoId) as { id: number; trash_path: string }[];
  for (const file of files) {
    if (!isPathInside(trashRoot, file.trash_path)) continue;
    await fs.promises.rm(file.trash_path, { force: true });
  }
  await fs.promises.rm(path.join(trashRoot, String(videoId)), {
    recursive: true,
    force: true,
  });
  return deleteVideoRecord(db, videoId);
}
