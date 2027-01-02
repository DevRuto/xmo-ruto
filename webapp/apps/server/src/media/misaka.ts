import fs from "node:fs";
import path from "node:path";
import type { MisakaOverviewDto, MisakaRecoveryReportDto, MisakaStatusDto } from "@xmo/shared";
import type { AppConfig } from "../config";
import { type Db, nowIso } from "../db/database";
import {
  createMisakaMove,
  finishMisakaMove,
  listMisakaMovesByJob,
  listNonTerminalMisakaMoves,
  listRecentMisakaMoves,
  updateMisakaMove,
} from "../db/misaka";
import {
  ensureMisakaRoot,
  getJobRow,
  getMisakaRoot,
  getRawSetting,
  listJobRowsByType,
  listRoots,
  setRawSetting,
  updateJobRow,
} from "../db/misc";
import type { JobContext } from "../jobs/queue";
import type { Logger } from "../log";
import { isPathInside, samePath } from "../paths";
import { suppressWatchPath } from "../scanner/suppress";
import { quickHash } from "./hash";

interface PresentFileRow {
  id: number;
  video_id: number;
  path: string;
  size_bytes: number;
  quick_hash: string | null;
}

const NON_TERMINAL_MOVE_STATUSES = new Set(["pending", "copying", "copied", "relocated"]);
const TEMP_MISAKA_RE = /^\.xmo-misaka-.*\.part$/;

export function getMisakaStatus(db: Db, config: AppConfig): MisakaStatusDto {
  const root = config.misakaDir ? getMisakaRoot(db) : null;
  return {
    configured: Boolean(config.misakaDir),
    path: config.misakaDir ?? null,
    rootId: root?.id ?? null,
  };
}

export function presentVideoFiles(db: Db, videoIds: number[]): PresentFileRow[] {
  const unique = [...new Set(videoIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (!unique.length) return [];
  return db
    .prepare(
      `SELECT f.id, f.video_id, f.path, f.size_bytes, f.quick_hash
       FROM files f JOIN videos v ON v.id = f.video_id
       WHERE f.status = 'present' AND v.deleted_at IS NULL
         AND f.video_id IN (${unique.map(() => "?").join(",")})
       ORDER BY f.video_id, f.is_primary DESC, f.id`,
    )
    .all(...unique) as unknown as PresentFileRow[];
}

export function movableVideoIds(db: Db, misakaDir: string, videoIds: number[]): number[] {
  const files = presentVideoFiles(db, videoIds);
  const ids: number[] = [];
  const seen = new Set<number>();
  for (const file of files) {
    if (isPathInside(misakaDir, file.path)) continue;
    const videoId = Number(file.video_id);
    if (seen.has(videoId)) continue;
    seen.add(videoId);
    ids.push(videoId);
  }
  return ids;
}

export interface MisakaRelinkEntry {
  fileId: number;
  videoId: number;
  from: string;
  to: string;
}

export interface MisakaRelinkFailure {
  fileId: number;
  videoId: number;
  path: string;
  reason: string;
}

export interface MisakaRelinkResult {
  relinked: MisakaRelinkEntry[];
  skipped: MisakaRelinkFailure[];
}

export async function relinkMissingMisakaFiles(
  db: Db,
  config: AppConfig,
  opts: { videoIds?: number[] } = {},
): Promise<MisakaRelinkResult> {
  if (!config.misakaDir) {
    throw Object.assign(new Error("Misaka storage is not configured (XMO_MISAKA_DIR)"), {
      status: 400,
    });
  }
  const misakaDir = config.misakaDir;
  const misakaRoot = getMisakaRoot(db);
  const roots = listRoots(db).filter(
    (root) => root.id !== misakaRoot?.id && root.kind !== "misaka",
  );

  const uniqueIds = opts.videoIds
    ? [...new Set(opts.videoIds.filter((id) => Number.isInteger(id) && id > 0))]
    : null;
  if (uniqueIds && !uniqueIds.length) return { relinked: [], skipped: [] };

  const where = ["f.status = 'missing'", "v.deleted_at IS NULL"];
  const params: number[] = [];
  if (uniqueIds) {
    where.push(`f.video_id IN (${uniqueIds.map(() => "?").join(",")})`);
    params.push(...uniqueIds);
  }
  const rows = db
    .prepare(
      `SELECT f.id, f.video_id, f.path, f.size_bytes, f.quick_hash, f.is_primary
       FROM files f JOIN videos v ON v.id = f.video_id
       WHERE ${where.join(" AND ")}
       ORDER BY f.id`,
    )
    .all(...params) as unknown as {
    id: number;
    video_id: number;
    path: string;
    size_bytes: number;
    quick_hash: string | null;
    is_primary: number;
  }[];

  const relinked: MisakaRelinkEntry[] = [];
  const skipped: MisakaRelinkFailure[] = [];
  const now = nowIso();
  for (const file of rows) {
    if (!isPathInside(misakaDir, file.path)) continue;
    const relative = path.relative(misakaDir, file.path);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
      skipped.push({
        fileId: Number(file.id),
        videoId: Number(file.video_id),
        path: file.path,
        reason: "File path is not inside the Misaka root",
      });
      continue;
    }
    const expectedSize = Number(file.size_bytes);
    let match: { path: string; size: number; mtimeMs: number; hash: string } | null = null;
    let conflict = false;
    for (const root of roots) {
      const candidate = path.resolve(root.path, relative);
      if (!isPathInside(root.path, candidate)) continue;
      const taken = db
        .prepare("SELECT 1 AS x FROM files WHERE path = ? AND id != ? LIMIT 1")
        .get(candidate, file.id);
      if (taken) {
        conflict = true;
        continue;
      }
      let stat: fs.Stats;
      try {
        stat = await fs.promises.stat(candidate);
      } catch {
        continue;
      }
      if (!stat.isFile() || stat.size !== expectedSize) continue;
      const hash = await quickHash(candidate, stat.size);
      if (file.quick_hash && hash !== file.quick_hash) continue;
      match = { path: candidate, size: stat.size, mtimeMs: stat.mtimeMs, hash };
      break;
    }
    if (!match) {
      skipped.push({
        fileId: Number(file.id),
        videoId: Number(file.video_id),
        path: file.path,
        reason: conflict
          ? "Destination path is already in use"
          : "No matching file found in a library root",
      });
      continue;
    }
    db.prepare(
      "UPDATE files SET path = ?, size_bytes = ?, mtime_ms = ?, quick_hash = ?, status = 'present', updated_at = ? WHERE id = ?",
    ).run(match.path, match.size, match.mtimeMs, match.hash, now, file.id);
    if (file.is_primary) {
      db.prepare("UPDATE videos SET size_bytes = ?, updated_at = ? WHERE id = ?").run(
        match.size,
        now,
        file.video_id,
      );
    }
    relinked.push({
      fileId: Number(file.id),
      videoId: Number(file.video_id),
      from: file.path,
      to: match.path,
    });
  }
  return { relinked, skipped };
}

function sourceRootFor(roots: { path: string }[], filePath: string): string | null {
  let best: string | null = null;
  for (const root of roots) {
    if (!isPathInside(root.path, filePath)) continue;
    if (!best || root.path.length > best.length) best = root.path;
  }
  return best;
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await fs.promises.stat(target);
    return true;
  } catch {
    return false;
  }
}

function dbPathTaken(db: Db, candidate: string, exceptFileId?: number): boolean {
  const row =
    exceptFileId === undefined
      ? db.prepare("SELECT 1 AS x FROM files WHERE path = ? LIMIT 1").get(candidate)
      : db
          .prepare("SELECT 1 AS x FROM files WHERE path = ? AND id != ? LIMIT 1")
          .get(candidate, exceptFileId);
  return Boolean(row);
}

const activeMisakaDestinations = new Set<string>();

async function reserveDestination(
  db: Db,
  misakaDir: string,
  relative: string,
  reserved: Set<string>,
): Promise<string> {
  const dir = path.join(misakaDir, path.dirname(relative));
  const base = path.basename(relative);
  const ext = path.extname(base);
  const stem = base.slice(0, base.length - ext.length);
  let candidate = path.resolve(dir, base);
  let suffix = 2;
  while (
    reserved.has(candidate) ||
    activeMisakaDestinations.has(candidate) ||
    dbPathTaken(db, candidate) ||
    (await pathExists(candidate))
  ) {
    candidate = path.resolve(dir, `${stem}-${suffix}${ext}`);
    suffix++;
  }
  reserved.add(candidate);
  activeMisakaDestinations.add(candidate);
  return candidate;
}

function releaseDestination(destination: string): void {
  activeMisakaDestinations.delete(destination);
}

function copyWithProgress(
  source: string,
  destination: string,
  signal: AbortSignal,
  onBytes: (copied: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const reader = fs.createReadStream(source, { highWaterMark: 4 * 1024 * 1024 });
    const writer = fs.createWriteStream(destination);
    let settled = false;
    let copied = 0;
    const cleanup = () => {
      signal.removeEventListener("abort", onAbort);
    };
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reader.destroy();
      writer.destroy();
      reject(error);
    };
    const done = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const onAbort = () => fail(new Error("Aborted"));
    signal.addEventListener("abort", onAbort, { once: true });
    reader.on("data", (chunk: Buffer) => {
      copied += chunk.length;
      onBytes(copied);
    });
    reader.on("error", fail);
    writer.on("error", fail);
    writer.on("close", done);
    reader.pipe(writer);
  });
}

export async function moveVideosToMisaka(
  deps: { db: Db; config: AppConfig; log: Logger },
  ctx: JobContext,
  rawVideoIds: unknown,
): Promise<void> {
  const { db, config, log } = deps;
  const videoIds = Array.isArray(rawVideoIds)
    ? rawVideoIds.filter((id): id is number => Number.isInteger(id) && id > 0)
    : [];
  if (!config.misakaDir) throw new Error("Misaka storage is not configured (XMO_MISAKA_DIR)");
  const misakaDir = path.resolve(
    getMisakaRoot(db)?.path ?? ensureMisakaRoot(db, config.misakaDir).path,
  );
  await fs.promises.mkdir(misakaDir, { recursive: true });

  const sourceRoots = listRoots(db).filter(
    (root) => root.kind !== "misaka" && root.path && !isPathInside(misakaDir, root.path),
  );
  const rawCandidates: {
    file: PresentFileRow;
    sourceRoot: string;
    relative: string | null;
    destination: string | null;
  }[] = [];
  for (const file of presentVideoFiles(db, videoIds)) {
    if (isPathInside(misakaDir, file.path)) continue;
    const sourceRoot = sourceRootFor(sourceRoots, file.path);
    if (!sourceRoot) {
      log.warn(`Misaka move skipped file outside library roots: ${file.path}`);
      continue;
    }
    const relative = path.relative(sourceRoot, file.path);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
      rawCandidates.push({ file, sourceRoot, relative: null, destination: null });
      continue;
    }
    rawCandidates.push({ file, sourceRoot, relative, destination: null });
  }

  if (!rawCandidates.length) {
    ctx.progress(1, "Nothing to move to Misaka");
    return;
  }

  const reserved = new Set<string>();
  for (const item of rawCandidates) {
    if (!item.relative) continue;
    item.destination = await reserveDestination(db, misakaDir, item.relative, reserved);
  }
  const planned = rawCandidates.map((item) => {
    const move = createMisakaMove(db, {
      jobId: ctx.job.id,
      fileId: item.file.id,
      videoId: item.file.video_id,
      sourcePath: item.file.path,
      destinationPath: item.destination,
      sizeBytes: item.file.size_bytes,
    });
    return { ...item, moveId: move.id };
  });

  const totalBytes = planned.reduce((sum, item) => sum + Math.max(0, item.file.size_bytes), 0);
  const errors: string[] = [];
  const warnings: string[] = [];
  let completedBytes = 0;
  let moved = 0;
  const heldDestinations = new Set<string>();
  for (const item of planned) {
    if (item.destination) heldDestinations.add(item.destination);
  }

  try {
    for (let index = 0; index < planned.length; index++) {
      ctx.throwIfAborted();
      const item = planned[index]!;
      const { file, relative, moveId } = item;
      const source = file.path;
      const baseName = path.basename(source);
      const label = `Moving to Misaka ${index + 1}/${planned.length} — ${baseName}`;
      ctx.progress(totalBytes ? completedBytes / totalBytes : 0, label, [source]);

      let destination = item.destination;
      try {
        if (!relative || !destination) {
          finishMisakaMove(db, moveId, "failed", "Path is outside its library root");
          errors.push(`${baseName}: path is outside its library root`);
          continue;
        }
        updateMisakaMove(db, moveId, { status: "copying", startedAt: nowIso(), error: null });

        const tempPath = path.join(
          path.dirname(destination),
          `.xmo-misaka-${file.id}-${Date.now()}.${Math.random().toString(36).slice(2, 8)}.part`,
        );
        let stat: fs.Stats;
        try {
          stat = await fs.promises.stat(source);
          if (!stat.isFile()) throw new Error("source is not a file");
        } catch (error: any) {
          const message = `source unavailable (${error?.message ?? error})`;
          finishMisakaMove(db, moveId, "failed", message);
          errors.push(`${baseName}: ${message}`);
          continue;
        }

        try {
          await fs.promises.mkdir(path.dirname(destination), { recursive: true });
          const baseBytes = completedBytes;
          await copyWithProgress(source, tempPath, ctx.signal, (copied) => {
            if (!totalBytes) return;
            const fraction = Math.min(
              0.999,
              (baseBytes + Math.min(copied, stat.size)) / totalBytes,
            );
            ctx.progress(fraction, label, [source]);
          });
          ctx.throwIfAborted();

          const copiedStat = await fs.promises.stat(tempPath);
          if (copiedStat.size !== stat.size) {
            throw new Error(`size mismatch (${copiedStat.size} != ${stat.size})`);
          }
          if (file.quick_hash) {
            const copiedHash = await quickHash(tempPath, copiedStat.size);
            if (copiedHash !== file.quick_hash) throw new Error("quick hash mismatch");
          }

          if (dbPathTaken(db, destination, file.id) || (await pathExists(destination))) {
            releaseDestination(destination);
            heldDestinations.delete(destination);
            destination = await reserveDestination(db, misakaDir, relative, new Set(reserved));
            heldDestinations.add(destination);
            updateMisakaMove(db, moveId, { destinationPath: destination });
          }
          await fs.promises.rename(tempPath, destination);
          updateMisakaMove(db, moveId, { status: "copied", destinationPath: destination });

          let destStat: fs.Stats;
          try {
            const now = nowIso();
            destStat = await fs.promises.stat(destination);
            db.prepare(
              "UPDATE files SET path = ?, size_bytes = ?, mtime_ms = ?, updated_at = ? WHERE id = ?",
            ).run(destination, destStat.size, Math.round(destStat.mtimeMs), now, file.id);
            db.prepare("UPDATE videos SET updated_at = ? WHERE id = ?").run(now, file.video_id);
          } catch (error) {
            await fs.promises.rm(destination, { force: true }).catch(() => {});
            throw error;
          }
          updateMisakaMove(db, moveId, { status: "relocated", destinationPath: destination });

          let warning: string | null = null;
          suppressWatchPath(source);
          try {
            await fs.promises.unlink(source);
          } catch (error: any) {
            warning = `source file could not be deleted: ${error?.message ?? error}`;
            warnings.push(`${baseName}: ${warning}`);
            log.warn(`Misaka move could not delete source ${source}: ${error?.message ?? error}`);
          }
          finishMisakaMove(db, moveId, "done", warning);
          moved++;
          completedBytes += stat.size;
          ctx.progress(totalBytes ? Math.min(1, completedBytes / totalBytes) : 1, label, [source]);
        } catch (error: any) {
          if (ctx.signal.aborted) {
            await fs.promises.rm(tempPath, { force: true }).catch(() => {});
            finishMisakaMove(db, moveId, "cancelled", "Cancelled");
            throw error;
          }
          const message = String(error?.message ?? error);
          errors.push(`${baseName}: ${message}`);
          log.warn(`Misaka move failed for ${source}: ${message}`);
          finishMisakaMove(db, moveId, "failed", message);
          await fs.promises.rm(tempPath, { force: true }).catch(() => {});
        }
      } finally {
        if (destination) {
          releaseDestination(destination);
          heldDestinations.delete(destination);
        }
      }
    }
  } finally {
    for (const destination of heldDestinations) releaseDestination(destination);
  }

  const warningNote =
    warnings.length > 0 ? ` (${warnings.length} source file(s) could not be deleted)` : "";
  ctx.progress(
    1,
    `Moved ${moved}/${planned.length} file${planned.length === 1 ? "" : "s"} to Misaka${warningNote}`,
  );
  if (errors.length > 0) {
    throw new Error(
      `Moved ${moved}/${planned.length} files to Misaka; ${errors.length} failed: ${errors[0]}`,
    );
  }
}

interface FileVerification {
  ok: boolean;
  reason?: string;
  hashChecked: boolean;
  hashFailed: boolean;
}

async function verifyFile(
  filePath: string,
  expectedSize: number,
  expectedHash: string | null,
): Promise<FileVerification> {
  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(filePath);
  } catch {
    return { ok: false, reason: "file is missing", hashChecked: false, hashFailed: false };
  }
  if (!stat.isFile()) {
    return { ok: false, reason: "not a regular file", hashChecked: false, hashFailed: false };
  }
  if (expectedSize > 0 && stat.size !== expectedSize) {
    return {
      ok: false,
      reason: `size mismatch (${stat.size} != ${expectedSize})`,
      hashChecked: false,
      hashFailed: false,
    };
  }
  if (!expectedHash) {
    return { ok: true, hashChecked: false, hashFailed: false };
  }
  try {
    const actual = await quickHash(filePath, stat.size);
    if (actual !== expectedHash) {
      return { ok: false, reason: "quick hash mismatch", hashChecked: true, hashFailed: true };
    }
    return { ok: true, hashChecked: true, hashFailed: false };
  } catch (error: any) {
    return {
      ok: false,
      reason: `hash check failed (${error?.message ?? error})`,
      hashChecked: false,
      hashFailed: false,
    };
  }
}

function isNonTerminal(status: string): boolean {
  return NON_TERMINAL_MOVE_STATUSES.has(status);
}

/**
 * Crash/restart recovery and integrity checks for Misaka moves.
 * Runs at bootstrap (before serving) and on demand from the Misaka page.
 */
export async function recoverMisakaState(
  deps: { db: Db; config: AppConfig; log: Logger },
  opts: { reason: string },
): Promise<{ report: MisakaRecoveryReportDto; changed: boolean }> {
  const { db, config, log } = deps;
  const root = getMisakaRoot(db);
  const misakaDirRaw = root?.path ?? config.misakaDir;
  const report: MisakaRecoveryReportDto = {
    ranAt: nowIso(),
    reason: opts.reason,
    ok: true,
    tempFilesRemoved: 0,
    movesCompleted: 0,
    strayCopiesRemoved: 0,
    leftoverSourcesRemoved: 0,
    hashChecked: 0,
    hashFailures: 0,
    issues: [],
    actions: [],
  };
  if (!misakaDirRaw) return { report, changed: false };

  const misakaDir = path.resolve(misakaDirRaw);
  let changed = false;
  const issue = (message: string) => {
    if (report.issues.length < 100) report.issues.push(message);
  };
  const action = (message: string) => {
    if (report.actions.length < 200) report.actions.push(message);
  };
  const addVerification = (check: FileVerification) => {
    if (check.hashChecked) report.hashChecked++;
    if (check.hashFailed) report.hashFailures++;
  };

  try {
    await fs.promises.mkdir(misakaDir, { recursive: true });
    await fs.promises.access(misakaDir, fs.constants.W_OK);
  } catch (error: any) {
    issue(`Misaka folder is not writable (${misakaDir}): ${error?.message ?? error}`);
  }

  const walkMisakaDir = async (
    dir: string,
    visit: (filePath: string, name: string) => void | Promise<void>,
  ): Promise<void> => {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch (error: any) {
      issue(`Could not read Misaka folder ${dir}: ${error?.message ?? error}`);
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walkMisakaDir(full, visit);
      else if (entry.isFile()) await visit(full, entry.name);
    }
  };

  await walkMisakaDir(misakaDir, async (filePath, name) => {
    if (!TEMP_MISAKA_RE.test(name)) return;
    try {
      await fs.promises.unlink(filePath);
      report.tempFilesRemoved++;
      action(`Removed partial temp file ${path.relative(misakaDir, filePath)}`);
      changed = true;
    } catch (error: any) {
      issue(`Could not remove temp file ${filePath}: ${error?.message ?? error}`);
    }
  });

  const cleanupLeftoverSource = async (
    source: string,
    destination: string,
    fileId: number,
    expectedSize: number,
    expectedHash: string | null,
    title: string,
  ): Promise<string | null> => {
    if (samePath(source, destination) || !(await pathExists(source))) return null;
    const referenced = db
      .prepare("SELECT id FROM files WHERE path = ? AND id != ? LIMIT 1")
      .get(source, fileId);
    if (referenced) {
      issue(`Leftover source is referenced by another file record; left untouched: ${source}`);
      return null;
    }
    const check = await verifyFile(source, expectedSize, expectedHash);
    addVerification(check);
    if (!check.ok) {
      issue(`Leftover source failed verification (${check.reason}); left untouched: ${source}`);
      return null;
    }
    try {
      await fs.promises.unlink(source);
      report.leftoverSourcesRemoved++;
      action(`Removed leftover source copy of “${title}” at ${source}`);
      changed = true;
      return null;
    } catch (error: any) {
      const message = `Could not remove leftover source ${source}: ${error?.message ?? error}`;
      issue(message);
      return message;
    }
  };

  const affectedJobs = new Set<number>();
  const interruptedJobs = db
    .prepare(
      "SELECT id FROM jobs WHERE type = 'move-misaka' AND status = 'error' AND error LIKE 'Interrupted by server restart%'",
    )
    .all() as { id: number }[];
  for (const row of interruptedJobs) affectedJobs.add(Number(row.id));

  for (const move of listNonTerminalMisakaMoves(db)) {
    const job = getJobRow(db, move.jobId);
    if (opts.reason !== "startup" && job && (job.status === "queued" || job.status === "running")) {
      continue;
    }
    affectedJobs.add(move.jobId);
    const fileRow = db
      .prepare(
        `SELECT f.id, f.path, f.size_bytes, f.quick_hash, f.status, v.title, v.deleted_at
         FROM files f JOIN videos v ON v.id = f.video_id WHERE f.id = ?`,
      )
      .get(move.fileId) as any;
    if (!fileRow) {
      finishMisakaMove(db, move.id, "failed", "File record no longer exists");
      changed = true;
      issue(`Interrupted move #${move.id} references a missing file record`);
      continue;
    }
    const title = String(fileRow.title ?? `video #${move.videoId}`);
    const expectedSize = Math.max(0, Number(fileRow.size_bytes) || move.sizeBytes);
    const expectedHash = fileRow.quick_hash ?? null;
    const source = path.resolve(move.sourcePath);
    const destination = move.destinationPath ? path.resolve(move.destinationPath) : null;
    const dbPath = path.resolve(fileRow.path);

    if (!samePath(dbPath, source) && !(destination && samePath(dbPath, destination))) {
      finishMisakaMove(db, move.id, "failed", "Library path changed since the interrupted move");
      changed = true;
      issue(`Library path for “${title}” changed after the interrupted move; left untouched`);
      continue;
    }

    if (destination && samePath(dbPath, destination)) {
      const destinationCheck = await verifyFile(destination, expectedSize, expectedHash);
      addVerification(destinationCheck);
      if (!destinationCheck.ok) {
        const sourceCheck = await verifyFile(source, expectedSize, expectedHash);
        addVerification(sourceCheck);
        if (sourceCheck.ok) {
          const sourceStat = await fs.promises.stat(source);
          db.prepare(
            "UPDATE files SET path = ?, size_bytes = ?, mtime_ms = ?, updated_at = ? WHERE id = ?",
          ).run(source, sourceStat.size, Math.round(sourceStat.mtimeMs), nowIso(), move.fileId);
          changed = true;
          if ((await pathExists(destination)) && !dbPathTaken(db, destination, move.fileId)) {
            try {
              await fs.promises.unlink(destination);
              report.strayCopiesRemoved++;
              action(`Removed failed destination copy ${destination}`);
            } catch (error: any) {
              issue(
                `Could not remove failed destination ${destination}: ${error?.message ?? error}`,
              );
            }
          }
          finishMisakaMove(
            db,
            move.id,
            "failed",
            `Destination failed verification (${destinationCheck.reason}); restored source path`,
          );
          issue(
            `“${title}” failed verification at destination (${destinationCheck.reason}); restored the original library path`,
          );
        } else {
          finishMisakaMove(
            db,
            move.id,
            "failed",
            `Destination failed verification (${destinationCheck.reason}) and source is unavailable`,
          );
          changed = true;
          issue(
            `“${title}” failed verification at destination (${destinationCheck.reason}) and no valid source remains`,
          );
        }
        continue;
      }
      await cleanupLeftoverSource(
        source,
        destination,
        move.fileId,
        expectedSize,
        expectedHash,
        title,
      );
      finishMisakaMove(db, move.id, "done", null);
      changed = true;
      report.movesCompleted++;
      action(`Completed interrupted move of “${title}” at ${destination}`);
      continue;
    }

    if (destination && (await pathExists(destination))) {
      const destinationCheck = await verifyFile(destination, expectedSize, expectedHash);
      addVerification(destinationCheck);
      if (destinationCheck.ok) {
        const destStat = await fs.promises.stat(destination);
        db.prepare(
          "UPDATE files SET path = ?, size_bytes = ?, mtime_ms = ?, updated_at = ? WHERE id = ?",
        ).run(destination, destStat.size, Math.round(destStat.mtimeMs), nowIso(), move.fileId);
        changed = true;
        await cleanupLeftoverSource(
          source,
          destination,
          move.fileId,
          expectedSize,
          expectedHash,
          title,
        );
        updateMisakaMove(db, move.id, {
          status: "done",
          destinationPath: destination,
          error: null,
          finishedAt: nowIso(),
        });
        report.movesCompleted++;
        action(`Completed interrupted move of “${title}” to ${destination}`);
      } else {
        if (!dbPathTaken(db, destination)) {
          try {
            await fs.promises.unlink(destination);
            report.strayCopiesRemoved++;
            action(`Removed invalid stray copy ${destination}`);
            changed = true;
          } catch (error: any) {
            issue(`Could not remove stray copy ${destination}: ${error?.message ?? error}`);
          }
        } else {
          issue(`Stray copy path is already referenced by another file record: ${destination}`);
        }
        finishMisakaMove(
          db,
          move.id,
          "failed",
          `Interrupted copy failed verification (${destinationCheck.reason})`,
        );
        changed = true;
        issue(
          `Interrupted move of “${title}” failed verification (${destinationCheck.reason}); original file kept`,
        );
      }
      continue;
    }

    if (!(await pathExists(dbPath))) {
      issue(`Interrupted move of “${title}”: library file is missing at ${dbPath}`);
    }
    finishMisakaMove(db, move.id, "failed", "Interrupted by server restart before copy completed");
    changed = true;
    action(`Rolled back interrupted move of “${title}” (source kept)`);
  }

  for (const jobId of affectedJobs) {
    const job = getJobRow(db, jobId);
    if (!job || job.status === "done") continue;
    const jobRows = listMisakaMovesByJob(db, jobId);
    if (!jobRows.length) continue;
    if (jobRows.some((row) => isNonTerminal(row.status))) continue;
    const done = jobRows.filter((row) => row.status === "done").length;
    const notMoved = jobRows.filter(
      (row) => row.status === "failed" || row.status === "cancelled",
    ).length;
    if (notMoved === 0 && done === jobRows.length) {
      updateJobRow(db, jobId, {
        status: "done",
        progress: 1,
        files: null,
        error: null,
        message: `Recovered after server restart — moved ${done} file${done === 1 ? "" : "s"} to Misaka`,
        finishedAt: job.finishedAt ?? nowIso(),
      });
      changed = true;
      action(
        `Marked move job #${jobId} complete after recovery (${done} file${done === 1 ? "" : "s"})`,
      );
    } else if (job.status === "error") {
      const summary = `Interrupted by server restart — recovery: ${done} moved, ${notMoved} not moved`;
      updateJobRow(db, jobId, {
        message: "Failed — move interrupted",
        error: job.error?.includes("Interrupted by server restart") ? summary : job.error,
      });
      changed = true;
    }
  }

  const referenced = new Set<string>();
  const allFileRows = db.prepare("SELECT path FROM files").all() as { path: string }[];
  for (const row of allFileRows) referenced.add(path.resolve(row.path));

  const presentFiles = db
    .prepare(
      `SELECT f.id, f.video_id, f.path, f.size_bytes, f.quick_hash, v.title
       FROM files f JOIN videos v ON v.id = f.video_id
       WHERE f.status = 'present'`,
    )
    .all() as {
    id: number;
    video_id: number;
    path: string;
    size_bytes: number;
    quick_hash: string | null;
    title: string;
  }[];
  for (const file of presentFiles) {
    if (!isPathInside(misakaDir, file.path)) continue;
    const check = await verifyFile(
      file.path,
      Math.max(0, Number(file.size_bytes)),
      file.quick_hash ?? null,
    );
    addVerification(check);
    if (!check.ok) {
      issue(
        `Library file on Misaka failed verification (${check.reason}): ${file.path} (“${file.title}”)`,
      );
    }
  }

  await walkMisakaDir(misakaDir, (filePath, name) => {
    if (TEMP_MISAKA_RE.test(name)) return;
    const resolved = path.resolve(filePath);
    if (!referenced.has(resolved)) {
      issue(`Unreferenced file in Misaka folder: ${path.relative(misakaDir, filePath)}`);
    }
  });

  if (report.hashFailures > 0) report.ok = false;
  if (report.issues.length > 0) report.ok = false;
  setRawSetting(db, "misakaRecovery", report);
  if (report.actions.length > 0 || report.issues.length > 0) {
    log.info(
      `Misaka check (${opts.reason}): ${report.movesCompleted} recovered, ${report.tempFilesRemoved} temp removed, ${report.strayCopiesRemoved} stray removed, ${report.leftoverSourcesRemoved} leftover sources removed, ${report.hashChecked} hashes checked (${report.hashFailures} failed), ${report.issues.length} issue(s)`,
    );
  }
  return { report, changed };
}

export function getMisakaOverview(db: Db, config: AppConfig): MisakaOverviewDto {
  const status = getMisakaStatus(db, config);
  const jobs = listJobRowsByType(db, "move-misaka", 20);
  const moves = listRecentMisakaMoves(
    db,
    jobs.map((job) => job.id),
  );
  const misakaPath = getMisakaRoot(db)?.path ?? null;
  const totals = { videos: 0, files: 0, bytes: 0 };
  if (misakaPath) {
    const rows = db
      .prepare("SELECT path, video_id, size_bytes FROM files WHERE status = 'present'")
      .all() as { path: string; video_id: number; size_bytes: number }[];
    const videoIds = new Set<number>();
    for (const row of rows) {
      if (!isPathInside(misakaPath, row.path)) continue;
      totals.files++;
      totals.bytes += Math.max(0, Number(row.size_bytes ?? 0));
      videoIds.add(Number(row.video_id));
    }
    totals.videos = videoIds.size;
  }
  const recovery = getRawSetting<MisakaRecoveryReportDto>(db, "misakaRecovery");
  return { status, totals, jobs, moves, recovery: recovery ?? null };
}
