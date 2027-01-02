import fs from "node:fs";
import path from "node:path";
import type {
  CollectionDetail,
  CollectionDto,
  CreatorDto,
  HealthDto,
  JobDto,
  LibraryRootDto,
  LibraryRootFolderDto,
  PendingFileDto,
  PlaybackInfo,
  SavedFilterDto,
  SettingsDto,
  StatsDto,
  TagDto,
  TrashItemDto,
  VideoDetail,
  VideoListResult,
  VideoSummary,
} from "@xmo/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMisakaMove, updateMisakaMove } from "../src/db/misaka";
import { createTestEnv, makeClip, type TestEnv } from "./helpers";

describe("xmo-ruto server (integration)", () => {
  let env: TestEnv;
  let root: LibraryRootDto;
  let list: VideoListResult;
  let replay: VideoSummary;
  let other: VideoSummary;

  const post = (pathname: string, body?: unknown) =>
    env.json(pathname, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const patch = (pathname: string, body: unknown) =>
    env.json(pathname, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const del = (pathname: string) => env.json(pathname, { method: "DELETE" });

  beforeAll(async () => {
    env = await createTestEnv();
    makeClip(path.join(env.mediaDir, "Replay 2026-12-04 23-39-56.mkv"), {
      seconds: 2.5,
      subtitle: "Hello from the test subtitle",
      subtitleFormat: "ass",
    });
    makeClip(path.join(env.mediaDir, "sub", "holiday clip.mp4"), {
      seconds: 3.2,
      frequency: 660,
      container: "mp4",
    });
    await env.json("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewNewFiles: false }),
    });
  });

  afterAll(async () => {
    await env.cleanup();
  });

  it("reports health and ffmpeg availability", async () => {
    const health = await env.json<HealthDto>("/api/health");
    expect(health.ok).toBe(true);
    expect(health.ffmpeg.available).toBe(true);
    expect(health.ffprobe.available).toBe(true);
    expect(health.dbVersion).toBe(9);
    expect(health.storage).toEqual({
      totalBytes: 0,
      b2Bytes: 0,
      misakaBytes: 0,
      hentaiBytes: 0,
      javBytes: 0,
    });
    expect(health.activeJobs).toEqual([]);
  });

  it("adds a library root and scans the two clips", async () => {
    root = await post("/api/library/roots", { path: env.mediaDir, name: "Sample clips" });
    expect(root.id).toBeGreaterThan(0);
    expect(root.path).toBe(path.resolve(env.mediaDir));

    const dupRes = await env.req("/api/library/roots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: env.mediaDir }),
    });
    expect(dupRes.status).toBe(409);

    const badRes = await env.req("/api/library/roots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: path.join(env.root, "does-not-exist") }),
    });
    expect(badRes.status).toBe(400);

    const job = await post("/api/library/scan", {});
    expect(job.status).toBe("queued");
    await env.ctx.jobs.idle();

    const finished = await env.json<JobDto>(`/api/jobs/${job.id}`);
    expect(finished.status).toBe("done");
    expect(finished.progress).toBe(1);
    expect(finished.message).toContain("2 added");

    const health = await env.json<HealthDto>("/api/health");
    expect(health.storage.totalBytes).toBeGreaterThan(0);
    expect(health.storage.misakaBytes).toBe(0);
    expect(health.storage.hentaiBytes).toBe(0);
    expect(health.storage.javBytes).toBe(0);
    expect(health.storage.b2Bytes).toBe(health.storage.totalBytes);
  });

  it("indexes metadata, thumbnails and scrub sprites", async () => {
    list = await env.json<VideoListResult>("/api/videos");
    expect(list.total).toBe(2);

    replay = list.videos.find((v) => v.title === "Replay")!;
    other = list.videos.find((v) => v.title === "holiday clip")!;
    expect(replay).toBeTruthy();
    expect(other).toBeTruthy();

    expect(replay.recordedAt).toBe("2026-12-04T23:39:56.000Z");
    expect(replay.durationMs).toBeGreaterThan(2000);
    expect(replay.durationMs).toBeLessThan(3000);
    expect(replay.width).toBe(320);
    expect(replay.height).toBe(180);
    expect(replay.fps).toBe(25);
    expect(replay.videoCodec).toBe("h264");
    expect(replay.audioCodec).toBe("aac");
    expect(replay.container).toBe("matroska");
    expect(replay.fileStatus).toBe("present");
    expect(replay.thumbState).toBe("ready");
    expect(replay.thumbKey).toBeTruthy();
    expect(replay.spriteState).toBe("ready");
    expect(replay.spriteKey).toBeTruthy();
    expect(replay.spriteMeta?.intervalMs).toBe(1000);
    expect(replay.spriteMeta?.sheetCount).toBeGreaterThanOrEqual(1);
    expect(replay.spriteMeta?.frameCount).toBeGreaterThanOrEqual(2);

    expect(other.recordedAt).toBeNull();
    expect(other.container).toBe("mp4");

    const detail = await env.json<VideoDetail>(`/api/videos/${replay.id}`);
    expect(detail.files).toHaveLength(1);
    expect(detail.files[0]!.quickHash).toMatch(/^[0-9a-f]{40}$/);
    expect(detail.files[0]!.path.endsWith("Replay 2026-12-04 23-39-56.mkv")).toBe(true);
    expect(detail.phash).toMatch(/^[0-9a-f]{16}$/);
  });

  it("serves poster thumbnails and sprite sheets", async () => {
    const thumbRes = await env.req(`/api/media/thumbs/${replay.id}?v=${replay.thumbKey}`);
    expect(thumbRes.status).toBe(200);
    expect(thumbRes.headers.get("content-type")).toBe("image/webp");
    const thumb = new Uint8Array(await thumbRes.arrayBuffer());
    expect(thumb.length).toBeGreaterThan(100);
    // RIFF....WEBP
    expect(String.fromCharCode(...thumb.slice(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...thumb.slice(8, 12))).toBe("WEBP");

    const spriteRes = await env.req(`/api/media/sprites/${replay.id}/0`);
    expect(spriteRes.status).toBe(200);
    expect(spriteRes.headers.get("content-type")).toBe("image/webp");
    expect((await spriteRes.arrayBuffer()).byteLength).toBeGreaterThan(100);

    const badSheet = await env.req(`/api/media/sprites/${replay.id}/99`);
    expect(badSheet.status).toBe(404);
  });

  it("returns HLS playback for MKV and generates a playlist and segments", async () => {
    const info = await env.json<PlaybackInfo>(`/api/videos/${replay.id}/playback`);
    expect(info.strategy).toBe("hls");
    expect(info.transcoded).toBe(false);
    expect(info.url).toBe(`/api/media/videos/${replay.id}/hls/index.m3u8`);
    expect(info.subtitles).toEqual([
      {
        index: 0,
        format: "ass",
        language: "eng",
        title: "English Test",
        default: true,
        forced: false,
        bitmap: false,
        url: `/api/media/videos/${replay.id}/subtitles/0`,
      },
    ]);

    const native = await env.json<PlaybackInfo>(`/api/videos/${replay.id}/playback?native=1`);
    expect(native.strategy).toBe("direct");
    expect(native.transcoded).toBe(false);
    expect(native.url).toBe(`/api/media/files/${native.fileId}/stream`);
    expect(native.subtitles).toEqual(info.subtitles);
    const nativeStream = await env.req(native.url);
    expect(nativeStream.status).toBe(200);
    expect((await nativeStream.arrayBuffer()).byteLength).toBeGreaterThan(0);

    const subtitleRes = await env.req(info.subtitles[0]!.url!);
    expect(subtitleRes.status).toBe(200);
    expect(subtitleRes.headers.get("content-type")).toBe("text/vtt; charset=utf-8");
    const vtt = await subtitleRes.text();
    expect(vtt.startsWith("WEBVTT\n\n")).toBe(true);
    expect(vtt).toContain("Hello from the test subtitle");
    expect(vtt).not.toMatch(/\bm 10 10 l\b/);
    const cachedSubtitleRes = await env.req(info.subtitles[0]!.url!);
    expect(await cachedSubtitleRes.text()).toBe(vtt);
    expect((await env.req(`/api/media/videos/${replay.id}/subtitles/5`)).status).toBe(404);
    expect((await env.req(`/api/media/videos/${replay.id}/subtitles/abc`)).status).toBe(404);

    const playlistRes = await env.req(info.url);
    expect(playlistRes.status).toBe(200);
    expect(playlistRes.headers.get("content-type")).toContain("mpegurl");
    const playlist = await playlistRes.text();
    expect(playlist).toContain("#EXTM3U");
    expect(playlist).toContain("#EXT-X-PLAYLIST-TYPE:VOD");
    expect(playlist).toContain("seg-00000.ts");
    expect(playlist).toContain("#EXT-X-ENDLIST");

    const segRes = await env.req(`/api/media/videos/${replay.id}/hls/seg-00000.ts`);
    expect(segRes.status).toBe(200);
    expect(segRes.headers.get("content-type")).toBe("video/mp2t");
    expect((await segRes.arrayBuffer()).byteLength).toBeGreaterThan(1000);

    const missing = await env.req(`/api/media/videos/${replay.id}/hls/seg-99999.ts`);
    expect(missing.status).toBe(404);
    const traversal = await env.req(`/api/media/videos/${replay.id}/hls/..%2F..%2Fapp.db`);
    expect(traversal.status).toBe(404);
  });

  it("serves direct MP4 playback with HTTP range support", async () => {
    const info = await env.json<PlaybackInfo>(`/api/videos/${other.id}/playback`);
    expect(info.strategy).toBe("direct");
    expect(info.url).toBe(`/api/media/files/${info.fileId}/stream`);
    expect(info.subtitles).toEqual([]);

    const forced = await env.json<PlaybackInfo>(`/api/videos/${other.id}/playback?forceHls=1`);
    expect(forced.strategy).toBe("hls");
    expect(forced.transcoded).toBe(false);
    expect(forced.url).toBe(`/api/media/videos/${other.id}/hls/index.m3u8`);

    const full = await env.req(info.url);
    expect(full.status).toBe(200);
    expect(full.headers.get("accept-ranges")).toBe("bytes");
    expect(full.headers.get("content-type")).toBe("video/mp4");

    const ranged = await env.req(info.url, { headers: { Range: "bytes=0-99" } });
    expect(ranged.status).toBe(206);
    expect(ranged.headers.get("content-range")).toMatch(/^bytes 0-99\/\d+$/);
    expect((await ranged.arrayBuffer()).byteLength).toBe(100);

    const suffix = await env.req(info.url, { headers: { Range: "bytes=-50" } });
    expect(suffix.status).toBe(206);
    expect((await suffix.arrayBuffer()).byteLength).toBe(50);

    const invalid = await env.req(info.url, { headers: { Range: "bytes=999999999-" } });
    expect(invalid.status).toBe(416);
  });

  it("keeps metadata when a file is moved and flags missing files", async () => {
    const oldPath = path.join(env.mediaDir, "Replay 2026-12-04 23-39-56.mkv");
    const newPath = path.join(env.mediaDir, "renamed replay.mkv");
    fs.renameSync(oldPath, newPath);
    await env.scan();

    const afterMove = await env.json<VideoListResult>("/api/videos");
    expect(afterMove.total).toBe(2);
    const moved = afterMove.videos.find((v) => v.id === replay.id)!;
    expect(moved.title).toBe("Replay");
    expect(moved.fileStatus).toBe("present");
    const detail = await env.json<VideoDetail>(`/api/videos/${replay.id}`);
    expect(detail.files[0]!.path).toBe(newPath);

    const parked = path.join(env.root, "parked.mkv");
    fs.renameSync(newPath, parked);
    await env.scan();
    const missing = await env.json<VideoDetail>(`/api/videos/${replay.id}`);
    expect(missing.fileStatus).toBe("missing");
    const playbackRes = await env.req(`/api/videos/${replay.id}/playback`);
    expect(playbackRes.status).toBe(404);

    fs.renameSync(parked, newPath);
    await env.scan();
    const restored = await env.json<VideoDetail>(`/api/videos/${replay.id}`);
    expect(restored.fileStatus).toBe("present");
    expect(restored.id).toBe(replay.id);
  });

  it("supports tags, search, filters and video edits", async () => {
    const tag = await post("/api/tags", { name: "Replay", color: "#818cf8" });
    expect(tag.id).toBeGreaterThan(0);
    const dupRes = await env.req("/api/tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "replay" }),
    });
    expect(dupRes.status).toBe(409);

    const clipTag = await post("/api/tags", { name: "Holiday" });

    const updated = await patch(`/api/videos/${replay.id}`, {
      tagIds: [tag.id],
      rating: 4,
      favorite: true,
      details: "A clutch play at the end.",
    });
    expect(updated.rating).toBe(4);
    expect(updated.favorite).toBe(true);
    expect(updated.tags.map((t: TagDto) => t.id)).toEqual([tag.id]);

    const byTag = await env.json<VideoListResult>(`/api/videos?tagsAll=${tag.id}`);
    expect(byTag.total).toBe(1);
    expect(byTag.videos[0]!.id).toBe(replay.id);

    const byRoot = await env.json<VideoListResult>(`/api/videos?rootId=${root.id}`);
    expect(byRoot.total).toBe(2);
    const byMissingRoot = await env.json<VideoListResult>("/api/videos?rootId=9999");
    expect(byMissingRoot.total).toBe(0);

    const folders = await env.json<LibraryRootFolderDto[]>("/api/library/folders");
    expect(folders).toHaveLength(1);
    expect(folders[0]!.rootId).toBe(root.id);
    expect(folders[0]!.videos).toBe(2);
    expect(folders[0]!.children.map((child) => child.name)).toEqual(["sub"]);
    expect(folders[0]!.children[0]!.path).toBe("sub");
    expect(folders[0]!.children[0]!.videos).toBe(1);

    const byFolder = await env.json<VideoListResult>(
      `/api/videos?rootId=${root.id}&folder=${encodeURIComponent("sub")}`,
    );
    expect(byFolder.total).toBe(1);
    expect(byFolder.videos[0]!.id).toBe(other.id);
    const traversal = await env.json<VideoListResult>(
      `/api/videos?rootId=${root.id}&folder=${encodeURIComponent("../")}`,
    );
    expect(traversal.total).toBe(0);
    const orphanFolder = await env.json<VideoListResult>(
      `/api/videos?folder=${encodeURIComponent("sub")}`,
    );
    expect(orphanFolder.total).toBe(0);

    const excluded = await env.json<VideoListResult>(`/api/videos?tagsExclude=${tag.id}`);
    expect(excluded.total).toBe(1);
    expect(excluded.videos[0]!.id).toBe(other.id);

    const any = await env.json<VideoListResult>(`/api/videos?tagsAny=${tag.id},${clipTag.id}`);
    expect(any.total).toBe(1);

    const favs = await env.json<VideoListResult>("/api/videos?favorite=true&ratingMin=3");
    expect(favs.total).toBe(1);

    const search = await env.json<VideoListResult>("/api/videos?q=replay");
    expect(search.total).toBe(1);
    expect(search.videos[0]!.id).toBe(replay.id);

    const noMatch = await env.json<VideoListResult>("/api/videos?q=zzzznotfound");
    expect(noMatch.total).toBe(0);

    const byTitle = await env.json<VideoListResult>("/api/videos?sort=title&order=asc");
    expect(byTitle.videos.map((v) => v.title)).toEqual(["holiday clip", "Replay"]);

    const byDuration = await env.json<VideoListResult>("/api/videos?sort=duration&order=desc");
    expect(byDuration.videos[0]!.id).toBe(other.id);

    const longOnly = await env.json<VideoListResult>("/api/videos?minDurationMs=3000");
    expect(longOnly.videos.map((v) => v.id)).toEqual([other.id]);

    const dateFiltered = await env.json<VideoListResult>(
      "/api/videos?recordedFrom=2026-12-01&recordedTo=2026-12-31",
    );
    expect(dateFiltered.videos.map((v) => v.id)).toEqual([replay.id]);

    const paged = await env.json<VideoListResult>(
      "/api/videos?limit=1&offset=1&sort=title&order=asc",
    );
    expect(paged.videos).toHaveLength(1);
    expect(paged.total).toBe(2);
    expect(paged.videos[0]!.title).toBe("Replay");

    const tagList = await env.json<TagDto[]>("/api/tags");
    expect(tagList.find((t) => t.id === tag.id)?.videoCount).toBe(1);
  });

  it("supports markers, progress, played state and bulk edits", async () => {
    const marker = await post(`/api/videos/${replay.id}/markers`, {
      startMs: 500,
      title: "Clutch",
    });
    expect(marker.title).toBe("Clutch");
    const withMarkers = await env.json<VideoListResult>("/api/videos?hasMarkers=true");
    expect(withMarkers.videos.map((v) => v.id)).toEqual([replay.id]);

    const patched = await patch(`/api/markers/${marker.id}`, {
      title: "Clutch play",
      startMs: 750,
    });
    expect(patched.title).toBe("Clutch play");
    expect(patched.startMs).toBe(750);

    const progress = await post(`/api/videos/${replay.id}/progress`, { positionMs: 1234 });
    expect(progress.resumeMs).toBe(1234);
    const inProgress = await env.json<VideoListResult>("/api/videos?inProgress=true");
    expect(inProgress.videos.map((v) => v.id)).toEqual([replay.id]);

    const played = await post(`/api/videos/${replay.id}/played`);
    expect(played.playCount).toBe(1);
    expect(played.lastPlayedAt).toBeTruthy();
    const playedFilter = await env.json<VideoListResult>("/api/videos?played=true");
    expect(playedFilter.videos.map((v) => v.id)).toEqual([replay.id]);
    const byLastPlayed = await env.json<VideoListResult>("/api/videos?sort=lastPlayed&order=desc");
    expect(byLastPlayed.videos[0]!.id).toBe(replay.id);

    const reset = await post(`/api/videos/${replay.id}/progress`, {
      positionMs: 2000,
      completed: true,
    });
    expect(reset.resumeMs).toBe(0);

    const bulkTag = await post("/api/tags", { name: "Bulk" });
    const bulk = await post("/api/videos/bulk", {
      ids: [replay.id, other.id],
      addTagIds: [bulkTag.id],
      rating: 2,
    });
    expect(bulk.updated).toBe(2);
    const both = await env.json<VideoListResult>(`/api/videos?tagsAll=${bulkTag.id}`);
    expect(both.total).toBe(2);
    expect(both.videos.every((v) => v.rating === 2)).toBe(true);

    const removed = await post("/api/videos/bulk", {
      ids: [replay.id, other.id],
      removeTagIds: [bulkTag.id],
    });
    expect(removed.updated).toBe(2);
    const none = await env.json<VideoListResult>(`/api/videos?tagsAll=${bulkTag.id}`);
    expect(none.total).toBe(0);

    const delMarker = await del(`/api/markers/${marker.id}`);
    expect(delMarker.ok).toBe(true);
    const noMarkers = await env.json<VideoListResult>("/api/videos?hasMarkers=true");
    expect(noMarkers.total).toBe(0);
  });

  it("merges tags and deletes tags", async () => {
    const source = await post("/api/tags", { name: "Merge source" });
    const target = await post("/api/tags", { name: "Merge target" });
    await patch(`/api/videos/${other.id}`, { tagIds: [source.id] });
    const merged = await patch(`/api/tags/${source.id}`, { mergeIntoId: target.id });
    expect(merged.ok).toBe(true);
    const detail = await env.json<VideoDetail>(`/api/videos/${other.id}`);
    expect(detail.tags.map((t) => t.id)).toContain(target.id);

    const toDelete = await post("/api/tags", { name: "Temporary" });
    await del(`/api/tags/${toDelete.id}`);
    const tags = await env.json<TagDto[]>("/api/tags");
    expect(tags.find((t) => t.id === toDelete.id)).toBeUndefined();
  });

  it("supports creators, collections, saved filters and similar videos", async () => {
    const creator = await post("/api/creators", { name: "Ruto" });
    const withCreator = await patch(`/api/videos/${replay.id}`, { creatorIds: [creator.id] });
    expect(withCreator.creators.map((c: any) => c.id)).toEqual([creator.id]);
    const byCreator = await env.json<VideoListResult>(`/api/videos?creators=${creator.id}`);
    expect(byCreator.total).toBe(1);
    const listedCreator = (await env.json<CreatorDto[]>("/api/creators")).find(
      (item) => item.id === creator.id,
    );
    expect(listedCreator?.totalSizeBytes).toBe(withCreator.sizeBytes);

    const collection = await post("/api/collections", {
      name: "Best of",
      description: "Highlights",
    });
    expect(collection.videoCount).toBe(0);
    const added = await post(`/api/collections/${collection.id}/videos`, {
      videoIds: [replay.id, other.id],
    });
    expect(added.added).toBe(2);

    const detail = await env.json<CollectionDetail>(`/api/collections/${collection.id}`);
    expect(detail.videos.map((v) => v.id)).toEqual([replay.id, other.id]);
    expect(detail.videoCount).toBe(2);

    const reordered = await patch(`/api/collections/${collection.id}/order`, {
      videoIds: [other.id, replay.id],
    });
    expect(reordered.ok).toBe(true);
    const afterReorder = await env.json<CollectionDetail>(`/api/collections/${collection.id}`);
    expect(afterReorder.videos.map((v) => v.id)).toEqual([other.id, replay.id]);

    const inCollection = await env.json<VideoListResult>(
      `/api/videos?collections=${collection.id}`,
    );
    expect(inCollection.total).toBe(2);

    await del(`/api/collections/${collection.id}/videos/${other.id}`);
    const afterRemove = await env.json<CollectionDetail>(`/api/collections/${collection.id}`);
    expect(afterRemove.videos.map((v) => v.id)).toEqual([replay.id]);

    const videoDetail = await env.json<VideoDetail>(`/api/videos/${replay.id}`);
    expect(videoDetail.collectionIds).toContain(collection.id);

    const saved = await post("/api/saved-filters", {
      name: "Favorites",
      filter: { favorite: "true", sort: "title" },
    });
    expect(saved.name).toBe("Favorites");
    const savedList = await env.json<SavedFilterDto[]>("/api/saved-filters");
    expect(savedList).toHaveLength(1);
    const decoded = JSON.parse(savedList[0]!.filterJson);
    expect(decoded).toEqual({ favorite: "true", sort: "title" });
    await del(`/api/saved-filters/${saved.id}`);

    const similar = await env.json<{ items: VideoSummary[] }>(`/api/videos/${replay.id}/similar`);
    expect(Array.isArray(similar.items)).toBe(true);

    const collections = await env.json<CollectionDto[]>("/api/collections");
    expect(collections.find((c) => c.id === collection.id)?.videoCount).toBe(1);

    await del(`/api/collections/${collection.id}`);
  });

  it("stores, serves and clears creator images", async () => {
    const creator = await post("/api/creators", { name: "Image Tester", rating: 4 });
    expect(creator.imageKey).toBeNull();
    expect(creator.rating).toBe(4);
    const rated = await env.json<CreatorDto>(`/api/creators/${creator.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating: 2 }),
    });
    expect(rated.rating).toBe(2);
    const badRating = await env.req(`/api/creators/${creator.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating: 6 }),
    });
    expect(badRating.status).toBe(400);
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    );
    const form = new FormData();
    form.append("image", new Blob([png], { type: "image/png" }), "portrait.png");
    const uploaded = await env.json<CreatorDto>(`/api/creators/${creator.id}/image`, {
      method: "PUT",
      body: form,
    });
    expect(uploaded.imageKey).toMatch(/\.png$/);
    const imageDir = path.join(env.dataDir, "creator-images");
    expect(fs.readdirSync(imageDir)).toEqual([`${creator.id}-${uploaded.imageKey}`]);

    const served = await env.req(`/api/media/creators/${creator.id}/image`);
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await served.arrayBuffer()).equals(png)).toBe(true);

    const png2 = Buffer.concat([png, Buffer.from([0])]);
    const replaced = await env.json<CreatorDto>(`/api/creators/${creator.id}/image`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: png2.toString("base64") }),
    });
    expect(replaced.imageKey).not.toBe(uploaded.imageKey);
    expect(fs.readdirSync(imageDir)).toEqual([`${creator.id}-${replaced.imageKey}`]);

    const bad = await env.req(`/api/creators/${creator.id}/image`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: Buffer.from("not an image").toString("base64") }),
    });
    expect(bad.status).toBe(400);

    const cleared = await env.json<CreatorDto>(`/api/creators/${creator.id}/image`, {
      method: "DELETE",
    });
    expect(cleared.imageKey).toBeNull();
    expect(fs.readdirSync(imageDir)).toEqual([]);
    const missing = await env.req(`/api/media/creators/${creator.id}/image`);
    expect(missing.status).toBe(404);
    const deleteJob = await del(`/api/creators/${creator.id}`);
    expect(deleteJob.type).toBe("delete-creator");
    await env.ctx.jobs.idle();
  });

  it("rescanning without changes does not duplicate or re-report files", async () => {
    const before = await env.json<VideoListResult>("/api/videos");
    const job = await post("/api/library/scan", {});
    await env.ctx.jobs.idle();
    const finished = await env.json<JobDto>(`/api/jobs/${job.id}`);
    expect(finished.status).toBe("done");
    expect(finished.message).toContain("0 added, 0 updated");
    const after = await env.json<VideoListResult>("/api/videos");
    expect(after.total).toBe(before.total);
  });

  it("reports library stats for the home page", async () => {
    await post(`/api/videos/${replay.id}/progress`, { positionMs: 1500 });
    const stats = await env.json<StatsDto>("/api/stats");
    expect(stats.videos).toBe(2);
    expect(stats.hours).toBeGreaterThan(0);
    expect(stats.bytes).toBeGreaterThan(0);
    expect(stats.plays).toBeGreaterThanOrEqual(1);
    expect(stats.favorites).toBeGreaterThanOrEqual(1);
    expect(stats.inProgress).toBeGreaterThanOrEqual(1);
    expect(stats.tags).toBeGreaterThan(0);
    expect(stats.roots).toHaveLength(1);
    expect(stats.roots[0]!.id).toBe(root.id);
    expect(stats.roots[0]!.videos).toBe(2);
    expect(stats.roots[0]!.thumbs.length).toBeGreaterThanOrEqual(1);
  });

  it("runs maintenance jobs and deletes videos from the catalog", async () => {
    const cleanJob = await post("/api/library/maintenance", { task: "clean" });
    await env.ctx.jobs.idle();
    const done = await env.json<JobDto>(`/api/jobs/${cleanJob.id}`);
    expect(done.status).toBe("done");

    const thumbJob = await post("/api/library/maintenance", { task: "thumbs" });
    await env.ctx.jobs.idle();
    expect((await env.json<JobDto>(`/api/jobs/${thumbJob.id}`)).status).toBe("done");

    const originalPath = path.join(env.mediaDir, "sub", "holiday clip.mp4");
    const res = await env.json<JobDto>(`/api/videos/${other.id}`, { method: "DELETE" });
    expect(res.type).toBe("trash-video");
    expect(res.status).toBe("queued");
    await env.ctx.jobs.idle();
    expect(fs.existsSync(originalPath)).toBe(true);

    const trash = await env.json<TrashItemDto[]>("/api/trash");
    expect(trash).toHaveLength(1);
    expect(trash[0]!.id).toBe(other.id);
    expect(trash[0]!.deletedAt).toBeTruthy();
    expect(trash[0]!.files[0]!.status).toBe("present");
    expect(fs.existsSync(path.join(env.dataDir, "trash", String(other.id)))).toBe(false);

    const trashedGone = await env.req(`/api/videos/${other.id}`);
    expect(trashedGone.status).toBe(404);
    const remaining = await env.json<VideoListResult>("/api/videos");
    expect(remaining.total).toBe(1);
    expect(remaining.videos[0]!.id).toBe(replay.id);
    const stats = await env.json<StatsDto>("/api/stats");
    expect(stats.videos).toBe(1);
    expect(stats.trash).toBe(1);

    const restored = await post(`/api/trash/${other.id}/restore`, {});
    expect(restored.ok).toBe(true);
    expect(fs.existsSync(originalPath)).toBe(true);
    expect(await env.json<TrashItemDto[]>("/api/trash")).toHaveLength(0);
    expect((await env.req(`/api/videos/${other.id}`)).status).toBe(200);

    const trashAgain = await env.json<JobDto>(`/api/videos/${other.id}`, { method: "DELETE" });
    expect(trashAgain.type).toBe("trash-video");
    await env.ctx.jobs.idle();
    const permanent = await del(`/api/trash/${other.id}`);
    expect(permanent.type).toBe("delete-video");
    expect(permanent.status).toBe("queued");
    await env.ctx.jobs.idle();
    expect(fs.existsSync(originalPath)).toBe(false);
    expect(fs.existsSync(path.join(env.dataDir, "trash", String(other.id)))).toBe(false);
    expect(await env.json<TrashItemDto[]>("/api/trash")).toHaveLength(0);
    expect((await env.req(`/api/videos/${other.id}`)).status).toBe(404);
    expect((await env.json<VideoListResult>("/api/videos")).total).toBe(1);

    const logs = await env.json<JobDto[]>("/api/jobs?limit=5");
    expect(logs.length).toBeGreaterThan(0);
    expect(logs[0]!.id).toBeGreaterThanOrEqual(cleanJob.id);
  });

  it("empties the trash through a queued job", async () => {
    const detail = await env.json<VideoDetail>(`/api/videos/${replay.id}`);
    const videoPath = detail.files[0]!.path;
    const trashed = await env.json<JobDto>(`/api/videos/${replay.id}`, { method: "DELETE" });
    expect(trashed.type).toBe("trash-video");
    await env.ctx.jobs.idle();
    expect(await env.json<TrashItemDto[]>("/api/trash")).toHaveLength(1);

    const empty = await del("/api/trash");
    expect(empty.type).toBe("empty-trash");
    expect(empty.status).toBe("queued");
    await env.ctx.jobs.idle();
    expect((await env.json<JobDto>(`/api/jobs/${empty.id}`)).status).toBe("done");
    expect(fs.existsSync(videoPath)).toBe(false);
    expect(await env.json<TrashItemDto[]>("/api/trash")).toHaveLength(0);
    expect((await env.req(`/api/videos/${replay.id}`)).status).toBe(404);
    expect((await env.json<VideoListResult>("/api/videos")).total).toBe(0);
    expect((await env.json<StatsDto>("/api/stats")).trash).toBe(0);

    const again = await del("/api/trash");
    expect(again.type).toBe("empty-trash");
    await env.ctx.jobs.idle();
    const againDone = await env.json<JobDto>(`/api/jobs/${again.id}`);
    expect(againDone.status).toBe("done");
    expect(againDone.message).toContain("already empty");
  });
});

describe("creator deletion job", () => {
  let env: TestEnv;

  const post = (pathname: string, body?: unknown) =>
    env.json(pathname, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const patch = (pathname: string, body: unknown) =>
    env.json(pathname, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  beforeAll(async () => {
    env = await createTestEnv("xmo-delete-creator-");
    await patch("/api/settings", { reviewNewFiles: false });
    await post("/api/library/roots", { path: env.mediaDir, name: "Library" });
    for (const [index, name] of ["Alpha.mp4", "Beta.mp4", "Gamma.mp4"].entries()) {
      makeClip(path.join(env.mediaDir, name), {
        seconds: 1,
        frequency: 440 + index * 110,
        container: "mp4",
      });
    }
    await env.scan();
  });

  afterAll(async () => {
    await env.cleanup();
  });

  it("deletes the creator, their videos and files through a job", async () => {
    const findDetail = async (title: string): Promise<VideoDetail> => {
      const page = await env.json<VideoListResult>("/api/videos");
      const summary = page.videos.find((video) => video.title.includes(title));
      expect(summary).toBeTruthy();
      return env.json<VideoDetail>(`/api/videos/${summary!.id}`);
    };
    const alpha = await findDetail("Alpha");
    const beta = await findDetail("Beta");
    const gamma = await findDetail("Gamma");
    const alphaPath = alpha.files[0]!.path;
    const betaPath = beta.files[0]!.path;
    const gammaPath = gamma.files[0]!.path;

    const creator = await post("/api/creators", { name: "Deleter" });
    const otherCreator = await post("/api/creators", { name: "Keep Me" });
    await patch(`/api/videos/${alpha.id}`, { creatorIds: [creator.id] });
    await patch(`/api/videos/${beta.id}`, { creatorIds: [creator.id, otherCreator.id] });
    const trashJob = await env.json<JobDto>(`/api/videos/${beta.id}`, { method: "DELETE" });
    expect(trashJob.type).toBe("trash-video");
    await env.ctx.jobs.idle();
    expect(fs.existsSync(betaPath)).toBe(true);
    expect(fs.existsSync(path.join(env.dataDir, "trash", String(beta.id)))).toBe(false);

    const job = await post(`/api/creators/${creator.id}/delete-videos`);
    expect(job.type).toBe("delete-creator");
    expect(job.status).toBe("queued");
    await env.ctx.jobs.idle();
    expect(env.ctx.jobs.get(job.id)?.status).toBe("done");

    expect(fs.existsSync(alphaPath)).toBe(false);
    expect(fs.existsSync(betaPath)).toBe(false);
    expect(fs.existsSync(gammaPath)).toBe(true);
    expect(fs.existsSync(path.join(env.dataDir, "trash", String(beta.id)))).toBe(false);
    expect((await env.req(`/api/videos/${alpha.id}`)).status).toBe(404);
    expect((await env.req(`/api/videos/${beta.id}`)).status).toBe(404);
    expect((await env.req(`/api/videos/${gamma.id}`)).status).toBe(200);
    expect(await env.json<TrashItemDto[]>("/api/trash")).toHaveLength(0);

    const creators = await env.json<CreatorDto[]>("/api/creators");
    expect(creators.some((item) => item.id === creator.id)).toBe(false);
    expect(creators.some((item) => item.id === otherCreator.id)).toBe(true);

    const missing = await env.req(`/api/creators/${creator.id}/delete-videos`, {
      method: "POST",
    });
    expect(missing.status).toBe(404);
  });

  it("deletes a creator record without touching videos through a job", async () => {
    const page = await env.json<VideoListResult>("/api/videos");
    const summary = page.videos.find((video) => video.title.includes("Gamma"));
    expect(summary).toBeTruthy();
    const video = await env.json<VideoDetail>(`/api/videos/${summary!.id}`);
    const videoPath = video.files[0]!.path;
    const creator = await post("/api/creators", { name: "Creator Only" });
    await patch(`/api/videos/${video.id}`, { creatorIds: [creator.id] });

    const job = await env.json<JobDto>(`/api/creators/${creator.id}`, { method: "DELETE" });
    expect(job.type).toBe("delete-creator");
    expect(job.status).toBe("queued");
    await env.ctx.jobs.idle();
    expect(env.ctx.jobs.get(job.id)?.status).toBe("done");

    const creators = await env.json<CreatorDto[]>("/api/creators");
    expect(creators.some((item) => item.id === creator.id)).toBe(false);
    expect(fs.existsSync(videoPath)).toBe(true);
    expect((await env.req(`/api/videos/${video.id}`)).status).toBe(200);
  });
});

describe("filename mapping and review queue", () => {
  let env: TestEnv;

  const post = (pathname: string, body?: unknown) =>
    env.json(pathname, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const patch = (pathname: string, body: unknown) =>
    env.json(pathname, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  beforeAll(async () => {
    env = await createTestEnv();
  });

  afterAll(async () => {
    await env.cleanup();
  });

  it("ships the requested default rule and holds new files for review", async () => {
    const settings = await env.json<SettingsDto>("/api/settings");
    expect(settings.reviewNewFiles).toBe(true);
    expect(settings.filenameRules).toHaveLength(1);
    expect(settings.filenameRules[0]!.regex).toBe(
      "^(?<performers>.+?)\\s+-\\s+(?<title>.+?)(?:\\s+-\\s+(?<studio>.+))?$",
    );
    expect(settings.filenameRules[0]!.titleTemplate).toBe("$<performers> - $<title>");
    expect(settings.filenameRules[0]!.codeTemplate).toBe("$<studio>");
    expect(settings.filenameRules[0]!.performersTemplate).toBe("$<performers>");
    expect(settings.filenameRules[0]!.performersSplit).toBe("\\s*[,&]\\s*");

    makeClip(path.join(env.mediaDir, "Jane Doe & John Smith - Beach Day - Acme.mkv"));
    await post("/api/library/roots", { path: env.mediaDir, name: "Review clips" });
    const job = await post("/api/library/scan", {});
    await env.ctx.jobs.idle();
    const finished = await env.json<JobDto>(`/api/jobs/${job.id}`);
    expect(finished.status).toBe("done");
    expect(finished.message).toContain("1 pending review");

    const pending = await env.json<PendingFileDto[]>("/api/pending");
    expect(pending).toHaveLength(1);
    expect(pending[0]!.fileName).toBe("Jane Doe & John Smith - Beach Day - Acme.mkv");
    expect(pending[0]!.matched).toBe(true);
    expect(pending[0]!.ruleId).toBe("default");
    expect(pending[0]!.title).toBe("Jane Doe & John Smith - Beach Day");
    expect(pending[0]!.code).toBe("Acme");
    expect(pending[0]!.performers).toEqual(["Jane Doe", "John Smith"]);
    expect(pending[0]!.groups).toEqual({
      performers: "Jane Doe & John Smith",
      title: "Beach Day",
      studio: "Acme",
    });
    expect(pending[0]!.edited).toBe(false);

    const videos = await env.json<VideoListResult>("/api/videos");
    expect(videos.total).toBe(0);
    const stats = await env.json<StatsDto>("/api/stats");
    expect(stats.pendingFiles).toBe(1);
  });

  it("accepts edited metadata, creates performers as creators and ingests media", async () => {
    const pending = await env.json<PendingFileDto[]>("/api/pending");
    const id = pending[0]!.id;
    const edited = await patch(`/api/pending/${id}`, {
      title: "Beach Day",
      code: "ACME-001",
      performers: ["Jane Doe", "John Smith"],
    });
    expect(edited.title).toBe("Beach Day");
    expect(edited.code).toBe("ACME-001");
    expect(edited.performers).toEqual(["Jane Doe", "John Smith"]);
    expect(edited.edited).toBe(true);

    const accepted = await post(`/api/pending/${id}/accept`, { code: "ACME-002" });
    expect(accepted.videoId).toBeGreaterThan(0);

    const video = await env.json<VideoDetail>(`/api/videos/${accepted.videoId}`);
    expect(video.title).toBe("Beach Day");
    expect(video.code).toBe("ACME-002");
    expect(video.creators.map((creator: CreatorDto) => creator.name)).toEqual([
      "Jane Doe",
      "John Smith",
    ]);
    expect(video.files).toHaveLength(1);
    expect(video.files[0]!.status).toBe("present");
    expect(video.fileStatus).toBe("present");
    expect(video.durationMs).toBeGreaterThan(2000);
    expect(video.thumbState).toBe("ready");
    expect(video.spriteState).toBe("ready");

    expect(await env.json<PendingFileDto[]>("/api/pending")).toHaveLength(0);
    await env.scan();
    expect(await env.json<PendingFileDto[]>("/api/pending")).toHaveLength(0);
    const videos = await env.json<VideoListResult>("/api/videos");
    expect(videos.total).toBe(1);
  });

  it("ignores, restores and bulk-accepts unmatched and matched files", async () => {
    makeClip(path.join(env.mediaDir, "plain clip.mp4"), { seconds: 2, container: "mp4" });
    await env.scan();
    let pending = await env.json<PendingFileDto[]>("/api/pending");
    expect(pending).toHaveLength(1);
    expect(pending[0]!.matched).toBe(false);
    expect(pending[0]!.title).toBe("plain clip");

    const plainId = pending[0]!.id;
    await post(`/api/pending/${plainId}/ignore`);
    expect(await env.json<PendingFileDto[]>("/api/pending")).toHaveLength(0);
    const withIgnored = await env.json<PendingFileDto[]>("/api/pending?includeIgnored=1");
    expect(withIgnored).toHaveLength(1);
    expect(withIgnored[0]!.ignored).toBe(true);

    await post(`/api/pending/${plainId}/restore`);
    pending = await env.json<PendingFileDto[]>("/api/pending");
    expect(pending).toHaveLength(1);
    expect(pending[0]!.ignored).toBe(false);

    makeClip(path.join(env.mediaDir, "Ana,Bo - Duo - Studio&Co.mkv"), { seconds: 2 });
    await env.scan();
    pending = await env.json<PendingFileDto[]>("/api/pending");
    expect(pending).toHaveLength(2);

    const matchedOnly = await post("/api/pending/accept-all", { onlyMatched: true });
    expect(matchedOnly.accepted).toBe(1);
    expect(matchedOnly.videoIds).toHaveLength(1);
    expect(matchedOnly.job).toBeTruthy();
    await env.ctx.jobs.idle();
    expect(await env.json<PendingFileDto[]>("/api/pending")).toHaveLength(1);

    const duo = await env.json<VideoDetail>(`/api/videos/${matchedOnly.videoIds[0]}`);
    expect(duo.title).toBe("Ana,Bo - Duo");
    expect(duo.code).toBe("Studio&Co");
    expect(duo.creators.map((creator: CreatorDto) => creator.name)).toEqual(["Ana", "Bo"]);
    expect(duo.thumbState).toBe("ready");

    const rest = await post("/api/pending/accept-all", {});
    expect(rest.accepted).toBe(1);
    expect(rest.job).toBeTruthy();
    await env.ctx.jobs.idle();
    expect(await env.json<PendingFileDto[]>("/api/pending")).toHaveLength(0);
    const videos = await env.json<VideoListResult>("/api/videos");
    expect(videos.total).toBe(3);
  });

  it("re-applies edited mapping rules to unedited pending files", async () => {
    makeClip(path.join(env.mediaDir, "Ruto - Solo Clip.mkv"), { seconds: 2 });
    await env.scan();
    let pending = await env.json<PendingFileDto[]>("/api/pending");
    expect(pending).toHaveLength(1);
    expect(pending[0]!.title).toBe("Ruto - Solo Clip");
    expect(pending[0]!.code).toBe("");

    const customRules = [
      {
        id: "custom",
        name: "Custom",
        enabled: true,
        regex: "^(?<performers>.+?)\\s+-\\s+(?<title>.+)$",
        titleTemplate: "$<title>",
        codeTemplate: "$<performers>",
        performersTemplate: "$<performers>",
        performersSplit: "\\s*[,&]\\s*",
      },
    ];
    const updatedSettings = await patch("/api/settings", { filenameRules: customRules });
    expect(updatedSettings.filenameRules).toEqual(customRules);

    pending = await env.json<PendingFileDto[]>("/api/pending");
    expect(pending).toHaveLength(1);
    expect(pending[0]!.matched).toBe(true);
    expect(pending[0]!.ruleId).toBe("custom");
    expect(pending[0]!.title).toBe("Solo Clip");
    expect(pending[0]!.code).toBe("Ruto");
    expect(pending[0]!.performers).toEqual(["Ruto"]);
  });
});

describe("filename mapping auto-import", () => {
  let env: TestEnv;

  const post = (pathname: string, body?: unknown) =>
    env.json(pathname, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  beforeAll(async () => {
    env = await createTestEnv();
  });

  afterAll(async () => {
    await env.cleanup();
  });

  it("imports new files immediately when review is disabled", async () => {
    await env.json("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewNewFiles: false }),
    });
    makeClip(path.join(env.mediaDir, "Ruto - Final Clip - StudioX.mp4"), {
      seconds: 2,
      container: "mp4",
    });
    await post("/api/library/roots", { path: env.mediaDir, name: "Auto clips" });
    await env.scan();

    const videos = await env.json<VideoListResult>("/api/videos");
    expect(videos.total).toBe(1);
    const video = videos.videos[0]!;
    expect(video.title).toBe("Ruto - Final Clip");
    expect(video.code).toBe("StudioX");
    expect(video.creators.map((creator) => creator.name)).toEqual(["Ruto"]);
    expect(video.thumbState).toBe("ready");
    expect(await env.json<PendingFileDto[]>("/api/pending")).toHaveLength(0);
  });

  it("rejects invalid filename mapping rules", async () => {
    const res = await env.req("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filenameRules: [
          {
            id: "bad",
            name: "Bad rule",
            enabled: true,
            regex: "(",
            titleTemplate: "$<title>",
            codeTemplate: "",
            performersTemplate: "",
            performersSplit: "",
          },
        ],
      }),
    });
    expect(res.status).toBe(400);
  });

  it("runs different job types concurrently and serializes same-type jobs", async () => {
    const started: number[] = [];
    const gates = new Map<number, () => void>();
    const handler = async (ctx: { job: JobDto }) => {
      started.push(ctx.job.id);
      await new Promise<void>((resolve) => {
        gates.set(ctx.job.id, resolve);
      });
    };
    env.ctx.jobs.register("test-alpha", handler);
    env.ctx.jobs.register("test-beta", handler);

    const alpha1 = env.ctx.jobs.enqueue("test-alpha");
    const alpha2 = env.ctx.jobs.enqueue("test-alpha");
    const beta1 = env.ctx.jobs.enqueue("test-beta");
    const waitFor = async (check: () => boolean) => {
      for (let i = 0; i < 200 && !check(); i++) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      expect(check()).toBe(true);
    };

    await waitFor(() => gates.has(alpha1.id) && gates.has(beta1.id));
    expect(
      env.ctx.jobs
        .activeJobs()
        .map((job) => job.id)
        .sort(),
    ).toEqual([alpha1.id, beta1.id].sort());
    expect(env.ctx.jobs.get(alpha2.id)?.status).toBe("queued");
    expect(started).not.toContain(alpha2.id);

    gates.get(alpha1.id)!();
    await waitFor(() => gates.has(alpha2.id));
    expect(env.ctx.jobs.get(alpha2.id)?.status).toBe("running");

    gates.get(beta1.id)!();
    gates.get(alpha2.id)!();
    await env.ctx.jobs.idle();
    expect(env.ctx.jobs.get(alpha1.id)?.status).toBe("done");
    expect(env.ctx.jobs.get(alpha2.id)?.status).toBe("done");
    expect(env.ctx.jobs.get(beta1.id)?.status).toBe("done");
    expect(env.ctx.jobs.activeJobs()).toHaveLength(0);
  });
});

describe("misaka storage", () => {
  let env: TestEnv;

  const post = (pathname: string, body?: unknown) =>
    env.json(pathname, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  beforeAll(async () => {
    env = await createTestEnv("xmo-misaka-", { misaka: true });
    await env.json("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewNewFiles: false }),
    });
    makeClip(path.join(env.mediaDir, "sub", "Misaka Clip.mp4"), {
      seconds: 2,
      container: "mp4",
    });
    await post("/api/library/roots", { path: env.mediaDir, name: "B2 library" });
    await env.scan();
  });

  afterAll(async () => {
    await env.cleanup();
  });

  it("registers the Misaka root and reports status", async () => {
    const status = await env.json<{
      configured: boolean;
      path: string | null;
      rootId: number | null;
    }>("/api/misaka/status");
    expect(status.configured).toBe(true);
    expect(status.path).toBe(path.resolve(env.misakaDir!));
    expect(status.rootId).toBeGreaterThan(0);

    const roots = await env.json<LibraryRootDto[]>("/api/library/roots");
    const misakaRoot = roots.find((root) => root.kind === "misaka");
    expect(misakaRoot?.name).toBe("Misaka");
    expect(misakaRoot?.scanEnabled).toBe(false);
    const del = await env.req(`/api/library/roots/${misakaRoot!.id}`, { method: "DELETE" });
    expect(del.status).toBe(400);
  });

  it("moves a video to Misaka in the background and keeps playback working", async () => {
    const list = await env.json<VideoListResult>("/api/videos");
    const video = list.videos.find((item) => item.title.includes("Misaka Clip"));
    expect(video).toBeTruthy();
    expect(video!.onMisaka).toBe(false);
    const before = await env.json<VideoDetail>(`/api/videos/${video!.id}`);
    const beforeFile = before.files.find((file) => file.isPrimary)!;
    expect(beforeFile.path.startsWith(env.mediaDir)).toBe(true);

    const job = await post(`/api/videos/${video!.id}/move-to-misaka`);
    expect(job.type).toBe("move-misaka");
    await env.ctx.jobs.idle();
    expect(env.ctx.jobs.get(job.id)?.status).toBe("done");

    const after = await env.json<VideoDetail>(`/api/videos/${video!.id}`);
    expect(after.onMisaka).toBe(true);
    const afterFile = after.files.find((file) => file.isPrimary)!;
    expect(afterFile.id).toBe(beforeFile.id);
    expect(afterFile.path).toBe(path.join(env.misakaDir!, "sub", "Misaka Clip.mp4"));
    expect(fs.existsSync(afterFile.path)).toBe(true);
    expect(fs.existsSync(beforeFile.path)).toBe(false);

    const playback = await env.json<PlaybackInfo>(`/api/videos/${video!.id}/playback`);
    expect(playback.fileId).toBe(beforeFile.id);
    const stream = await env.req(playback.url);
    expect(stream.status).toBe(200);
    expect((await stream.arrayBuffer()).byteLength).toBeGreaterThan(0);

    const again = await env.req(`/api/videos/${video!.id}/move-to-misaka`, { method: "POST" });
    expect(again.status).toBe(400);
  });

  it("moves all videos for a creator", async () => {
    makeClip(path.join(env.mediaDir, "Creator Clip.mp4"), {
      seconds: 2,
      frequency: 880,
      container: "mp4",
    });
    makeClip(path.join(env.mediaDir, "Other Clip.mp4"), {
      seconds: 2.2,
      frequency: 660,
      container: "mp4",
    });
    await env.scan();
    const creator = await post("/api/creators", { name: "Misaka Creator" });
    const list = await env.json<VideoListResult>("/api/videos");
    const video = list.videos.find((item) => item.title.includes("Creator Clip"))!;
    const other = list.videos.find((item) => item.title.includes("Other Clip"))!;
    expect(video.onMisaka).toBe(false);
    expect(other.onMisaka).toBe(false);
    await env.json(`/api/videos/${video.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ creatorIds: [creator.id] }),
    });

    const beforeMove = await env.json<CreatorDto[]>("/api/creators");
    expect(beforeMove.find((item) => item.id === creator.id)?.videoCount).toBe(1);
    expect(beforeMove.find((item) => item.id === creator.id)?.misakaVideoCount).toBe(0);

    const job = await post(`/api/creators/${creator.id}/move-to-misaka`);
    expect(job.type).toBe("move-misaka");
    await env.ctx.jobs.idle();
    expect(env.ctx.jobs.get(job.id)?.status).toBe("done");

    const updated = await env.json<VideoDetail>(`/api/videos/${video.id}`);
    expect(updated.onMisaka).toBe(true);
    expect(updated.files.find((file) => file.isPrimary)!.path).toBe(
      path.join(env.misakaDir!, "Creator Clip.mp4"),
    );
    const otherAfter = await env.json<VideoDetail>(`/api/videos/${other.id}`);
    expect(otherAfter.onMisaka).toBe(false);
    expect(otherAfter.files.find((file) => file.isPrimary)!.path).toBe(
      path.join(env.mediaDir, "Other Clip.mp4"),
    );

    const afterMove = await env.json<CreatorDto[]>("/api/creators");
    expect(afterMove.find((item) => item.id === creator.id)?.misakaVideoCount).toBe(1);

    const again = await env.req(`/api/creators/${creator.id}/move-to-misaka`, { method: "POST" });
    expect(again.status).toBe(400);
  });

  it("relinks missing Misaka files that were restored to a library root", async () => {
    const list = await env.json<VideoListResult>("/api/videos");
    const video = list.videos.find((item) => item.title.includes("Misaka Clip"))!;
    const detail = await env.json<VideoDetail>(`/api/videos/${video.id}`);
    const file = detail.files.find((item) => item.isPrimary)!;
    expect(file.path).toBe(path.join(env.misakaDir!, "sub", "Misaka Clip.mp4"));

    const restored = path.join(env.mediaDir, "sub", "Misaka Clip.mp4");
    fs.mkdirSync(path.dirname(restored), { recursive: true });
    fs.copyFileSync(file.path, restored);
    fs.rmSync(file.path);
    env.ctx.db.prepare("UPDATE files SET status = 'missing' WHERE id = ?").run(file.id);

    const result = await post("/api/misaka/relink", { videoIds: [video.id] });
    expect(result.relinked).toEqual([
      { fileId: file.id, videoId: video.id, from: file.path, to: restored },
    ]);
    expect(result.skipped).toEqual([]);

    const after = await env.json<VideoDetail>(`/api/videos/${video.id}`);
    expect(after.onMisaka).toBe(false);
    expect(after.files.find((item) => item.id === file.id)!.path).toBe(restored);

    const again = await post("/api/misaka/relink", { videoIds: [video.id] });
    expect(again.relinked).toEqual([]);
  });

  it("splits Misaka storage into regular, Hentai and JAV sizes", async () => {
    makeClip(path.join(env.mediaDir, "Hentai", "Show", "Show - 01.mp4"), {
      seconds: 2,
      frequency: 770,
      container: "mp4",
    });
    makeClip(path.join(env.mediaDir, "JAV", "Title [ABC-123].mp4"), {
      seconds: 2,
      frequency: 990,
      container: "mp4",
    });
    await env.scan();
    const list = await env.json<VideoListResult>("/api/videos");
    const hentai = list.videos.find((item) => item.title.includes("Show - 01"))!;
    const jav = list.videos.find((item) => item.title.includes("ABC-123"))!;
    expect(hentai).toBeTruthy();
    expect(jav).toBeTruthy();
    await post(`/api/videos/${hentai.id}/move-to-misaka`);
    await post(`/api/videos/${jav.id}/move-to-misaka`);
    await env.ctx.jobs.idle();

    const hentaiDetail = await env.json<VideoDetail>(`/api/videos/${hentai.id}`);
    const javDetail = await env.json<VideoDetail>(`/api/videos/${jav.id}`);
    const hentaiSize = hentaiDetail.files.find((file) => file.isPrimary)!.sizeBytes;
    const javSize = javDetail.files.find((file) => file.isPrimary)!.sizeBytes;
    const health = await env.json<HealthDto>("/api/health");
    expect(health.storage.hentaiBytes).toBe(hentaiSize);
    expect(health.storage.javBytes).toBe(javSize);
    expect(health.storage.totalBytes).toBe(
      health.storage.b2Bytes +
        health.storage.misakaBytes +
        health.storage.hentaiBytes +
        health.storage.javBytes,
    );
    expect(health.storage.misakaBytes).toBeGreaterThan(0);
  });

  it("is unavailable when XMO_MISAKA_DIR is unset", async () => {
    const plain = await createTestEnv();
    try {
      const status = await plain.json<{ configured: boolean; path: string | null }>(
        "/api/misaka/status",
      );
      expect(status.configured).toBe(false);
      expect(status.path).toBeNull();
    } finally {
      await plain.cleanup();
    }
  });
});

describe("misaka progress and recovery checks", () => {
  let env: TestEnv;

  const post = (pathname: string, body?: unknown) =>
    env.json(pathname, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const insertInterruptedJob = (): number => {
    const result = env.ctx.db
      .prepare(
        "INSERT INTO jobs(type, status, progress, message, error, created_at) VALUES ('move-misaka', 'error', 0, 'Failed', 'Interrupted by server restart', ?)",
      )
      .run(new Date().toISOString());
    return Number(result.lastInsertRowid);
  };

  const scanAndVideo = async (name: string, frequency: number): Promise<VideoDetail> => {
    makeClip(path.join(env.mediaDir, name), { seconds: 2, frequency, container: "mp4" });
    await env.scan();
    const list = await env.json<VideoListResult>("/api/videos");
    const match = list.videos.find((item) => item.title.includes(path.basename(name, ".mp4")))!;
    return env.json<VideoDetail>(`/api/videos/${match.id}`);
  };

  beforeAll(async () => {
    env = await createTestEnv("xmo-misaka-recovery-", { misaka: true });
    await env.json("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewNewFiles: false }),
    });
    await post("/api/library/roots", { path: env.mediaDir, name: "B2 library" });
  });

  afterAll(async () => {
    await env.cleanup();
  });

  it("reports live progress, move rows and startup recovery on the overview endpoint", async () => {
    const video = await scanAndVideo("Overview Clip.mp4", 500);
    const job = await post(`/api/videos/${video.id}/move-to-misaka`);
    await env.ctx.jobs.idle();
    expect(env.ctx.jobs.get(job.id)?.status).toBe("done");

    const overview = await env.json<{
      status: { configured: boolean; path: string | null };
      totals: { videos: number; files: number; bytes: number };
      jobs: JobDto[];
      moves: {
        jobId: number;
        fileId: number;
        videoId: number;
        status: string;
        sourcePath: string;
        destinationPath: string | null;
        error: string | null;
      }[];
      recovery: { ranAt: string; reason: string; ok: boolean } | null;
    }>("/api/misaka/overview");
    expect(overview.status.configured).toBe(true);
    expect(overview.totals.videos).toBe(1);
    expect(overview.totals.files).toBe(1);
    expect(overview.totals.bytes).toBeGreaterThan(0);
    const moveJob = overview.jobs.find((item) => item.id === job.id);
    expect(moveJob?.status).toBe("done");
    const move = overview.moves.find((item) => item.jobId === job.id);
    expect(move?.status).toBe("done");
    expect(move?.videoId).toBe(video.id);
    expect(move?.destinationPath).toBe(path.join(env.misakaDir!, "Overview Clip.mp4"));
    expect(overview.recovery?.reason).toBe("startup");
    expect(overview.recovery?.ok).toBe(true);
  });

  it("finishes a move interrupted after DB relocation when the hash still matches", async () => {
    const video = await scanAndVideo("Relocated Clip.mp4", 600);
    const original = video.files.find((file) => file.isPrimary)!;
    const destination = path.join(env.misakaDir!, "Relocated Clip.mp4");
    fs.copyFileSync(original.path, destination);
    const jobId = insertInterruptedJob();
    const move = createMisakaMove(env.ctx.db, {
      jobId,
      fileId: original.id,
      videoId: video.id,
      sourcePath: original.path,
      destinationPath: destination,
      sizeBytes: original.sizeBytes,
    });
    env.ctx.db
      .prepare("UPDATE files SET path = ?, updated_at = ? WHERE id = ?")
      .run(destination, new Date().toISOString(), original.id);
    updateMisakaMove(env.ctx.db, move.id, { status: "relocated" });

    const report = await post("/api/misaka/check");
    expect(report.movesCompleted).toBe(1);
    expect(report.leftoverSourcesRemoved).toBe(1);
    expect(report.hashChecked).toBeGreaterThanOrEqual(1);
    expect(report.ok).toBe(true);
    expect(fs.existsSync(original.path)).toBe(false);
    expect(fs.existsSync(destination)).toBe(true);

    const updated = await env.json<VideoDetail>(`/api/videos/${video.id}`);
    expect(updated.onMisaka).toBe(true);
    const updatedJob = env.ctx.jobs.get(jobId)!;
    expect(updatedJob.status).toBe("done");
    expect(updatedJob.message).toContain("Recovered after server restart");
  });

  it("completes a verified copy when the crash happened before the DB update", async () => {
    const video = await scanAndVideo("Copied Clip.mp4", 700);
    const original = video.files.find((file) => file.isPrimary)!;
    const destination = path.join(env.misakaDir!, "Copied Clip.mp4");
    fs.copyFileSync(original.path, destination);
    const jobId = insertInterruptedJob();
    const move = createMisakaMove(env.ctx.db, {
      jobId,
      fileId: original.id,
      videoId: video.id,
      sourcePath: original.path,
      destinationPath: destination,
      sizeBytes: original.sizeBytes,
    });
    updateMisakaMove(env.ctx.db, move.id, { status: "copied" });

    const report = await post("/api/misaka/check");
    expect(report.movesCompleted).toBe(1);
    expect(report.leftoverSourcesRemoved).toBe(1);
    expect(report.ok).toBe(true);
    expect(fs.existsSync(original.path)).toBe(false);
    expect(fs.existsSync(destination)).toBe(true);

    const updated = await env.json<VideoDetail>(`/api/videos/${video.id}`);
    expect(updated.onMisaka).toBe(true);
    expect(updated.files.find((file) => file.isPrimary)!.path).toBe(destination);
    expect(env.ctx.jobs.get(jobId)?.status).toBe("done");
  });

  it("removes temp files and rolls back an invalid interrupted copy after a hash mismatch", async () => {
    const video = await scanAndVideo("Corrupt Clip.mp4", 800);
    const original = video.files.find((file) => file.isPrimary)!;
    const destination = path.join(env.misakaDir!, "Corrupt Clip.mp4");
    const bytes = fs.readFileSync(original.path);
    fs.writeFileSync(destination, bytes); // placeholder to get the same length
    const movedBytes = Buffer.from(fs.readFileSync(destination));
    movedBytes[0] = movedBytes[0]! ^ 0xff;
    fs.writeFileSync(destination, movedBytes);
    const jobId = insertInterruptedJob();
    const move = createMisakaMove(env.ctx.db, {
      jobId,
      fileId: original.id,
      videoId: video.id,
      sourcePath: original.path,
      destinationPath: destination,
      sizeBytes: original.sizeBytes,
    });
    updateMisakaMove(env.ctx.db, move.id, { status: "copied" });
    const tempFile = path.join(env.misakaDir!, ".xmo-misaka-999-test.part");
    fs.writeFileSync(tempFile, "partial");

    const report = await post("/api/misaka/check");
    expect(report.tempFilesRemoved).toBe(1);
    expect(report.strayCopiesRemoved).toBe(1);
    expect(report.hashFailures).toBeGreaterThanOrEqual(1);
    expect(report.ok).toBe(false);
    expect(report.issues.some((item: string) => item.includes("quick hash mismatch"))).toBe(true);
    expect(fs.existsSync(tempFile)).toBe(false);
    expect(fs.existsSync(destination)).toBe(false);
    expect(fs.existsSync(original.path)).toBe(true);
    expect(env.ctx.jobs.get(jobId)?.status).toBe("error");

    const updated = await env.json<VideoDetail>(`/api/videos/${video.id}`);
    expect(updated.onMisaka).toBe(false);
    expect(updated.files.find((file) => file.isPrimary)!.path).toBe(original.path);
  });

  it("flags a hash mismatch on a file already living on Misaka", async () => {
    const list = await env.json<VideoListResult>("/api/videos");
    const overview = await env.json<{
      moves: { videoId: number; destinationPath: string | null; status: string }[];
    }>("/api/misaka/overview");
    const moved = overview.moves.find((item) => item.status === "done" && item.destinationPath);
    expect(moved).toBeTruthy();
    const target = moved!.destinationPath!;
    const bytes = Buffer.from(fs.readFileSync(target));
    bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 0xff;
    fs.writeFileSync(target, bytes);

    const report = await post("/api/misaka/check");
    expect(report.ok).toBe(false);
    expect(report.hashFailures).toBeGreaterThanOrEqual(1);
    expect(report.issues.some((item: string) => item.includes("failed verification"))).toBe(true);
    expect(list.videos.length).toBeGreaterThan(0);
  });
});

describe("manual file path edits", () => {
  let env: TestEnv;

  const patch = (pathname: string, body: unknown) =>
    env.json(pathname, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  beforeAll(async () => {
    env = await createTestEnv("xmo-filepath-");
    await env.json("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewNewFiles: false }),
    });
    makeClip(path.join(env.mediaDir, "Jane Doe - Original Clip - ABC-123.mp4"), {
      seconds: 2,
      container: "mp4",
    });
    await env.json("/api/library/roots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: env.mediaDir, name: "Path edits" }),
    });
    await env.scan();
  });

  afterAll(async () => {
    await env.cleanup();
  });

  it("updates a file path without a rescan", async () => {
    const list = await env.json<VideoListResult>("/api/videos");
    const video = list.videos[0]!;
    const detail = await env.json<VideoDetail>(`/api/videos/${video.id}`);
    const file = detail.files.find((item) => item.isPrimary)!;
    const renamed = path.join(env.mediaDir, "Jane Doe - Original Clip - ABC-123 (renamed).mp4");
    fs.renameSync(file.path, renamed);

    const updated = await patch(`/api/videos/${video.id}/files/${file.id}`, { path: renamed });
    const updatedFile = updated.files.find((item: { id: number }) => item.id === file.id)!;
    expect(updatedFile.path).toBe(renamed);
    expect(updatedFile.status).toBe("present");
    expect(updatedFile.quickHash).toBe(file.quickHash);
    expect(updatedFile.sizeBytes).toBe(file.sizeBytes);

    const playback = await env.json<PlaybackInfo>(`/api/videos/${video.id}/playback`);
    expect(playback.fileId).toBe(file.id);
    const stream = await env.req(playback.url);
    expect(stream.status).toBe(200);
  });

  it("rejects paths outside roots, missing files, and unknown files", async () => {
    const list = await env.json<VideoListResult>("/api/videos");
    const video = list.videos[0]!;
    const detail = await env.json<VideoDetail>(`/api/videos/${video.id}`);
    const file = detail.files.find((item) => item.isPrimary)!;

    const outside = path.join(env.root, "outside.mp4");
    fs.copyFileSync(file.path, outside);
    const outsideRes = await env.req(`/api/videos/${video.id}/files/${file.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: outside }),
    });
    expect(outsideRes.status).toBe(400);

    const missingRes = await env.req(`/api/videos/${video.id}/files/${file.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: path.join(env.mediaDir, "missing.mp4") }),
    });
    expect(missingRes.status).toBe(400);

    const unknownRes = await env.req(`/api/videos/${video.id}/files/999999`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: file.path }),
    });
    expect(unknownRes.status).toBe(404);
  });
});
