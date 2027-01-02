import {
  type CollectionDetail,
  type CollectionDto,
  type CreatorDto,
  isHentaiPath,
  isJavPath,
  type SavedFilterDto,
  type TagDto,
} from "@xmo/shared";
import { isPathInside } from "../paths";
import { type Db, nowIso, transaction } from "./database";
import { hydrateVideos, toCreatorDto, toTagDto } from "./videos";

function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

export function listTags(db: Db, q?: string): TagDto[] {
  const base = `SELECT t.*, COUNT(vt.video_id) AS video_count
    FROM tags t LEFT JOIN video_tags vt ON vt.tag_id = t.id`;
  const rows = q
    ? (db
        .prepare(
          `${base} WHERE t.name LIKE ? ESCAPE '\\' GROUP BY t.id ORDER BY video_count DESC, t.name COLLATE NOCASE`,
        )
        .all(likePattern(q)) as any[])
    : (db
        .prepare(`${base} GROUP BY t.id ORDER BY video_count DESC, t.name COLLATE NOCASE`)
        .all() as any[]);
  return rows.map(toTagDto);
}

export function getTag(db: Db, id: number): TagDto | null {
  const row = db
    .prepare(
      `SELECT t.*, COUNT(vt.video_id) AS video_count
       FROM tags t LEFT JOIN video_tags vt ON vt.tag_id = t.id
       WHERE t.id = ? GROUP BY t.id`,
    )
    .get(id) as any;
  return row ? toTagDto(row) : null;
}

export function createTag(
  db: Db,
  input: { name: string; color?: string | null; description?: string },
): TagDto {
  const result = db
    .prepare("INSERT INTO tags(name, color, description, created_at) VALUES (?, ?, ?, ?)")
    .run(input.name.trim(), input.color ?? null, input.description ?? "", nowIso());
  return getTag(db, Number(result.lastInsertRowid))!;
}

export function updateTag(
  db: Db,
  id: number,
  patch: { name?: string; color?: string | null; description?: string },
): TagDto | null {
  const current = getTag(db, id);
  if (!current) return null;
  db.prepare("UPDATE tags SET name = ?, color = ?, description = ? WHERE id = ?").run(
    patch.name !== undefined ? patch.name.trim() : current.name,
    patch.color !== undefined ? patch.color : current.color,
    patch.description !== undefined ? patch.description : current.description,
    id,
  );
  return getTag(db, id);
}

export function mergeTag(db: Db, sourceId: number, targetId: number): boolean {
  if (sourceId === targetId) return false;
  const source = getTag(db, sourceId);
  const target = getTag(db, targetId);
  if (!source || !target) return false;
  transaction(db, () => {
    db.prepare(
      "INSERT OR IGNORE INTO video_tags(video_id, tag_id) SELECT video_id, ? FROM video_tags WHERE tag_id = ?",
    ).run(targetId, sourceId);
    db.prepare("DELETE FROM video_tags WHERE tag_id = ?").run(sourceId);
    db.prepare("UPDATE markers SET tag_id = ? WHERE tag_id = ?").run(targetId, sourceId);
    db.prepare("DELETE FROM tags WHERE id = ?").run(sourceId);
  });
  return true;
}

export function deleteTag(db: Db, id: number): boolean {
  return Number(db.prepare("DELETE FROM tags WHERE id = ?").run(id).changes) > 0;
}

// ---------------------------------------------------------------------------
// Creators
// ---------------------------------------------------------------------------

function creatorPathCounts(
  db: Db,
  creatorId?: number,
): Map<number, { misaka: number; jav: number; totalSizeBytes: number }> {
  const misakaRoot = db
    .prepare("SELECT path FROM library_roots WHERE kind = 'misaka' ORDER BY id LIMIT 1")
    .get() as { path: string } | undefined;
  const counts = new Map<number, { misaka: number; jav: number; totalSizeBytes: number }>();
  const sql = `SELECT vc.creator_id AS creator_id, f.path AS path, f.size_bytes AS size_bytes
    FROM video_creators vc
    JOIN videos v ON v.id = vc.video_id
    JOIN files f ON f.id = (
      SELECT f2.id FROM files f2
      WHERE f2.video_id = v.id AND f2.status = 'present'
      ORDER BY f2.is_primary DESC, f2.id ASC LIMIT 1
    )`;
  const rows = (
    creatorId !== undefined
      ? db.prepare(`${sql} WHERE vc.creator_id = ?`).all(creatorId)
      : db.prepare(sql).all()
  ) as { creator_id: number; path: string; size_bytes: number }[];
  for (const row of rows) {
    const id = Number(row.creator_id);
    const entry = counts.get(id) ?? { misaka: 0, jav: 0, totalSizeBytes: 0 };
    if (row.path && misakaRoot?.path && isPathInside(misakaRoot.path, row.path)) entry.misaka++;
    if (row.path && isJavPath(row.path)) entry.jav++;
    entry.totalSizeBytes += Math.max(0, Number(row.size_bytes ?? 0));
    counts.set(id, entry);
  }
  return counts;
}

export function removeHentaiCreators(db: Db): number {
  const rows = db
    .prepare(
      `SELECT f.video_id AS video_id, f.path AS path
       FROM files f
       WHERE f.status = 'present'
         AND f.id = (
           SELECT f2.id FROM files f2
           WHERE f2.video_id = f.video_id AND f2.status = 'present'
           ORDER BY f2.is_primary DESC, f2.id ASC LIMIT 1
         )`,
    )
    .all() as { video_id: number; path: string }[];
  const hentaiVideoIds = rows
    .filter((row) => row.path && isHentaiPath(row.path))
    .map((row) => Number(row.video_id));
  if (!hentaiVideoIds.length) return 0;
  let removed = 0;
  transaction(db, () => {
    const linkRows = db.prepare("SELECT creator_id FROM video_creators WHERE video_id = ?");
    const deleteLinks = db.prepare("DELETE FROM video_creators WHERE video_id = ?");
    const deleteOrphan = db.prepare(
      "DELETE FROM creators WHERE id = ? AND NOT EXISTS (SELECT 1 FROM video_creators WHERE creator_id = creators.id)",
    );
    const affected = new Set<number>();
    for (const videoId of hentaiVideoIds) {
      for (const row of linkRows.all(videoId) as { creator_id: number }[]) {
        affected.add(Number(row.creator_id));
      }
      removed += Number(deleteLinks.run(videoId).changes);
    }
    for (const creatorId of affected) deleteOrphan.run(creatorId);
  });
  return removed;
}

export function listCreators(db: Db, q?: string): CreatorDto[] {
  const base = `SELECT c.*, COUNT(vc.video_id) AS video_count
    FROM creators c LEFT JOIN video_creators vc ON vc.creator_id = c.id`;
  const rows = q
    ? (db
        .prepare(
          `${base} WHERE c.name LIKE ? ESCAPE '\\' GROUP BY c.id ORDER BY video_count DESC, c.name COLLATE NOCASE`,
        )
        .all(likePattern(q)) as any[])
    : (db
        .prepare(`${base} GROUP BY c.id ORDER BY video_count DESC, c.name COLLATE NOCASE`)
        .all() as any[]);
  const counts = creatorPathCounts(db);
  return rows.map((row) => {
    const entry = counts.get(Number(row.id));
    return toCreatorDto({
      ...row,
      misaka_video_count: entry?.misaka ?? 0,
      jav_video_count: entry?.jav ?? 0,
      total_size_bytes: entry?.totalSizeBytes ?? 0,
    });
  });
}

export function getCreator(db: Db, id: number): CreatorDto | null {
  const row = db
    .prepare(
      `SELECT c.*, COUNT(vc.video_id) AS video_count
       FROM creators c LEFT JOIN video_creators vc ON vc.creator_id = c.id
       WHERE c.id = ? GROUP BY c.id`,
    )
    .get(id) as any;
  if (!row) return null;
  const entry = creatorPathCounts(db, id).get(id);
  return toCreatorDto({
    ...row,
    misaka_video_count: entry?.misaka ?? 0,
    jav_video_count: entry?.jav ?? 0,
    total_size_bytes: entry?.totalSizeBytes ?? 0,
  });
}

export function createCreator(
  db: Db,
  input: { name: string; description?: string; rating?: number },
): CreatorDto {
  const result = db
    .prepare("INSERT INTO creators(name, description, rating, created_at) VALUES (?, ?, ?, ?)")
    .run(input.name.trim(), input.description ?? "", input.rating ?? 0, nowIso());
  return getCreator(db, Number(result.lastInsertRowid))!;
}

export function updateCreator(
  db: Db,
  id: number,
  patch: { name?: string; description?: string; rating?: number },
): CreatorDto | null {
  const current = getCreator(db, id);
  if (!current) return null;
  db.prepare("UPDATE creators SET name = ?, description = ?, rating = ? WHERE id = ?").run(
    patch.name !== undefined ? patch.name.trim() : current.name,
    patch.description !== undefined ? patch.description : current.description,
    patch.rating !== undefined ? patch.rating : current.rating,
    id,
  );
  return getCreator(db, id);
}

export function deleteCreator(db: Db, id: number): boolean {
  return Number(db.prepare("DELETE FROM creators WHERE id = ?").run(id).changes) > 0;
}

/** Resolves performer names to creator ids, creating missing creators (case-insensitive). */
export function ensureCreators(db: Db, names: string[]): number[] {
  const ids: number[] = [];
  const seen = new Set<string>();
  const find = db.prepare("SELECT id FROM creators WHERE name = ? COLLATE NOCASE");
  const insert = db.prepare(
    "INSERT INTO creators(name, description, created_at) VALUES (?, '', ?)",
  );
  for (const raw of names) {
    const name = raw.trim().replace(/\s+/g, " ").slice(0, 120);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const row = find.get(name) as { id: number } | undefined;
    if (row) {
      ids.push(Number(row.id));
    } else {
      const result = insert.run(name, nowIso());
      ids.push(Number(result.lastInsertRowid));
    }
  }
  return ids;
}

// ---------------------------------------------------------------------------
// Collections
// ---------------------------------------------------------------------------

function rowToCollection(row: any): CollectionDto {
  return {
    id: Number(row.id),
    name: row.name,
    description: row.description ?? "",
    videoCount: row.video_count !== undefined ? Number(row.video_count) : undefined,
    createdAt: row.created_at,
  };
}

export function listCollections(db: Db): CollectionDto[] {
  const rows = db
    .prepare(
      `SELECT c.*, COUNT(cv.video_id) AS video_count
       FROM collections c LEFT JOIN collection_videos cv ON cv.collection_id = c.id
       GROUP BY c.id ORDER BY c.name COLLATE NOCASE`,
    )
    .all() as any[];
  return rows.map(rowToCollection);
}

export function getCollection(db: Db, id: number): CollectionDto | null {
  const row = db
    .prepare(
      `SELECT c.*, COUNT(cv.video_id) AS video_count
       FROM collections c LEFT JOIN collection_videos cv ON cv.collection_id = c.id
       WHERE c.id = ? GROUP BY c.id`,
    )
    .get(id) as any;
  return row ? rowToCollection(row) : null;
}

export function getCollectionDetail(db: Db, id: number): CollectionDetail | null {
  const collection = getCollection(db, id);
  if (!collection) return null;
  const rows = db
    .prepare(
      `SELECT v.* FROM collection_videos cv JOIN videos v ON v.id = cv.video_id
       WHERE cv.collection_id = ? AND v.deleted_at IS NULL
       ORDER BY cv.position ASC, v.id ASC`,
    )
    .all(id) as any[];
  return { ...collection, videos: hydrateVideos(db, rows) };
}

export function createCollection(
  db: Db,
  input: { name: string; description?: string },
): CollectionDto {
  const result = db
    .prepare("INSERT INTO collections(name, description, created_at) VALUES (?, ?, ?)")
    .run(input.name.trim(), input.description ?? "", nowIso());
  return getCollection(db, Number(result.lastInsertRowid))!;
}

export function updateCollection(
  db: Db,
  id: number,
  patch: { name?: string; description?: string },
): CollectionDto | null {
  const current = getCollection(db, id);
  if (!current) return null;
  db.prepare("UPDATE collections SET name = ?, description = ? WHERE id = ?").run(
    patch.name !== undefined ? patch.name.trim() : current.name,
    patch.description !== undefined ? patch.description : current.description,
    id,
  );
  return getCollection(db, id);
}

export function deleteCollection(db: Db, id: number): boolean {
  return Number(db.prepare("DELETE FROM collections WHERE id = ?").run(id).changes) > 0;
}

export function addVideosToCollection(db: Db, collectionId: number, videoIds: number[]): number {
  const unique = [...new Set(videoIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (!unique.length) return 0;
  let added = 0;
  transaction(db, () => {
    const maxRow = db
      .prepare(
        "SELECT COALESCE(MAX(position), -1) AS maxPos FROM collection_videos WHERE collection_id = ?",
      )
      .get(collectionId) as any;
    let position = Number(maxRow.maxPos) + 1;
    const insert = db.prepare(
      "INSERT OR IGNORE INTO collection_videos(collection_id, video_id, position) VALUES (?, ?, ?)",
    );
    for (const videoId of unique) {
      const exists = db
        .prepare("SELECT 1 AS x FROM videos WHERE id = ? AND deleted_at IS NULL")
        .get(videoId);
      if (!exists) continue;
      const result = insert.run(collectionId, videoId, position);
      if (Number(result.changes) > 0) {
        position++;
        added++;
      }
    }
  });
  return added;
}

export function removeVideoFromCollection(db: Db, collectionId: number, videoId: number): boolean {
  return (
    Number(
      db
        .prepare("DELETE FROM collection_videos WHERE collection_id = ? AND video_id = ?")
        .run(collectionId, videoId).changes,
    ) > 0
  );
}

export function reorderCollection(db: Db, collectionId: number, videoIds: number[]): boolean {
  const collection = getCollection(db, collectionId);
  if (!collection) return false;
  transaction(db, () => {
    const update = db.prepare(
      "UPDATE collection_videos SET position = ? WHERE collection_id = ? AND video_id = ?",
    );
    videoIds.forEach((videoId, index) => {
      update.run(index, collectionId, videoId);
    });
  });
  return true;
}

// ---------------------------------------------------------------------------
// Saved filters
// ---------------------------------------------------------------------------

function rowToSavedFilter(row: any): SavedFilterDto {
  return {
    id: Number(row.id),
    name: row.name,
    filterJson: row.filter_json,
    createdAt: row.created_at,
  };
}

export function listSavedFilters(db: Db): SavedFilterDto[] {
  const rows = db
    .prepare("SELECT * FROM saved_filters ORDER BY name COLLATE NOCASE, id")
    .all() as any[];
  return rows.map(rowToSavedFilter);
}

export function getSavedFilter(db: Db, id: number): SavedFilterDto | null {
  const row = db.prepare("SELECT * FROM saved_filters WHERE id = ?").get(id) as any;
  return row ? rowToSavedFilter(row) : null;
}

export function createSavedFilter(
  db: Db,
  input: { name: string; filterJson: string },
): SavedFilterDto {
  const result = db
    .prepare("INSERT INTO saved_filters(name, filter_json, created_at) VALUES (?, ?, ?)")
    .run(input.name.trim(), input.filterJson, nowIso());
  return getSavedFilter(db, Number(result.lastInsertRowid))!;
}

export function updateSavedFilter(
  db: Db,
  id: number,
  patch: { name?: string; filterJson?: string },
): SavedFilterDto | null {
  const current = getSavedFilter(db, id);
  if (!current) return null;
  db.prepare("UPDATE saved_filters SET name = ?, filter_json = ? WHERE id = ?").run(
    patch.name !== undefined ? patch.name.trim() : current.name,
    patch.filterJson !== undefined ? patch.filterJson : current.filterJson,
    id,
  );
  return getSavedFilter(db, id);
}

export function deleteSavedFilter(db: Db, id: number): boolean {
  return Number(db.prepare("DELETE FROM saved_filters WHERE id = ?").run(id).changes) > 0;
}
