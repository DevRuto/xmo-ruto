import fs from "node:fs";
import path from "node:path";
import type { SettingsDto, VideoListResult } from "@xmo/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestEnv, makeClip, type TestEnv } from "./helpers";

describe("partial files and ignore patterns", () => {
  let env: TestEnv;

  const post = (pathname: string, body?: unknown) =>
    env.json(pathname, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const patchSettings = (patch: Partial<SettingsDto>) =>
    env.json<SettingsDto>("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });

  beforeAll(async () => {
    env = await createTestEnv("xmo-ignore-");
    // Completed clip that should be indexed.
    makeClip(path.join(env.mediaDir, "good.mkv"), { seconds: 1.4, frequency: 300 });
    // Valid clips with partial-looking names must never be indexed.
    makeClip(path.join(env.mediaDir, "capture.part.mkv"), { seconds: 1.55, frequency: 360 });
    makeClip(path.join(env.mediaDir, "hold.tmp.mp4"), { seconds: 1.7, frequency: 420 });
    makeClip(path.join(env.mediaDir, "whatever.partial.mkv"), { seconds: 1.85, frequency: 480 });
    makeClip(path.join(env.mediaDir, "inprogress.part", "inside.mkv"), {
      seconds: 2.0,
      frequency: 540,
    });
    // Another completed clip (in a normal subfolder).
    makeClip(path.join(env.mediaDir, "keep", "inside.mkv"), { seconds: 2.15, frequency: 600 });
    // Matches the extra settings pattern applied below.
    makeClip(path.join(env.mediaDir, "custom-skip.mkv"), { seconds: 2.3, frequency: 660 });
    // Matches .xmoignore.
    makeClip(path.join(env.mediaDir, "ignored", "hidden.mkv"), { seconds: 2.45, frequency: 720 });
    fs.writeFileSync(path.join(env.mediaDir, ".xmoignore"), "ignored/\n");
  });

  afterAll(async () => {
    await env.cleanup();
  });

  it("skips partial names, .xmoignore entries and extra settings patterns", async () => {
    const saved = await patchSettings({ ignorePatterns: ["custom-*"], reviewNewFiles: false });
    expect(saved.ignorePatterns).toEqual(["custom-*"]);
    expect((await env.json<SettingsDto>("/api/settings")).ignorePatterns).toEqual(["custom-*"]);

    await post("/api/library/roots", { path: env.mediaDir, name: "Ignore test" });
    await env.scan();

    const first = await env.json<VideoListResult>("/api/videos?sort=title&order=asc");
    expect(first.videos.map((video) => video.title)).toEqual(["good", "inside"]);

    // Partial files that appear later are also ignored on rescan.
    makeClip(path.join(env.mediaDir, "later.part.mkv"), { seconds: 2.6, frequency: 780 });
    makeClip(path.join(env.mediaDir, "later.partial.mkv"), { seconds: 2.75, frequency: 830 });
    await env.scan();
    expect((await env.json<VideoListResult>("/api/videos")).total).toBe(2);

    // Clearing the extra pattern lets matching completed clips into the catalog.
    makeClip(path.join(env.mediaDir, "custom-ok.mkv"), { seconds: 2.9, frequency: 880 });
    await env.scan();
    expect((await env.json<VideoListResult>("/api/videos")).total).toBe(2);

    await patchSettings({ ignorePatterns: [] });
    await env.scan();
    const after = await env.json<VideoListResult>("/api/videos?sort=title&order=asc");
    expect(after.videos.map((video) => video.title)).toEqual([
      "custom-ok",
      "custom-skip",
      "good",
      "inside",
    ]);
  });
});
