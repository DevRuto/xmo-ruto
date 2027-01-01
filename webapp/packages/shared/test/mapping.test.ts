import { describe, expect, it } from "vitest";
import {
  applyFilenameMapping,
  DEFAULT_FILENAME_RULES,
  defaultFilenameRules,
  sanitizeFilenameRules,
  validateFilenameRule,
} from "../src/mapping";

describe("filename mapping", () => {
  it("applies the default performers/title/studio rule", () => {
    const result = applyFilenameMapping(
      "Jane Doe & John Smith - Beach Day - Acme.mp4",
      defaultFilenameRules(),
    );
    expect(result.matched).toBe(true);
    expect(result.ruleId).toBe("default");
    expect(result.title).toBe("Jane Doe & John Smith - Beach Day");
    expect(result.code).toBe("Acme");
    expect(result.performers).toEqual(["Jane Doe", "John Smith"]);
    expect(result.recordedAt).toBeNull();
    expect(result.groups).toEqual({
      performers: "Jane Doe & John Smith",
      title: "Beach Day",
      studio: "Acme",
    });
  });

  it("leaves the studio code empty when the optional group is absent", () => {
    const result = applyFilenameMapping("Ruto - Solo Clip.mkv", defaultFilenameRules());
    expect(result.matched).toBe(true);
    expect(result.title).toBe("Ruto - Solo Clip");
    expect(result.code).toBe("");
    expect(result.performers).toEqual(["Ruto"]);
  });

  it("splits performers with commas, ampersands and variable whitespace", () => {
    const result = applyFilenameMapping("Ana,Bo&  Cy - Title - Studio.mkv", defaultFilenameRules());
    expect(result.performers).toEqual(["Ana", "Bo", "Cy"]);
  });

  it("keeps the recorded date even when a rule matches", () => {
    const result = applyFilenameMapping(
      "Ruto - Replay 2026-12-04 23-39-56 - Acme.mkv",
      defaultFilenameRules(),
    );
    expect(result.matched).toBe(true);
    expect(result.title).toBe("Ruto - Replay 2026-12-04 23-39-56");
    expect(result.code).toBe("Acme");
    expect(result.recordedAt).toBe("2026-12-04T23:39:56.000Z");
  });

  it("falls back to the built-in parser when nothing matches", () => {
    const result = applyFilenameMapping("No separator here.mp4", defaultFilenameRules());
    expect(result.matched).toBe(false);
    expect(result.ruleId).toBeNull();
    expect(result.title).toBe("No separator here");
    expect(result.code).toBe("");
    expect(result.performers).toEqual([]);
  });

  it("uses the first matching enabled rule and skips disabled rules", () => {
    const rules = [
      { ...DEFAULT_FILENAME_RULES[0]!, enabled: false },
      {
        id: "custom",
        name: "Custom",
        enabled: true,
        regex: "^(?<studio>[^-]+) - (?<title>.+)$",
        titleTemplate: "$<title>",
        codeTemplate: "$<studio>",
        performersTemplate: "",
        performersSplit: "\\s*[,&]\\s*",
      },
    ];
    const result = applyFilenameMapping("Acme - Beach Day.mp4", rules);
    expect(result.matched).toBe(true);
    expect(result.ruleId).toBe("custom");
    expect(result.title).toBe("Beach Day");
    expect(result.code).toBe("Acme");
    expect(result.performers).toEqual([]);
  });

  it("reports invalid regex rules without crashing", () => {
    const error = validateFilenameRule({ regex: "(", performersSplit: "" });
    expect(error).toContain("Filename regex");
    const result = applyFilenameMapping("clip.mp4", [
      {
        id: "bad",
        name: "Bad",
        enabled: true,
        regex: "(",
        titleTemplate: "$<title>",
        codeTemplate: "",
        performersTemplate: "",
        performersSplit: "",
      },
    ]);
    expect(result.matched).toBe(false);
    expect(result.title).toBe("clip");
    expect(result.error).toContain("Bad");
  });

  it("sanitizes stored rules and drops invalid entries", () => {
    const sanitized = sanitizeFilenameRules([
      ...defaultFilenameRules(),
      { id: "", name: "nope", enabled: true, regex: "[", performersSplit: "" },
      "junk",
    ]);
    expect(sanitized).toHaveLength(1);
    expect(sanitized[0]!.id).toBe("default");
    expect(sanitizeFilenameRules("nope")).toHaveLength(1);
  });

  it("hardcodes Hentai show parsing from the show folder and strips metadata", () => {
    const result = applyFilenameMapping(
      "/media/misaka/Hentai/Oni Chichi Collection/Oni Chichi/Oni Chichi - 02 [1080p-HEVC][hstream.moe].mkv",
      defaultFilenameRules(),
    );
    expect(result.matched).toBe(true);
    expect(result.ruleId).toBe("hentai-show");
    expect(result.title).toBe("Oni Chichi - 02");
    expect(result.code).toBe("");
    expect(result.performers).toEqual([]);
    expect(result.groups).toEqual({ show: "Oni Chichi", episode: "02" });
  });

  it("falls back to the filename show name for files directly in Hentai", () => {
    const result = applyFilenameMapping(
      "/media/misaka/Hentai/Resort Boin - 1 [1080p].mp4",
      defaultFilenameRules(),
    );
    expect(result.ruleId).toBe("hentai-show");
    expect(result.title).toBe("Resort Boin - 1");
    expect(result.groups).toEqual({ show: "Resort Boin", episode: "1" });
  });
});
