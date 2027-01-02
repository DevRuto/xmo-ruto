import path from "node:path";
import type {
  CreatorDto,
  LibraryRootDto,
  ShowDetailDto,
  ShowDto,
  VideoListResult,
} from "@xmo/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { normalizeHentaiShowTitles } from "../src/db/shows";
import { removeHentaiCreators } from "../src/db/taxonomy";
import { createTestEnv, makeClip, type TestEnv } from "./helpers";

describe("Hentai shows API", () => {
  let env: TestEnv;
  let root: LibraryRootDto;

  beforeAll(async () => {
    env = await createTestEnv("xmo-shows-");
    makeClip(path.join(env.mediaDir, "Hentai", "Oni Chichi", "Oni Chichi - 02 [1080p][v2].mkv"));
    makeClip(path.join(env.mediaDir, "Hentai", "Oni Chichi", "Oni Chichi - 01 [1080p-HEVC].mkv"));
    makeClip(path.join(env.mediaDir, "Hentai", "Mama Katsu", "Mama Katsu - 1 [hstream.moe].mp4"), {
      container: "mp4",
    });
    makeClip(path.join(env.mediaDir, "Hentai", "Resort Boin - 1 [1080p].mkv"));
    makeClip(path.join(env.mediaDir, "Primary", "Other - 01.mkv"));
    makeClip(path.join(env.mediaDir, "JAV", "Hana Test - First [ABC-123].mkv"), {
      container: "mp4",
    });
    await env.json("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewNewFiles: false }),
    });
    root = await env.post<LibraryRootDto>("/api/library/roots", {
      path: env.mediaDir,
      name: "Media",
    });
    await env.scan();
  });

  afterAll(async () => {
    await env.cleanup();
  });

  it("categorizes Hentai videos into shows by folder and episode order", async () => {
    const shows = await env.json<ShowDto[]>("/api/shows");
    expect(shows.map((show) => show.name)).toEqual(["Mama Katsu", "Oni Chichi", "Resort Boin"]);
    const oni = shows.find((show) => show.name === "Oni Chichi")!;
    expect(oni.rootId).toBe(root.id);
    expect(oni.folder).toBe("Oni Chichi");
    expect(oni.videoCount).toBe(2);
    expect(oni.coverVideoId).toBeGreaterThan(0);

    const detail = await env.json<ShowDetailDto>(`/api/shows/${oni.id}`);
    expect(detail.name).toBe("Oni Chichi");
    expect(detail.videos.map((video) => video.title)).toEqual([
      "Oni Chichi - 01",
      "Oni Chichi - 02",
    ]);
    expect(detail.videos[0]!.creators).toEqual([]);

    const direct = shows.find((show) => show.name === "Resort Boin")!;
    expect(direct.folder).toBe("");
    const directDetail = await env.json<ShowDetailDto>(`/api/shows/${direct.id}`);
    expect(directDetail.videos.map((video) => video.title)).toEqual(["Resort Boin - 1"]);

    const all = await env.json<VideoListResult>("/api/videos?limit=50");
    expect(all.videos.some((video) => video.title === "Other - 01")).toBe(true);
  });

  it("normalizes existing Hentai titles that still contain bracketed metadata", () => {
    const detail = env.ctx.db
      .prepare(
        "SELECT v.id AS id FROM videos v JOIN files f ON f.video_id = v.id WHERE f.path LIKE ?",
      )
      .get("%Oni Chichi - 01%") as { id: number };
    env.ctx.db
      .prepare("UPDATE videos SET title = ? WHERE id = ?")
      .run("Oni Chichi - 01 [1080p-HEVC]", detail.id);
    expect(normalizeHentaiShowTitles(env.ctx.db)).toBe(1);
    const row = env.ctx.db.prepare("SELECT title FROM videos WHERE id = ?").get(detail.id) as {
      title: string;
    };
    expect(row.title).toBe("Oni Chichi - 01");
    expect(normalizeHentaiShowTitles(env.ctx.db)).toBe(0);
  });

  it("counts JAV videos per creator", async () => {
    const creators = await env.json<CreatorDto[]>("/api/creators");
    const hana = creators.find((creator) => creator.name === "Hana Test");
    expect(hana?.videoCount).toBe(1);
    expect(hana?.javVideoCount).toBe(1);
    const other = creators.find((creator) => creator.name === "Other");
    expect(other?.videoCount).toBe(1);
    expect(other?.javVideoCount).toBe(0);
  });

  it("removes creators linked only to Hentai videos", async () => {
    const shows = await env.json<ShowDto[]>("/api/shows");
    const oni = shows.find((show) => show.name === "Oni Chichi")!;
    const detail = await env.json<ShowDetailDto>(`/api/shows/${oni.id}`);
    const videoId = detail.videos[0]!.id;
    const bogus = await env.post<CreatorDto>("/api/creators", { name: "Oni Chichi" });
    await env.json(`/api/videos/${videoId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ creatorIds: [bogus.id] }),
    });
    expect(removeHentaiCreators(env.ctx.db)).toBe(1);
    const creators = await env.json<CreatorDto[]>("/api/creators");
    expect(creators.some((creator) => creator.id === bogus.id)).toBe(false);
    const after = await env.json<ShowDetailDto>(`/api/shows/${oni.id}`);
    expect(after.videos[0]!.creators).toEqual([]);
  });
});
