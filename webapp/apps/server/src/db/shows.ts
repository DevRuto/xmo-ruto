import {
  type HentaiShowFileInfo,
  parseHentaiShowFile,
  type ShowDetailDto,
  type ShowDto,
  type VideoSummary,
} from "@xmo/shared";
import { isPathInside } from "../paths";
import type { Db } from "./database";
import { listRoots } from "./misc";
import { hydrateVideos } from "./videos";

interface ShowEntry {
  videoId: number;
  episode: string | null;
  episodeValue: number;
  title: string;
  path: string;
}

interface ShowGroup {
  id: string;
  name: string;
  folder: string;
  rootId: number;
  rootName: string;
  entries: Map<number, ShowEntry>;
}

interface FileRow {
  path: string;
  video_id: number;
}

function encodeShowId(rootId: number, folder: string, name: string): string {
  return Buffer.from(JSON.stringify([rootId, folder, name]), "utf8").toString("base64url");
}

function decodeShowId(id: string): { rootId: number; folder: string; name: string } | null {
  try {
    const parsed = JSON.parse(Buffer.from(id, "base64url").toString("utf8"));
    if (
      Array.isArray(parsed) &&
      parsed.length === 3 &&
      typeof parsed[0] === "number" &&
      typeof parsed[1] === "string" &&
      typeof parsed[2] === "string"
    ) {
      return { rootId: parsed[0], folder: parsed[1], name: parsed[2] };
    }
  } catch {
    // invalid id
  }
  return null;
}

function groupKey(rootId: number, info: HentaiShowFileInfo): string {
  return `${rootId}\u0000${info.folder ?? ""}\u0000${info.show}`;
}

function episodeNumber(episode: string | null): number {
  if (!episode) return Number.POSITIVE_INFINITY;
  const value = Number(episode);
  return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
}

function collectShowGroups(db: Db): Map<string, ShowGroup> {
  const roots = listRoots(db);
  const rows = db
    .prepare(
      `SELECT f.path AS path, f.video_id AS video_id
       FROM files f JOIN videos v ON v.id = f.video_id
       WHERE f.status = 'present' AND v.deleted_at IS NULL
       ORDER BY f.is_primary DESC, f.id ASC`,
    )
    .all() as unknown as FileRow[];

  const groups = new Map<string, ShowGroup>();
  for (const row of rows) {
    const info = parseHentaiShowFile(row.path);
    if (!info) continue;
    const root = roots.find((candidate) => isPathInside(candidate.path, row.path));
    if (!root) continue;
    const key = groupKey(root.id, info);
    let group = groups.get(key);
    if (!group) {
      group = {
        id: encodeShowId(root.id, info.folder ?? "", info.show),
        name: info.show,
        folder: info.folder ?? "",
        rootId: root.id,
        rootName: root.name,
        entries: new Map(),
      };
      groups.set(key, group);
    }
    const videoId = Number(row.video_id);
    if (group.entries.has(videoId)) continue;
    group.entries.set(videoId, {
      videoId,
      episode: info.episode,
      episodeValue: episodeNumber(info.episode),
      title: info.title,
      path: row.path,
    });
  }
  return groups;
}

function sortedEntries(group: ShowGroup): ShowEntry[] {
  return [...group.entries.values()].sort(
    (a, b) =>
      a.episodeValue - b.episodeValue ||
      a.title.localeCompare(b.title, undefined, { sensitivity: "base" }) ||
      a.videoId - b.videoId,
  );
}

function thumbKeyMap(db: Db): Map<number, string | null> {
  const rows = db.prepare("SELECT id, thumb_key FROM videos WHERE deleted_at IS NULL").all() as {
    id: number;
    thumb_key: string | null;
  }[];
  return new Map(rows.map((row) => [Number(row.id), row.thumb_key ?? null]));
}

function toShowDto(db: Db, group: ShowGroup, thumbs?: Map<number, string | null>): ShowDto {
  const thumbMap = thumbs ?? thumbKeyMap(db);
  let cover = sortedEntries(group)[0] ?? null;
  for (const entry of sortedEntries(group)) {
    if (thumbMap.get(entry.videoId)) {
      cover = entry;
      break;
    }
  }
  return {
    id: group.id,
    name: group.name,
    folder: group.folder,
    rootId: group.rootId,
    rootName: group.rootName,
    videoCount: group.entries.size,
    coverVideoId: cover?.videoId ?? null,
    coverThumbKey: cover ? (thumbMap.get(cover.videoId) ?? null) : null,
  };
}

export function listShows(db: Db): ShowDto[] {
  const thumbs = thumbKeyMap(db);
  return [...collectShowGroups(db).values()]
    .map((group) => toShowDto(db, group, thumbs))
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) ||
        a.rootId - b.rootId ||
        a.id.localeCompare(b.id),
    );
}

export function normalizeHentaiShowTitles(db: Db): number {
  const rows = db
    .prepare(
      `SELECT v.id AS id, v.title AS title, f.path AS path
       FROM files f JOIN videos v ON v.id = f.video_id
       WHERE f.status = 'present' AND v.deleted_at IS NULL
       ORDER BY f.is_primary DESC, f.id ASC`,
    )
    .all() as unknown as { id: number; title: string; path: string }[];
  const seen = new Set<number>();
  const now = new Date().toISOString();
  const update = db.prepare("UPDATE videos SET title = ?, updated_at = ? WHERE id = ?");
  let changed = 0;
  for (const row of rows) {
    const videoId = Number(row.id);
    if (seen.has(videoId)) continue;
    seen.add(videoId);
    const info = parseHentaiShowFile(row.path);
    if (!info || info.title === row.title) continue;
    if (!/\[[^\]]*\]|【[^】]*】|\{[^}]*\}/.test(row.title)) continue;
    update.run(info.title, now, videoId);
    changed++;
  }
  return changed;
}

export function getShowDetail(db: Db, id: string): ShowDetailDto | null {
  const parsed = decodeShowId(id);
  if (!parsed) return null;
  const groups = collectShowGroups(db);
  const key = `${parsed.rootId}\u0000${parsed.folder}\u0000${parsed.name}`;
  const group = groups.get(key);
  if (!group) return null;
  const entries = sortedEntries(group);
  const rows = entries
    .map(
      (entry) =>
        db.prepare("SELECT * FROM videos WHERE id = ? AND deleted_at IS NULL").get(entry.videoId) as
          | Record<string, unknown>
          | undefined,
    )
    .filter((row): row is Record<string, unknown> => row !== undefined);
  const hydrated = hydrateVideos(db, rows);
  const titleByVideo = new Map(entries.map((entry) => [entry.videoId, entry.title]));
  const videos: VideoSummary[] = hydrated.map((video) => ({
    ...video,
    title: titleByVideo.get(video.id) ?? video.title,
  }));
  return { ...toShowDto(db, group), videos };
}
