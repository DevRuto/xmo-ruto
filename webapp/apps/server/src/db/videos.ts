import path from "node:path";
import type {
  CreatorDto,
  MarkerDto,
  SpriteMeta,
  TagDto,
  VideoDetail,
  VideoFileDto,
  VideoFilter,
  VideoSummary,
} from "@xmo/shared";
import { isPathInside, normalizeFolderPath } from "../paths";
import { type Db, nowIso, transaction } from "./database";

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function toTagDto(row: any): TagDto {
  return {
    id: Number(row.id),
    name: row.name,
    color: row.color ?? null,
    description: row.description ?? "",
    videoCount: row.video_count !== undefined ? Number(row.video_count) : undefined,
  };
}

export function toCreatorDto(row: any): CreatorDto {
  return {
    id: Number(row.id),
    name: row.name,
    description: row.description ?? "",
    imageKey: row.image_key ?? null,
    createdAt: row.created_at ?? "",
    rating: Number(row.rating ?? 0),
    videoCount: row.video_count !== undefined ? Number(row.video_count) : undefined,
    misakaVideoCount:
      row.misaka_video_count !== undefined ? Number(row.misaka_video_count) : undefined,
    javVideoCount: row.jav_video_count !== undefined ? Number(row.jav_video_count) : undefined,
    totalSizeBytes: row.total_size_bytes !== undefined ? Number(row.total_size_bytes) : undefined,
  };
}

export function toMarkerDto(row: any): MarkerDto {
  return {
    id: Number(row.id),
    videoId: Number(row.video_id),
    startMs: Number(row.start_ms),
    endMs: row.end_ms === null || row.end_ms === undefined ? null : Number(row.end_ms),
    title: row.title ?? "",
    tagId: row.tag_id === null || row.tag_id === undefined ? null : Number(row.tag_id),
    tagName: row.tag_name ?? null,
  };
}

export function toFileDto(row: any): VideoFileDto {
  return {
    id: Number(row.id),
    videoId: Number(row.video_id),
    path: row.path,
    sizeBytes: Number(row.size_bytes),
    mtimeMs: Number(row.mtime_ms),
    quickHash: row.quick_hash ?? null,
    status: row.status,
    isPrimary: Boolean(row.is_primary),
  };
}

function parseSpriteMeta(json: string | null): SpriteMeta | null {
  if (!json) return null;
  try {
    const parsed = JSON.parse(json);
    if (parsed && typeof parsed === "object" && typeof parsed.tileW === "number") {
      return parsed as SpriteMeta;
    }
  } catch {
    // ignore corrupt meta
  }
  return null;
}

export function hydrateVideos(db: Db, rows: any[]): VideoSummary[] {
  if (!rows.length) return [];
  const ids = rows.map((row) => Number(row.id));
  const placeholders = ids.map(() => "?").join(",");

  const tagRows = db
    .prepare(
      `SELECT vt.video_id, t.id, t.name, t.color, t.description
       FROM video_tags vt JOIN tags t ON t.id = vt.tag_id
       WHERE vt.video_id IN (${placeholders})
       ORDER BY t.name COLLATE NOCASE`,
    )
    .all(...ids) as any[];

  const creatorRows = db
    .prepare(
      `SELECT vc.video_id, c.id, c.name, c.description, c.created_at, c.rating
       FROM video_creators vc JOIN creators c ON c.id = vc.creator_id
       WHERE vc.video_id IN (${placeholders})
       ORDER BY c.name COLLATE NOCASE`,
    )
    .all(...ids) as any[];

  const markerRows = db
    .prepare(
      `SELECT video_id, COUNT(*) AS c FROM markers WHERE video_id IN (${placeholders}) GROUP BY video_id`,
    )
    .all(...ids) as any[];

  const fileRows = db
    .prepare(
      `SELECT video_id, path, status, is_primary, id FROM files WHERE video_id IN (${placeholders})
       ORDER BY is_primary DESC, id ASC`,
    )
    .all(...ids) as any[];
  const misakaRoot = db
    .prepare("SELECT path FROM library_roots WHERE kind = 'misaka' ORDER BY id LIMIT 1")
    .get() as { path: string } | undefined;
  const misakaPath = misakaRoot?.path ?? null;

  const tagsBy = new Map<number, TagDto[]>();
  for (const row of tagRows) {
    const list = tagsBy.get(row.video_id) ?? [];
    list.push(toTagDto(row));
    tagsBy.set(row.video_id, list);
  }

  const creatorsBy = new Map<number, CreatorDto[]>();
  for (const row of creatorRows) {
    const list = creatorsBy.get(row.video_id) ?? [];
    list.push(toCreatorDto(row));
    creatorsBy.set(row.video_id, list);
  }

  const markerCountBy = new Map<number, number>();
  for (const row of markerRows) markerCountBy.set(row.video_id, Number(row.c));

  const fileStatusBy = new Map<number, string>();
  const primaryPresentPathBy = new Map<number, string>();
  for (const row of fileRows) {
    const videoId = Number(row.video_id);
    const status = row.status === "present" ? "+" : "-";
    fileStatusBy.set(videoId, (fileStatusBy.get(videoId) ?? "") + status);
    if (row.status === "present" && !primaryPresentPathBy.has(videoId)) {
      primaryPresentPathBy.set(videoId, row.path);
    }
  }

  return rows.map((row) => {
    const id = Number(row.id);
    const fileFlags = fileStatusBy.get(id) ?? "";
    const hasPresent = fileFlags.includes("+");
    const hasMissing = fileFlags.includes("-");
    const fileStatus: VideoSummary["fileStatus"] =
      hasPresent && hasMissing ? "mixed" : hasPresent ? "present" : hasMissing ? "missing" : "none";
    const primaryPath = primaryPresentPathBy.get(id);
    const onMisaka = Boolean(misakaPath && primaryPath && isPathInside(misakaPath, primaryPath));
    return {
      id,
      title: row.title,
      code: row.code ?? "",
      details: row.details ?? "",
      recordedAt: row.recorded_at ?? null,
      rating: Number(row.rating ?? 0),
      favorite: Boolean(row.favorite),
      durationMs:
        row.duration_ms === null || row.duration_ms === undefined ? null : Number(row.duration_ms),
      width: row.width === null || row.width === undefined ? null : Number(row.width),
      height: row.height === null || row.height === undefined ? null : Number(row.height),
      fps: row.fps === null || row.fps === undefined ? null : Number(row.fps),
      videoCodec: row.video_codec ?? null,
      audioCodec: row.audio_codec ?? null,
      container: row.container ?? null,
      bitRate: row.bit_rate === null || row.bit_rate === undefined ? null : Number(row.bit_rate),
      sizeBytes: Number(row.size_bytes ?? 0),
      resumeMs: Number(row.resume_ms ?? 0),
      playCount: Number(row.play_count ?? 0),
      lastPlayedAt: row.last_played_at ?? null,
      thumbKey: row.thumb_key ?? null,
      thumbState: row.thumb_state ?? "pending",
      spriteKey: row.sprite_key ?? null,
      spriteMeta: parseSpriteMeta(row.sprite_meta ?? null),
      spriteState: row.sprite_state ?? "pending",
      fileStatus,
      onMisaka,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      tags: tagsBy.get(id) ?? [],
      creators: creatorsBy.get(id) ?? [],
      markerCount: markerCountBy.get(id) ?? 0,
    };
  });
}

function expandDateBound(value: string, edge: "start" | "end"): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return `${value}T${edge === "start" ? "00:00:00.000" : "23:59:59.999"}Z`;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toISOString();
}

function buildFtsQuery(q: string): string | null {
  const tokens = q
    .split(/\s+/)
    .map((t) => t.replace(/[^\p{L}\p{N}_]/gu, ""))
    .filter(Boolean)
    .slice(0, 8);
  if (!tokens.length) return null;
  return tokens.map((t) => `${t}*`).join(" AND ");
}

export interface VideoListResult {
  videos: VideoSummary[];
  total: number;
  limit: number;
  offset: number;
}

export function listVideos(db: Db, filter: VideoFilter): VideoListResult {
  const where: string[] = ["v.deleted_at IS NULL"];
  const params: any[] = [];

  if (filter.q) {
    const match = buildFtsQuery(filter.q);
    if (match) {
      where.push("v.id IN (SELECT rowid FROM videos_fts WHERE videos_fts MATCH ?)");
      params.push(match);
    }
  }

  for (const tagId of filter.tagsAll) {
    where.push("v.id IN (SELECT video_id FROM video_tags WHERE tag_id = ?)");
    params.push(tagId);
  }
  if (filter.tagsAny.length) {
    where.push(
      `v.id IN (SELECT video_id FROM video_tags WHERE tag_id IN (${filter.tagsAny.map(() => "?").join(",")}))`,
    );
    params.push(...filter.tagsAny);
  }
  for (const tagId of filter.tagsExclude) {
    where.push("v.id NOT IN (SELECT video_id FROM video_tags WHERE tag_id = ?)");
    params.push(tagId);
  }
  if (filter.creators.length) {
    where.push(
      `v.id IN (SELECT video_id FROM video_creators WHERE creator_id IN (${filter.creators.map(() => "?").join(",")}))`,
    );
    params.push(...filter.creators);
  }
  if (filter.collections.length) {
    where.push(
      `v.id IN (SELECT video_id FROM collection_videos WHERE collection_id IN (${filter.collections.map(() => "?").join(",")}))`,
    );
    params.push(...filter.collections);
  }
  if (filter.ratingMin !== undefined) {
    where.push("v.rating >= ?");
    params.push(filter.ratingMin);
  }
  if (filter.ratingMax !== undefined) {
    where.push("v.rating <= ?");
    params.push(filter.ratingMax);
  }
  if (filter.favorite !== undefined) {
    where.push("v.favorite = ?");
    params.push(filter.favorite ? 1 : 0);
  }
  if (filter.played !== undefined) {
    where.push(filter.played ? "v.play_count > 0" : "v.play_count = 0");
  }
  if (filter.inProgress !== undefined) {
    where.push(filter.inProgress ? "v.resume_ms > 1000" : "v.resume_ms <= 1000");
  }
  if (filter.rootId !== undefined || filter.folder !== undefined) {
    const rootRow =
      filter.rootId !== undefined
        ? (db.prepare("SELECT path FROM library_roots WHERE id = ?").get(filter.rootId) as
            | { path: string }
            | undefined)
        : undefined;
    const folder = filter.folder !== undefined ? normalizeFolderPath(filter.folder) : undefined;
    if (!rootRow || (filter.folder !== undefined && !folder)) {
      where.push("1 = 0");
    } else {
      const base = `${escapeLike(rootRow.path.replace(/[\\/]+$/, ""))}${escapeLike(path.sep)}`;
      const prefix = folder
        ? `${base}${escapeLike(folder.split("/").join(path.sep))}${escapeLike(path.sep)}%`
        : `${base}%`;
      where.push(
        "v.id IN (SELECT video_id FROM files WHERE status = 'present' AND path LIKE ? ESCAPE '\\')",
      );
      params.push(prefix);
    }
  }
  if (filter.hasMarkers !== undefined) {
    where.push(
      filter.hasMarkers
        ? "EXISTS (SELECT 1 FROM markers m WHERE m.video_id = v.id)"
        : "NOT EXISTS (SELECT 1 FROM markers m WHERE m.video_id = v.id)",
    );
  }
  if (filter.minDurationMs !== undefined) {
    where.push("v.duration_ms IS NOT NULL AND v.duration_ms >= ?");
    params.push(filter.minDurationMs);
  }
  if (filter.maxDurationMs !== undefined) {
    where.push("v.duration_ms IS NOT NULL AND v.duration_ms <= ?");
    params.push(filter.maxDurationMs);
  }
  if (filter.minHeight !== undefined) {
    where.push("v.height IS NOT NULL AND v.height >= ?");
    params.push(filter.minHeight);
  }
  if (filter.recordedFrom) {
    where.push("v.recorded_at IS NOT NULL AND v.recorded_at >= ?");
    params.push(expandDateBound(filter.recordedFrom, "start"));
  }
  if (filter.recordedTo) {
    where.push("v.recorded_at IS NOT NULL AND v.recorded_at <= ?");
    params.push(expandDateBound(filter.recordedTo, "end"));
  }
  if (filter.addedFrom) {
    where.push("v.created_at >= ?");
    params.push(expandDateBound(filter.addedFrom, "start"));
  }
  if (filter.addedTo) {
    where.push("v.created_at <= ?");
    params.push(expandDateBound(filter.addedTo, "end"));
  }

  const whereSql = where.join(" AND ");
  const dir = filter.order === "asc" ? "ASC" : "DESC";
  let orderBy: string;
  switch (filter.sort) {
    case "recorded":
      orderBy = `v.recorded_at IS NULL, v.recorded_at ${dir}, v.id ${dir}`;
      break;
    case "lastPlayed":
      orderBy = `v.last_played_at IS NULL, v.last_played_at ${dir}, v.id ${dir}`;
      break;
    case "title":
      orderBy = `v.title COLLATE NOCASE ${dir}, v.id ${dir}`;
      break;
    case "duration":
      orderBy = `v.duration_ms IS NULL, v.duration_ms ${dir}, v.id ${dir}`;
      break;
    case "rating":
      orderBy = `v.rating ${dir}, v.id ${dir}`;
      break;
    case "plays":
      orderBy = `v.play_count ${dir}, v.last_played_at IS NULL, v.last_played_at ${dir}, v.id ${dir}`;
      break;
    case "random":
      orderBy = "RANDOM()";
      break;
    default:
      orderBy = `v.created_at ${dir}, v.id ${dir}`;
      break;
  }

  const total = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM videos v WHERE ${whereSql}`).get(...params) as any).c,
  );
  const rows = db
    .prepare(`SELECT v.* FROM videos v WHERE ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...params, filter.limit, filter.offset) as any[];
  return { videos: hydrateVideos(db, rows), total, limit: filter.limit, offset: filter.offset };
}

export function getVideoSummary(db: Db, id: number): VideoSummary | null {
  const row = db.prepare("SELECT * FROM videos WHERE id = ? AND deleted_at IS NULL").get(id);
  if (!row) return null;
  return hydrateVideos(db, [row])[0] ?? null;
}

export function listMarkers(db: Db, videoId: number): MarkerDto[] {
  const rows = db
    .prepare(
      `SELECT m.*, t.name AS tag_name FROM markers m
       LEFT JOIN tags t ON t.id = m.tag_id
       WHERE m.video_id = ? ORDER BY m.start_ms ASC, m.id ASC`,
    )
    .all(videoId) as any[];
  return rows.map(toMarkerDto);
}

export function getMarker(db: Db, id: number): MarkerDto | null {
  const row = db
    .prepare(
      `SELECT m.*, t.name AS tag_name FROM markers m
       LEFT JOIN tags t ON t.id = m.tag_id WHERE m.id = ?`,
    )
    .get(id) as any;
  return row ? toMarkerDto(row) : null;
}

export function getVideoDetail(db: Db, id: number): VideoDetail | null {
  const row = db.prepare("SELECT * FROM videos WHERE id = ? AND deleted_at IS NULL").get(id) as any;
  if (!row) return null;
  const summary = hydrateVideos(db, [row])[0]!;
  const files = (
    db
      .prepare("SELECT * FROM files WHERE video_id = ? ORDER BY is_primary DESC, id ASC")
      .all(id) as any[]
  ).map(toFileDto);
  const markers = listMarkers(db, id);
  const collectionIds = (
    db.prepare("SELECT collection_id FROM collection_videos WHERE video_id = ?").all(id) as any[]
  ).map((r) => Number(r.collection_id));
  return { ...summary, phash: row.phash ?? null, files, markers, collectionIds };
}

export interface VideoPatch {
  title?: string;
  code?: string;
  details?: string;
  recordedAt?: string | null;
  rating?: number;
  favorite?: boolean;
  durationMs?: number | null;
  width?: number | null;
  height?: number | null;
  fps?: number | null;
  videoCodec?: string | null;
  audioCodec?: string | null;
  container?: string | null;
  bitRate?: number | null;
  sizeBytes?: number;
  resumeMs?: number;
  playCount?: number;
  lastPlayedAt?: string | null;
  phash?: string | null;
  thumbKey?: string | null;
  thumbState?: string;
  spriteKey?: string | null;
  spriteMeta?: SpriteMeta | null;
  spriteState?: string;
}

const PATCH_COLUMNS: Record<keyof VideoPatch, string> = {
  title: "title",
  code: "code",
  details: "details",
  recordedAt: "recorded_at",
  rating: "rating",
  favorite: "favorite",
  durationMs: "duration_ms",
  width: "width",
  height: "height",
  fps: "fps",
  videoCodec: "video_codec",
  audioCodec: "audio_codec",
  container: "container",
  bitRate: "bit_rate",
  sizeBytes: "size_bytes",
  resumeMs: "resume_ms",
  playCount: "play_count",
  lastPlayedAt: "last_played_at",
  phash: "phash",
  thumbKey: "thumb_key",
  thumbState: "thumb_state",
  spriteKey: "sprite_key",
  spriteMeta: "sprite_meta",
  spriteState: "sprite_state",
};

export function updateVideo(db: Db, id: number, patch: VideoPatch): void {
  const sets: string[] = [];
  const params: any[] = [];
  for (const key of Object.keys(patch) as (keyof VideoPatch)[]) {
    const value = patch[key];
    if (value === undefined) continue;
    sets.push(`${PATCH_COLUMNS[key]} = ?`);
    if (key === "favorite") params.push(value ? 1 : 0);
    else if (key === "spriteMeta") params.push(value ? JSON.stringify(value) : null);
    else params.push(value);
  }
  sets.push("updated_at = ?");
  params.push(nowIso());
  params.push(id);
  db.prepare(`UPDATE videos SET ${sets.join(", ")} WHERE id = ?`).run(...params);
}

export function createVideoRecord(
  db: Db,
  input: {
    title: string;
    code?: string;
    recordedAt: string | null;
    details?: string;
    sizeBytes: number;
  },
): number {
  const now = nowIso();
  const result = db
    .prepare(
      "INSERT INTO videos(title, code, details, recorded_at, size_bytes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      input.title,
      input.code ?? "",
      input.details ?? "",
      input.recordedAt,
      input.sizeBytes,
      now,
      now,
    );
  return Number(result.lastInsertRowid);
}

export function deleteVideoRecord(db: Db, id: number): boolean {
  const result = db.prepare("DELETE FROM videos WHERE id = ?").run(id);
  return Number(result.changes) > 0;
}

export function existingIds(
  db: Db,
  table: "tags" | "creators" | "collections",
  ids: number[],
): number[] {
  const unique = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
  if (!unique.length) return [];
  const rows = db
    .prepare(`SELECT id FROM ${table} WHERE id IN (${unique.map(() => "?").join(",")})`)
    .all(...unique) as any[];
  return rows.map((r) => Number(r.id));
}

export function setVideoTags(db: Db, videoId: number, tagIds: number[]): void {
  const valid = existingIds(db, "tags", tagIds);
  transaction(db, () => {
    db.prepare("DELETE FROM video_tags WHERE video_id = ?").run(videoId);
    const insert = db.prepare("INSERT OR IGNORE INTO video_tags(video_id, tag_id) VALUES (?, ?)");
    for (const tagId of valid) insert.run(videoId, tagId);
  });
}

export function setVideoCreators(db: Db, videoId: number, creatorIds: number[]): void {
  const valid = existingIds(db, "creators", creatorIds);
  transaction(db, () => {
    db.prepare("DELETE FROM video_creators WHERE video_id = ?").run(videoId);
    const insert = db.prepare(
      "INSERT OR IGNORE INTO video_creators(video_id, creator_id) VALUES (?, ?)",
    );
    for (const creatorId of valid) insert.run(videoId, creatorId);
  });
}

export interface BulkPatch {
  addTagIds?: number[];
  removeTagIds?: number[];
  addCollectionId?: number;
  removeCollectionId?: number;
  rating?: number;
  favorite?: boolean;
}

export function bulkUpdateVideos(db: Db, ids: number[], patch: BulkPatch): number {
  const unique = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
  if (!unique.length) return 0;
  let changed = 0;
  transaction(db, () => {
    const now = nowIso();
    const existingVideos = db
      .prepare(
        `SELECT id FROM videos WHERE id IN (${unique.map(() => "?").join(",")}) AND deleted_at IS NULL`,
      )
      .all(...unique) as any[];
    const videoIds = existingVideos.map((r) => Number(r.id));
    changed = videoIds.length;
    if (!changed) return;

    const addTags = existingIds(db, "tags", patch.addTagIds ?? []);
    const removeTags = existingIds(db, "tags", patch.removeTagIds ?? []);
    const addTagStmt = db.prepare(
      "INSERT OR IGNORE INTO video_tags(video_id, tag_id) VALUES (?, ?)",
    );
    const removeTagStmt = db.prepare("DELETE FROM video_tags WHERE video_id = ? AND tag_id = ?");
    for (const videoId of videoIds) {
      for (const tagId of addTags) addTagStmt.run(videoId, tagId);
      for (const tagId of removeTags) removeTagStmt.run(videoId, tagId);
      if (patch.rating !== undefined) {
        db.prepare("UPDATE videos SET rating = ?, updated_at = ? WHERE id = ?").run(
          patch.rating,
          now,
          videoId,
        );
      }
      if (patch.favorite !== undefined) {
        db.prepare("UPDATE videos SET favorite = ?, updated_at = ? WHERE id = ?").run(
          patch.favorite ? 1 : 0,
          now,
          videoId,
        );
      }
    }

    const addCollectionId = patch.addCollectionId;
    if (addCollectionId !== undefined && existingIds(db, "collections", [addCollectionId]).length) {
      for (const videoId of videoIds) {
        const maxRow = db
          .prepare(
            "SELECT COALESCE(MAX(position), -1) AS maxPos FROM collection_videos WHERE collection_id = ?",
          )
          .get(addCollectionId) as any;
        db.prepare(
          "INSERT OR IGNORE INTO collection_videos(collection_id, video_id, position) VALUES (?, ?, ?)",
        ).run(addCollectionId, videoId, Number(maxRow.maxPos) + 1);
      }
    }
    const removeCollectionId = patch.removeCollectionId;
    if (removeCollectionId !== undefined) {
      for (const videoId of videoIds) {
        db.prepare("DELETE FROM collection_videos WHERE collection_id = ? AND video_id = ?").run(
          removeCollectionId,
          videoId,
        );
      }
    }
  });
  return changed;
}

export function addVideoProgress(
  db: Db,
  id: number,
  input: { positionMs: number; completed?: boolean },
): VideoDetail | null {
  const current = db
    .prepare("SELECT resume_ms, duration_ms FROM videos WHERE id = ? AND deleted_at IS NULL")
    .get(id) as any;
  if (!current) return null;
  const now = nowIso();
  if (input.completed) {
    db.prepare("UPDATE videos SET resume_ms = 0, updated_at = ? WHERE id = ?").run(now, id);
  } else {
    let position = Math.max(0, Math.round(input.positionMs));
    const duration = current.duration_ms === null ? null : Number(current.duration_ms);
    if (duration !== null) {
      const margin = Math.min(5000, duration * 0.05);
      if (position > duration - margin) position = 0;
    }
    db.prepare("UPDATE videos SET resume_ms = ?, updated_at = ? WHERE id = ?").run(
      position,
      now,
      id,
    );
  }
  return getVideoDetail(db, id);
}

export function markVideoPlayed(db: Db, id: number): VideoDetail | null {
  const now = nowIso();
  const result = db
    .prepare(
      "UPDATE videos SET play_count = play_count + 1, last_played_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL",
    )
    .run(now, now, id);
  if (Number(result.changes) === 0) return null;
  return getVideoDetail(db, id);
}

export function createMarker(
  db: Db,
  videoId: number,
  input: { startMs: number; endMs?: number | null; title?: string; tagId?: number | null },
): MarkerDto {
  const now = nowIso();
  const result = db
    .prepare(
      "INSERT INTO markers(video_id, start_ms, end_ms, title, tag_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(
      videoId,
      Math.max(0, Math.round(input.startMs)),
      input.endMs ?? null,
      (input.title ?? "").slice(0, 200),
      input.tagId ?? null,
      now,
    );
  return getMarker(db, Number(result.lastInsertRowid))!;
}

export function updateMarker(
  db: Db,
  id: number,
  patch: { startMs?: number; endMs?: number | null; title?: string; tagId?: number | null },
): MarkerDto | null {
  const sets: string[] = [];
  const params: any[] = [];
  if (patch.startMs !== undefined) {
    sets.push("start_ms = ?");
    params.push(Math.max(0, Math.round(patch.startMs)));
  }
  if (patch.endMs !== undefined) {
    sets.push("end_ms = ?");
    params.push(patch.endMs === null ? null : Math.max(0, Math.round(patch.endMs)));
  }
  if (patch.title !== undefined) {
    sets.push("title = ?");
    params.push(patch.title.slice(0, 200));
  }
  if (patch.tagId !== undefined) {
    sets.push("tag_id = ?");
    params.push(patch.tagId);
  }
  if (sets.length) {
    params.push(id);
    db.prepare(`UPDATE markers SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  }
  return getMarker(db, id);
}

export function deleteMarker(db: Db, id: number): boolean {
  return Number(db.prepare("DELETE FROM markers WHERE id = ?").run(id).changes) > 0;
}

export function similarVideos(db: Db, videoId: number, limit = 8): VideoSummary[] {
  const rows = db
    .prepare(
      `SELECT v.* FROM videos v
       WHERE v.deleted_at IS NULL
         AND v.id != ?
         AND v.id IN (
           SELECT other.video_id FROM video_creators other
           WHERE other.creator_id IN (SELECT creator_id FROM video_creators WHERE video_id = ?)
         )
       ORDER BY v.recorded_at DESC, v.id DESC
       LIMIT ?`,
    )
    .all(videoId, videoId, limit) as any[];
  return hydrateVideos(db, rows);
}
