import { describe, expect, it } from "vitest";
import { isJavPath } from "../src/categories";

describe("JAV path detection", () => {
  it("matches a JAV folder segment at any depth and case", () => {
    expect(isJavPath("/media/misaka/JAV/Performer - Title [ABC-123].mkv")).toBe(true);
    expect(isJavPath("E:\\media\\jav\\Performer - Title.mp4")).toBe(true);
    expect(isJavPath("/media/library/JAV/Show/JAV - 01.mkv")).toBe(true);
  });

  it("ignores files outside a JAV folder segment", () => {
    expect(isJavPath("/media/misaka/Primary/Performer - Title.mkv")).toBe(false);
    expect(isJavPath("/media/misaka/Hentai/Show/Show - 01.mkv")).toBe(false);
    expect(isJavPath("/media/library/Primary/JAVCO-123.mp4")).toBe(false);
  });
});
