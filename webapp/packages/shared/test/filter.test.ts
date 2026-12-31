import { describe, expect, it } from "vitest";
import {
  countActiveFilters,
  decodeVideoFilter,
  defaultVideoFilter,
  encodeVideoFilter,
  filterToQuery,
  hasActiveFilters,
  normalizeSearch,
} from "../src/filter";

describe("video filters", () => {
  it("decodes empty input to defaults", () => {
    expect(decodeVideoFilter({})).toEqual(defaultVideoFilter);
  });

  it("decodes CSV id lists and coerces primitives", () => {
    const filter = decodeVideoFilter({
      tagsAll: "1,2,2,abc,-3",
      tagsAny: ["4,5"],
      favorite: "true",
      played: "false",
      minDurationMs: "60000",
      recordedFrom: "2026-12-04",
      sort: "title",
      order: "asc",
      limit: "24",
      offset: "48",
      unknown: "ignored",
    });
    expect(filter.tagsAll).toEqual([1, 2]);
    expect(filter.tagsAny).toEqual([4, 5]);
    expect(filter.favorite).toBe(true);
    expect(filter.played).toBe(false);
    expect(filter.minDurationMs).toBe(60000);
    expect(filter.recordedFrom).toBe("2026-12-04");
    expect(filter.sort).toBe("title");
    expect(filter.order).toBe("asc");
    expect(filter.limit).toBe(24);
    expect(filter.offset).toBe(48);
  });

  it("ignores invalid sort values", () => {
    const filter = decodeVideoFilter({ sort: "nope", order: "sideways" });
    expect(filter.sort).toBe("added");
    expect(filter.order).toBe("desc");
  });

  it("round-trips through encode/decode", () => {
    const filter = decodeVideoFilter({
      q: "replay",
      tagsAll: "1,3",
      tagsExclude: "9",
      creators: "2",
      collections: "7",
      rootId: "4",
      folder: "Archive/2026",
      ratingMin: "3",
      favorite: "true",
      played: "false",
      hasMarkers: "true",
      minDurationMs: "120000",
      maxDurationMs: "600000",
      minHeight: "720",
      recordedFrom: "2026-12-01",
      recordedTo: "2026-12-31",
      sort: "duration",
      order: "asc",
    });
    const encoded = encodeVideoFilter(filter);
    expect(decodeVideoFilter(encoded)).toEqual(filter);
    expect(hasActiveFilters(filter)).toBe(true);
    expect(hasActiveFilters(defaultVideoFilter)).toBe(false);
    expect(countActiveFilters(filter)).toBeGreaterThan(5);
  });

  it("omits default and paging fields when encoding", () => {
    const encoded = encodeVideoFilter({ ...defaultVideoFilter, limit: 100, offset: 50 });
    expect(encoded).toEqual({});
    expect(filterToQuery(defaultVideoFilter)).toBe("limit=48");
    expect(filterToQuery({ ...defaultVideoFilter, offset: 48, sort: "title" })).toBe(
      "sort=title&limit=48&offset=48",
    );
  });

  it("normalizes router search objects", () => {
    expect(
      normalizeSearch({
        q: "  replay ",
        tagsAll: ["1", "2"],
        limit: "100",
        offset: "0",
        weird: "x",
        favorite: true,
      }),
    ).toEqual({ q: "replay", tagsAll: "1,2", favorite: "true" });
  });
});
