import fs from "node:fs";
import path from "node:path";
import { applyFilenameMapping, type FilenameMappingRule, type LibraryRootDto } from "@xmo/shared";
import type { AppConfig, MediaEnv } from "../config";
import { type Db, nowIso, transaction } from "../db/database";
import { getSettings, listRoots } from "../db/misc";
import {
  createVideoFromMapping,
  findPendingByPath,
  insertPendingFile,
  prunePendingFiles,
} from "../db/pending";
import { updateVideo } from "../db/videos";
import type { JobContext } from "../jobs/queue";
import type { Logger } from "../log";
import { quickHash } from "../media/hash";
import { getPrimaryFile } from "../media/hls";
import { probeAndUpdate } from "../media/ingest";
import { ensureVideoSprite, ensureVideoThumb } from "../media/previews";
import { isPathInside } from "../paths";
import { pruneDerived } from "./prune";
import { type WalkedFile, walkMediaFiles } from "./walk";

export interface ScanSummary {
  roots: number;
  scanned: number;
  added: number;
  pending: number;
  updated: number;
  relinked: number;
  missing: number;
  errors: number;
  thumbs: number;
  sprites: number;
}

export interface ScanDeps {
  db: Db;
  config: AppConfig;
  env: MediaEnv;
  log: Logger;
  ctx: JobContext;
}

interface FileRow {
  id: number;
  video_id: number;
  path: string;
  size_bytes: number;
  mtime_ms: number;
  quick_hash: string | null;
  status: string;
  is_primary: number;
}

function findFileByHash(
  db: Db,
  hash: string,
  size: number,
  status: "missing" | "present",
): FileRow | null {
  const row = db
    .prepare(
      "SELECT id, video_id, path, size_bytes, mtime_ms, quick_hash, status, is_primary FROM files WHERE quick_hash = ? AND size_bytes = ? AND status = ? ORDER BY id LIMIT 1",
    )
    .get(hash, size, status) as any;
  return row ?? null;
}

async function handleNewFile(args: {
  db: Db;
  env: MediaEnv;
  walked: WalkedFile;
  hash: string;
  rootId: number | null;
  mappingRules: readonly FilenameMappingRule[];
  reviewNewFiles: boolean;
  previewQueue: number[];
  log: Logger;
  signal: AbortSignal;
}): Promise<"relinked" | "added" | "pending" | "duplicate"> {
  const { db, env, walked, hash, rootId, mappingRules, reviewNewFiles, previewQueue, log, signal } =
    args;
  const now = nowIso();

  const missingMatch = findFileByHash(db, hash, walked.size, "missing");
  if (missingMatch) {
    db.prepare(
      "UPDATE files SET path = ?, size_bytes = ?, mtime_ms = ?, status = 'present', updated_at = ? WHERE id = ?",
    ).run(walked.path, walked.size, walked.mtimeMs, now, missingMatch.id);
    const hasPrimary = db
      .prepare(
        "SELECT 1 AS x FROM files WHERE video_id = ? AND is_primary = 1 AND status = 'present'",
      )
      .get(missingMatch.video_id);
    if (!hasPrimary) {
      db.prepare("UPDATE files SET is_primary = 1 WHERE id = ?").run(missingMatch.id);
      db.prepare("UPDATE videos SET size_bytes = ?, updated_at = ? WHERE id = ?").run(
        walked.size,
        now,
        missingMatch.video_id,
      );
    }
    previewQueue.push(Number(missingMatch.video_id));
    return "relinked";
  }

  const presentMatch = findFileByHash(db, hash, walked.size, "present");
  if (presentMatch) {
    db.prepare(
      "INSERT INTO files(video_id, path, size_bytes, mtime_ms, quick_hash, status, is_primary, probed_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'present', 0, ?, ?, ?)",
    ).run(presentMatch.video_id, walked.path, walked.size, walked.mtimeMs, hash, null, now, now);
    return "duplicate";
  }

  const mapping = applyFilenameMapping(path.basename(walked.path), mappingRules);

  if (reviewNewFiles) {
    insertPendingFile(db, {
      path: walked.path,
      rootId,
      sizeBytes: walked.size,
      mtimeMs: walked.mtimeMs,
      quickHash: hash,
      mapping,
    });
    return "pending";
  }

  const { videoId, fileId } = transaction(db, () => {
    const newVideoId = createVideoFromMapping(db, {
      title: mapping.title,
      code: mapping.code,
      performers: mapping.performers,
      recordedAt: mapping.recordedAt,
      sizeBytes: walked.size,
    });
    const inserted = db
      .prepare(
        "INSERT INTO files(video_id, path, size_bytes, mtime_ms, quick_hash, status, is_primary, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'present', 1, ?, ?)",
      )
      .run(newVideoId, walked.path, walked.size, walked.mtimeMs, hash, now, now);
    return { videoId: newVideoId, fileId: Number(inserted.lastInsertRowid) };
  });
  await probeAndUpdate({
    db,
    env,
    videoId,
    fileId,
    filePath: walked.path,
    sizeBytes: walked.size,
    log,
    signal,
  });
  previewQueue.push(videoId);
  return "added";
}

async function handleChangedFile(args: {
  db: Db;
  config: AppConfig;
  env: MediaEnv;
  existing: FileRow;
  walked: WalkedFile;
  hash: string;
  previewQueue: number[];
  log: Logger;
  signal: AbortSignal;
}): Promise<"updated" | "touched"> {
  const { db, env, existing, walked, hash, previewQueue, log, signal } = args;
  const now = nowIso();

  if (existing.quick_hash === hash && existing.size_bytes === walked.size) {
    if (existing.status === "present") {
      db.prepare("UPDATE files SET mtime_ms = ?, updated_at = ? WHERE id = ?").run(
        walked.mtimeMs,
        now,
        existing.id,
      );
      return "touched";
    }
    db.prepare(
      "UPDATE files SET status = 'present', mtime_ms = ?, size_bytes = ?, updated_at = ? WHERE id = ?",
    ).run(walked.mtimeMs, walked.size, now, existing.id);
    if (existing.is_primary) {
      db.prepare("UPDATE videos SET size_bytes = ?, updated_at = ? WHERE id = ?").run(
        walked.size,
        now,
        existing.video_id,
      );
    }
    previewQueue.push(Number(existing.video_id));
    return "touched";
  }

  db.prepare(
    "UPDATE files SET size_bytes = ?, mtime_ms = ?, quick_hash = ?, status = 'present', updated_at = ? WHERE id = ?",
  ).run(walked.size, walked.mtimeMs, hash, now, existing.id);

  if (!existing.is_primary) return "updated";

  updateVideo(db, existing.video_id, {
    sizeBytes: walked.size,
    thumbKey: null,
    thumbState: "pending",
    spriteKey: null,
    spriteMeta: null,
    spriteState: "pending",
  });
  await probeAndUpdate({
    db,
    env,
    videoId: existing.video_id,
    fileId: existing.id,
    filePath: walked.path,
    sizeBytes: walked.size,
    log,
    signal,
  });
  previewQueue.push(Number(existing.video_id));
  return "updated";
}

export async function runScan(
  deps: ScanDeps,
  opts: { rootId?: number } = {},
): Promise<ScanSummary> {
  const { db, config, env, log, ctx } = deps;
  const summary: ScanSummary = {
    roots: 0,
    scanned: 0,
    added: 0,
    pending: 0,
    updated: 0,
    relinked: 0,
    missing: 0,
    errors: 0,
    thumbs: 0,
    sprites: 0,
  };

  const allRoots = listRoots(db);
  const roots: LibraryRootDto[] =
    opts.rootId !== undefined
      ? allRoots.filter((root) => root.id === opts.rootId)
      : allRoots.filter((root) => root.scanEnabled);
  if (opts.rootId !== undefined && !roots.length) throw new Error("Library root not found");
  if (!roots.length) {
    ctx.progress(1, "No library roots configured");
    return summary;
  }

  const settings = getSettings(db);
  const mappingRules = settings.filenameRules;
  const reviewNewFiles = settings.reviewNewFiles;

  ctx.progress(0, "Walking library folders…");
  const rootWalks: { root: LibraryRootDto; files: WalkedFile[] }[] = [];
  for (const root of roots) {
    ctx.throwIfAborted();
    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(root.path);
    } catch {
      log.warn(`Root path unavailable, skipping: ${root.path}`);
      continue;
    }
    if (!stat.isDirectory()) {
      log.warn(`Root path is not a directory, skipping: ${root.path}`);
      continue;
    }
    const files = await walkMediaFiles(root.path, {
      onWarning: (message) => log.warn(message),
      extraPatterns: settings.ignorePatterns,
    });
    rootWalks.push({ root, files });
    summary.roots++;
  }

  const totalFiles = rootWalks.reduce((sum, item) => sum + item.files.length, 0);
  const previewQueue: number[] = [];
  let processed = 0;

  for (const { root, files } of rootWalks) {
    ctx.throwIfAborted();
    const allFiles = db
      .prepare(
        "SELECT id, video_id, path, size_bytes, mtime_ms, quick_hash, status, is_primary FROM files",
      )
      .all() as unknown as FileRow[];
    const rootFiles = allFiles.filter((file) => isPathInside(root.path, file.path));
    const walkedPaths = new Set(files.map((file) => file.path));

    const markMissing = db.prepare(
      "UPDATE files SET status = 'missing', updated_at = ? WHERE id = ?",
    );
    for (const file of rootFiles) {
      if (file.status === "present" && !walkedPaths.has(file.path)) {
        markMissing.run(nowIso(), file.id);
        summary.missing++;
      }
    }
    prunePendingFiles(db, root.path, walkedPaths);

    const byPath = new Map(rootFiles.map((file) => [file.path, file]));

    for (const walked of files) {
      ctx.throwIfAborted();
      processed++;
      summary.scanned++;
      ctx.progress(
        totalFiles ? (processed / totalFiles) * 0.7 : 0.7,
        `Scanning ${processed}/${totalFiles}`,
        [walked.path],
      );
      try {
        const existing = byPath.get(walked.path);
        if (!existing && findPendingByPath(db, walked.path)) continue;
        const hash = await quickHash(walked.path, walked.size);
        if (existing) {
          if (
            existing.status === "present" &&
            existing.quick_hash === hash &&
            existing.size_bytes === walked.size &&
            existing.mtime_ms === walked.mtimeMs
          ) {
            continue;
          }
          const outcome = await handleChangedFile({
            db,
            config,
            env,
            existing,
            walked,
            hash,
            previewQueue,
            log,
            signal: ctx.signal,
          });
          if (outcome === "updated") summary.updated++;
        } else {
          const outcome = await handleNewFile({
            db,
            env,
            walked,
            hash,
            rootId: root.id,
            mappingRules,
            reviewNewFiles,
            previewQueue,
            log,
            signal: ctx.signal,
          });
          if (outcome === "relinked") summary.relinked++;
          else if (outcome === "added") summary.added++;
          else if (outcome === "pending") summary.pending++;
        }
      } catch (err: any) {
        if (ctx.signal.aborted) throw err;
        summary.errors++;
        log.warn(`Scan failed for ${walked.path}: ${err?.message ?? err}`);
      }
    }
  }

  const seen = new Set<number>();
  const queue = previewQueue.filter((id) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  let previewDone = 0;
  const totalPreview = queue.length;
  let nextIndex = 0;
  const worker = async () => {
    while (true) {
      const idx = nextIndex++;
      if (idx >= queue.length) return;
      ctx.throwIfAborted();
      const videoId = queue[idx]!;
      const pf = getPrimaryFile(db, videoId);
      if (!pf?.file) {
        previewDone++;
        continue;
      }
      const thumbOk = await ensureVideoThumb(db, config, env, videoId, ctx.signal);
      if (thumbOk) summary.thumbs++;
      ctx.throwIfAborted();
      const spriteOk = await ensureVideoSprite(db, config, env, videoId, ctx.signal);
      if (spriteOk) summary.sprites++;
      previewDone++;
      ctx.progress(
        totalPreview ? 0.7 + (previewDone / totalPreview) * 0.3 : 1,
        `Generating previews ${previewDone}/${totalPreview}`,
        pf?.file?.path ? [pf.file.path] : [],
      );
    }
  };
  const workerCount = Math.max(1, Math.min(2, totalPreview));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  try {
    await pruneDerived(db, config.dataDir);
  } catch (err: any) {
    log.warn(`Preview cache pruning failed: ${err?.message ?? err}`);
  }

  ctx.progress(
    1,
    `Scanned ${summary.scanned} files — ${summary.added} added, ${summary.updated} updated, ${summary.relinked} relinked, ${summary.missing} missing${
      summary.pending ? `, ${summary.pending} pending review` : ""
    }`,
  );
  return summary;
}
