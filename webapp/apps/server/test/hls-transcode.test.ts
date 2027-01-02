import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { PlaybackInfo, VideoListResult, VideoSummary } from "@xmo/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hlsDirForKey, hlsKey, stopAllTranscodeGenerations } from "../src/media/hls";
import { createTestEnv, type TestEnv } from "./helpers";

function makeTranscodeClip(filePath: string, seconds: number): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      `testsrc2=size=320x180:rate=25:duration=${seconds}`,
      "-f",
      "lavfi",
      "-i",
      `sine=frequency=440:duration=${seconds}`,
      "-c:v",
      "mpeg4",
      "-q:v",
      "5",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-shortest",
      filePath,
    ],
    { stdio: "ignore" },
  );
}

describe("progressive HLS transcode playback", () => {
  let env: TestEnv;
  let video: VideoSummary;
  let playback: PlaybackInfo;

  beforeAll(async () => {
    env = await createTestEnv("xmo-hls-test-");
    makeTranscodeClip(path.join(env.mediaDir, "transcode-clip.mkv"), 10);
    await env.json("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewNewFiles: false }),
    });
    await env.json("/api/library/roots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: env.mediaDir }),
    });
    await env.scan();
    const list = await env.json<VideoListResult>("/api/videos");
    expect(list.total).toBe(1);
    video = list.videos[0]!;
    playback = await env.json<PlaybackInfo>(`/api/videos/${video.id}/playback`);
  });

  afterAll(async () => {
    stopAllTranscodeGenerations();
    await new Promise((resolve) => setTimeout(resolve, 300));
    await env.cleanup();
  });

  it("serves a complete VOD playlist immediately for transcoded media", async () => {
    expect(playback.strategy).toBe("hls");
    expect(playback.transcoded).toBe(true);

    const started = Date.now();
    const res = await env.req(`/api/media/videos/${video.id}/hls/index.m3u8`);
    const elapsed = Date.now() - started;
    expect(res.status).toBe(200);
    expect(elapsed).toBeLessThan(2000);
    const text = await res.text();
    expect(text).toContain("#EXT-X-PLAYLIST-TYPE:VOD");
    expect(text).toContain("#EXT-X-ENDLIST");
    expect(text).toContain("seg-00000.ts");
    expect(text).toContain("seg-00002.ts");
    expect(text).not.toContain("seg-00003.ts");
    expect((text.match(/#EXTINF:/g) ?? []).length).toBe(3);
  });

  it("generates requested segments on demand, including seeks", async () => {
    const detail = await env.json<{ files: { quickHash: string }[] }>(`/api/videos/${video.id}`);
    const key = hlsKey(video.id, detail.files[0]!.quickHash, true);
    const dir = hlsDirForKey(env.dataDir, key);
    const lastPath = path.join(dir, "seg-00002.ts");
    const firstPath = path.join(dir, "seg-00000.ts");

    const lastRes = await env.req(`/api/media/videos/${video.id}/hls/seg-00002.ts`);
    expect(lastRes.status).toBe(200);
    expect(lastRes.headers.get("content-type")).toBe("video/mp2t");
    const lastBytes = new Uint8Array(await lastRes.arrayBuffer());
    expect(lastBytes.byteLength).toBeGreaterThan(1000);
    expect(fs.existsSync(lastPath)).toBe(true);
    expect(fs.existsSync(path.join(dir, ".progressive-v1"))).toBe(true);
    expect(fs.existsSync(firstPath)).toBe(false);

    const firstRes = await env.req(`/api/media/videos/${video.id}/hls/seg-00000.ts`);
    expect(firstRes.status).toBe(200);
    expect(new Uint8Array(await firstRes.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    expect(fs.existsSync(firstPath)).toBe(true);

    const middleRes = await env.req(`/api/media/videos/${video.id}/hls/seg-00001.ts`);
    expect(middleRes.status).toBe(200);
    expect(new Uint8Array(await middleRes.arrayBuffer()).byteLength).toBeGreaterThan(1000);

    const outOfRange = await env.req(`/api/media/videos/${video.id}/hls/seg-00003.ts`);
    expect(outOfRange.status).toBe(404);
  });

  it("serves concurrent requests for the same segment", async () => {
    const responses = await Promise.all([
      env.req(`/api/media/videos/${video.id}/hls/seg-00001.ts`),
      env.req(`/api/media/videos/${video.id}/hls/seg-00001.ts`),
    ]);
    expect(responses.map((res) => res.status)).toEqual([200, 200]);
    for (const res of responses) {
      expect(new Uint8Array(await res.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    }
  });

  it("keeps complete legacy caches and regenerates stale partial ones", async () => {
    stopAllTranscodeGenerations();
    await new Promise((resolve) => setTimeout(resolve, 300));
    const detail = await env.json<{ files: { quickHash: string }[] }>(`/api/videos/${video.id}`);
    const key = hlsKey(video.id, detail.files[0]!.quickHash, true);
    const dir = hlsDirForKey(env.dataDir, key);
    await fs.promises.rm(dir, { recursive: true, force: true });
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(
      path.join(dir, "index.m3u8"),
      [
        "#EXTM3U",
        "#EXT-X-VERSION:3",
        "#EXT-X-TARGETDURATION:4",
        "#EXT-X-PLAYLIST-TYPE:VOD",
        "#EXTINF:4.0,",
        "seg-00000.ts",
        "#EXT-X-ENDLIST",
      ].join("\n"),
    );
    await fs.promises.writeFile(path.join(dir, "seg-00000.ts"), "LEGACY-SEGMENT");

    const playlist = await env.req(`/api/media/videos/${video.id}/hls/index.m3u8`);
    expect(playlist.status).toBe(200);
    const playlistText = await playlist.text();
    expect(playlistText).toContain("#EXTINF:4.0,");
    expect(playlistText).toContain("seg-00000.ts");

    const legacySeg = await env.req(`/api/media/videos/${video.id}/hls/seg-00000.ts`);
    expect(legacySeg.status).toBe(200);
    expect(await legacySeg.text()).toBe("LEGACY-SEGMENT");

    await fs.promises.rm(path.join(dir, "index.m3u8"));
    const regenerated = await env.req(`/api/media/videos/${video.id}/hls/seg-00001.ts`);
    expect(regenerated.status).toBe(200);
    expect(new Uint8Array(await regenerated.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    expect(fs.existsSync(path.join(dir, ".progressive-v1"))).toBe(true);
    expect(fs.existsSync(path.join(dir, "seg-00000.ts"))).toBe(false);
  });
});
