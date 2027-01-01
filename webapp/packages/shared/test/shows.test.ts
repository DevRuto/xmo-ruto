import { describe, expect, it } from "vitest";
import { isHentaiPath, parseHentaiShowFile } from "../src/shows";

describe("Hentai show parsing", () => {
  it("uses the immediate show folder and ignores bracketed metadata", () => {
    const info = parseHentaiShowFile(
      "/media/misaka/Hentai/Oni Chichi Collection/Oni Chichi/Oni Chichi - 04 [1080p-x265][48fps][v2].mkv",
    );
    expect(info).toEqual({
      show: "Oni Chichi",
      episode: "04",
      folder: "Oni Chichi Collection/Oni Chichi",
      title: "Oni Chichi - 04",
    });
  });

  it("handles files directly under Hentai and case-insensitive folders", () => {
    const info = parseHentaiShowFile("E:\\media\\hentai\\Mama Katsu - 03 [hstream.moe].mp4");
    expect(info).toEqual({
      show: "Mama Katsu",
      episode: "03",
      folder: null,
      title: "Mama Katsu - 03",
    });
  });

  it("keeps the cleaned filename when no episode number is present", () => {
    const info = parseHentaiShowFile("/media/library/Hentai/Show/Furifure 2 - 01 [1080p].mkv");
    expect(info?.show).toBe("Show");
    expect(info?.title).toBe("Show - 01");
    const extra = parseHentaiShowFile("/media/library/Hentai/Show/Show OVA [1080p].mkv");
    expect(extra?.episode).toBeNull();
    expect(extra?.title).toBe("Show OVA");
  });

  it("returns null outside a Hentai folder", () => {
    expect(parseHentaiShowFile("/media/library/Primary/Oni Chichi - 01.mp4")).toBeNull();
    expect(isHentaiPath("/media/library/Primary/clip.mp4")).toBe(false);
    expect(isHentaiPath("/media/misaka/Hentai/Show/Show - 01.mp4")).toBe(true);
  });
});
