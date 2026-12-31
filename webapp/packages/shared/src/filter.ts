import { z } from "zod";

export const SORT_FIELDS = [
  "added",
  "recorded",
  "lastPlayed",
  "title",
  "duration",
  "rating",
  "plays",
  "random",
] as const;
export type SortField = (typeof SORT_FIELDS)[number];

export const SORT_LABELS: Record<SortField, string> = {
  added: "Date added",
  recorded: "Recorded date",
  lastPlayed: "Last played",
  title: "Title",
  duration: "Duration",
  rating: "Rating",
  plays: "Most played",
  random: "Random",
};

const idList = z.array(z.number().int().positive());

export const videoFilterSchema = z.object({
  q: z.string().trim().min(1).max(200).optional(),
  tagsAll: idList.default([]),
  tagsAny: idList.default([]),
  tagsExclude: idList.default([]),
  creators: idList.default([]),
  collections: idList.default([]),
  ratingMin: z.number().min(0).max(5).optional(),
  ratingMax: z.number().min(0).max(5).optional(),
  favorite: z.boolean().optional(),
  played: z.boolean().optional(),
  inProgress: z.boolean().optional(),
  rootId: z.number().int().positive().optional(),
  folder: z.string().trim().min(1).max(2000).optional(),
  hasMarkers: z.boolean().optional(),
  minDurationMs: z.number().int().min(0).optional(),
  maxDurationMs: z.number().int().min(0).optional(),
  minHeight: z.number().int().min(0).optional(),
  recordedFrom: z.string().optional(),
  recordedTo: z.string().optional(),
  addedFrom: z.string().optional(),
  addedTo: z.string().optional(),
  sort: z.enum(SORT_FIELDS).default("added"),
  order: z.enum(["asc", "desc"]).default("desc"),
  limit: z.number().int().min(1).max(500).default(48),
  offset: z.number().int().min(0).default(0),
});

export type VideoFilter = z.infer<typeof videoFilterSchema>;

export const defaultVideoFilter: VideoFilter = videoFilterSchema.parse({});

const FILTER_KEYS = new Set([
  "q",
  "tagsAll",
  "tagsAny",
  "tagsExclude",
  "creators",
  "collections",
  "ratingMin",
  "ratingMax",
  "favorite",
  "played",
  "inProgress",
  "rootId",
  "folder",
  "hasMarkers",
  "minDurationMs",
  "maxDurationMs",
  "minHeight",
  "recordedFrom",
  "recordedTo",
  "addedFrom",
  "addedTo",
  "sort",
  "order",
  "limit",
  "offset",
]);

export type RawFilterInput = Record<
  string,
  string | string[] | number | boolean | undefined | null
>;

export interface QueryParamsLike {
  entries(): IterableIterator<[string, string]>;
}

function first(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    const joined = value.join(",");
    return joined.length ? joined : undefined;
  }
  if (value === undefined || value === null) return undefined;
  const s = String(value).trim();
  return s.length ? s : undefined;
}

function parseIds(value: unknown): number[] {
  const s = first(value);
  if (!s) return [];
  const out = new Set<number>();
  for (const part of s.split(",")) {
    const n = Number(part.trim());
    if (Number.isInteger(n) && n > 0) out.add(n);
  }
  return [...out];
}

function parseNumber(value: unknown, min?: number, max?: number): number | undefined {
  const s = first(value);
  if (!s) return undefined;
  const n = Number(s);
  if (!Number.isFinite(n)) return undefined;
  if (min !== undefined && n < min) return undefined;
  if (max !== undefined && n > max) return undefined;
  return n;
}

function parseBool(value: unknown): boolean | undefined {
  const s = first(value)?.toLowerCase();
  if (s === "true" || s === "1" || s === "yes") return true;
  if (s === "false" || s === "0" || s === "no") return false;
  return undefined;
}

function parsePositiveInt(value: unknown): number | undefined {
  const n = parseNumber(value, 1);
  return n !== undefined && Number.isInteger(n) ? n : undefined;
}

function parseDateParam(value: unknown): string | undefined {
  const s = first(value);
  if (!s) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z?$/.test(s)) return s;
  return undefined;
}

/** Decodes a filter from URL/query-string style values. Invalid values are ignored. */
export function decodeVideoFilter(raw: RawFilterInput | QueryParamsLike): VideoFilter {
  const src: RawFilterInput =
    typeof (raw as QueryParamsLike).entries === "function" && !Array.isArray(raw)
      ? Object.fromEntries((raw as QueryParamsLike).entries())
      : (raw as RawFilterInput);

  const candidate: Record<string, unknown> = {
    q: first(src.q),
    tagsAll: parseIds(src.tagsAll),
    tagsAny: parseIds(src.tagsAny),
    tagsExclude: parseIds(src.tagsExclude),
    creators: parseIds(src.creators),
    collections: parseIds(src.collections),
    ratingMin: parseNumber(src.ratingMin, 0, 5),
    ratingMax: parseNumber(src.ratingMax, 0, 5),
    favorite: parseBool(src.favorite),
    played: parseBool(src.played),
    inProgress: parseBool(src.inProgress),
    rootId: parsePositiveInt(src.rootId),
    folder: first(src.folder),
    hasMarkers: parseBool(src.hasMarkers),
    minDurationMs: parseNumber(src.minDurationMs, 0),
    maxDurationMs: parseNumber(src.maxDurationMs, 0),
    minHeight: parseNumber(src.minHeight, 0),
    recordedFrom: parseDateParam(src.recordedFrom),
    recordedTo: parseDateParam(src.recordedTo),
    addedFrom: parseDateParam(src.addedFrom),
    addedTo: parseDateParam(src.addedTo),
    sort: first(src.sort),
    order: first(src.order),
    limit: parseNumber(src.limit, 1, 500),
    offset: parseNumber(src.offset, 0),
  };

  for (const key of Object.keys(candidate)) {
    if (candidate[key] === undefined) delete candidate[key];
  }

  const parsed = videoFilterSchema.safeParse(candidate);
  return parsed.success ? parsed.data : defaultVideoFilter;
}

/** Encodes only non-default filter fields (no paging) into URL-safe string params. */
export function encodeVideoFilter(filter: Partial<VideoFilter>): Record<string, string> {
  const out: Record<string, string> = {};
  if (filter.q) out.q = filter.q;
  if (filter.tagsAll?.length) out.tagsAll = filter.tagsAll.join(",");
  if (filter.tagsAny?.length) out.tagsAny = filter.tagsAny.join(",");
  if (filter.tagsExclude?.length) out.tagsExclude = filter.tagsExclude.join(",");
  if (filter.creators?.length) out.creators = filter.creators.join(",");
  if (filter.collections?.length) out.collections = filter.collections.join(",");
  if (filter.ratingMin !== undefined) out.ratingMin = String(filter.ratingMin);
  if (filter.ratingMax !== undefined) out.ratingMax = String(filter.ratingMax);
  if (filter.favorite !== undefined) out.favorite = String(filter.favorite);
  if (filter.played !== undefined) out.played = String(filter.played);
  if (filter.inProgress !== undefined) out.inProgress = String(filter.inProgress);
  if (filter.rootId !== undefined) out.rootId = String(filter.rootId);
  if (filter.folder) out.folder = filter.folder;
  if (filter.hasMarkers !== undefined) out.hasMarkers = String(filter.hasMarkers);
  if (filter.minDurationMs !== undefined) out.minDurationMs = String(filter.minDurationMs);
  if (filter.maxDurationMs !== undefined) out.maxDurationMs = String(filter.maxDurationMs);
  if (filter.minHeight !== undefined) out.minHeight = String(filter.minHeight);
  if (filter.recordedFrom) out.recordedFrom = filter.recordedFrom;
  if (filter.recordedTo) out.recordedTo = filter.recordedTo;
  if (filter.addedFrom) out.addedFrom = filter.addedFrom;
  if (filter.addedTo) out.addedTo = filter.addedTo;
  if (filter.sort && filter.sort !== "added") out.sort = filter.sort;
  if (filter.order && filter.order !== "desc") out.order = filter.order;
  return out;
}

/** Full query string for the videos API, including paging. */
export function filterToQuery(filter: VideoFilter): string {
  const encoded = encodeVideoFilter(filter);
  const parts: string[] = [];
  for (const [key, value] of Object.entries(encoded)) {
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  }
  parts.push(`limit=${filter.limit}`);
  if (filter.offset > 0) parts.push(`offset=${filter.offset}`);
  return parts.join("&");
}

/** Keeps only recognized filter keys, coerced to strings, for router search state. */
export function normalizeSearch(search: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(search)) {
    if (!FILTER_KEYS.has(key) || key === "limit" || key === "offset") continue;
    const s = first(value);
    if (s !== undefined) out[key] = s;
  }
  return out;
}

export function hasActiveFilters(filter: VideoFilter): boolean {
  const keys = Object.keys(encodeVideoFilter(filter));
  return keys.length > 0;
}

export function filterKey(filter: VideoFilter): string {
  return JSON.stringify(encodeVideoFilter(filter));
}

export function withoutPaging(filter: VideoFilter): Record<string, string> {
  return encodeVideoFilter(filter);
}

export function countActiveFilters(filter: VideoFilter): number {
  let n = 0;
  if (filter.q) n++;
  if (filter.tagsAll.length) n++;
  if (filter.tagsAny.length) n++;
  if (filter.tagsExclude.length) n++;
  if (filter.creators.length) n++;
  if (filter.collections.length) n++;
  if (filter.ratingMin !== undefined) n++;
  if (filter.ratingMax !== undefined) n++;
  if (filter.favorite !== undefined) n++;
  if (filter.played !== undefined) n++;
  if (filter.inProgress !== undefined) n++;
  if (filter.rootId !== undefined) n++;
  if (filter.folder !== undefined) n++;
  if (filter.hasMarkers !== undefined) n++;
  if (filter.minDurationMs !== undefined) n++;
  if (filter.maxDurationMs !== undefined) n++;
  if (filter.minHeight !== undefined) n++;
  if (filter.recordedFrom || filter.recordedTo) n++;
  if (filter.addedFrom || filter.addedTo) n++;
  return n;
}
