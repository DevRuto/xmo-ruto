import { describe, expect, it } from "vitest";
import { parseFilename } from "../src/filename";

describe("parseFilename", () => {
  it("parses the replay pattern", () => {
    expect(parseFilename("Replay 2026-12-04 23-39-56.mkv")).toEqual({
      title: "Replay",
      recordedAt: "2026-12-04T23:39:56.000Z",
    });
  });

  it("parses a replay with different clock values", () => {
    expect(parseFilename("Replay 2026-12-05 00-06-26.mkv")).toEqual({
      title: "Replay",
      recordedAt: "2026-12-05T00:06:26.000Z",
    });
  });

  it("parses date-only patterns and strips brackets", () => {
    expect(parseFilename("clip [2026.01.15].mp4")).toEqual({
      title: "clip",
      recordedAt: "2026-01-15T00:00:00.000Z",
    });
  });

  it("handles colon time separators", () => {
    expect(parseFilename("Rec 2026-03-04 05:06:07.webm")).toEqual({
      title: "Rec",
      recordedAt: "2026-03-04T05:06:07.000Z",
    });
  });

  it("cleans separators when there is no date", () => {
    expect(parseFilename("my_cool.video.mp4")).toEqual({
      title: "my cool video",
      recordedAt: null,
    });
  });

  it("does not treat invalid dates as recorded dates", () => {
    const parsed = parseFilename("2026-13-40 nonsense.mkv");
    expect(parsed.recordedAt).toBeNull();
    expect(parsed.title).toContain("2026-13-40");
  });

  it("falls back to the basename when nothing remains", () => {
    expect(parseFilename("2026-12-04 23-39-56.mkv")).toEqual({
      title: "2026-12-04 23-39-56",
      recordedAt: "2026-12-04T23:39:56.000Z",
    });
  });

  it("keeps text around the date", () => {
    expect(parseFilename("Ruto - 2026-12-04 - boss fight.mkv")).toEqual({
      title: "Ruto - boss fight",
      recordedAt: "2026-12-04T00:00:00.000Z",
    });
  });
});
