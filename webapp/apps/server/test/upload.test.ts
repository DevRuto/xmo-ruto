import fs from "node:fs";
import path from "node:path";
import type { PendingFileDto, UploadResultDto, VideoDetail, VideoListResult } from "@xmo/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestEnv, makeClip, type TestEnv } from "./helpers";

describe("video uploads", () => {
  let env: TestEnv;
  let firstClip: string;
  let secondClip: string;
  let thirdClip: string;

  const upload = async (filePath: string, fileName: string) => {
    const res = await env.req(`/api/library/uploads?fileName=${encodeURIComponent(fileName)}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: fs.readFileSync(filePath),
    });
    const text = await res.text();
    return { res, body: (text ? JSON.parse(text) : null) as UploadResultDto & { error?: string } };
  };

  const patchSettings = (patch: Record<string, unknown>) =>
    env.json("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });

  beforeAll(async () => {
    env = await createTestEnv("xmo-upload-");
    firstClip = path.join(env.root, "first.mp4");
    secondClip = path.join(env.root, "second.mp4");
    thirdClip = path.join(env.root, "third.mp4");
    makeClip(firstClip, { seconds: 2, frequency: 440, container: "mp4" });
    makeClip(secondClip, { seconds: 2.2, frequency: 660, container: "mp4" });
    makeClip(thirdClip, { seconds: 2.4, frequency: 880, container: "mp4" });
  });

  afterAll(async () => {
    await env.cleanup();
  });

  it("requires authentication", async () => {
    const res = await env.rawReq("/api/library/uploads?fileName=clip.mp4", {
      method: "POST",
      body: fs.readFileSync(firstClip),
    });
    expect(res.status).toBe(401);
  });

  it("queues an uploaded video for review in a managed Uploads root", async () => {
    const { res, body } = await upload(firstClip, "Holiday Clip.mp4");
    expect(res.status).toBe(201);
    expect(body.outcome).toBe("pending");
    expect(body.fileName).toBe("Holiday Clip.mp4");
    expect(body.sizeBytes).toBe(fs.statSync(firstClip).size);
    expect(body.pendingId).toBeGreaterThan(0);
    expect(body.videoId).toBeNull();
    expect(body.jobId).toBeNull();

    const uploadsDir = path.join(env.dataDir, "uploads");
    expect(fs.existsSync(path.join(uploadsDir, "Holiday Clip.mp4"))).toBe(true);

    const roots =
      await env.json<{ id: number; name: string; path: string }[]>("/api/library/roots");
    const uploadsRoot = roots.find((root) => root.path === path.resolve(uploadsDir));
    expect(uploadsRoot?.name).toBe("Uploads");

    const pending = await env.json<PendingFileDto[]>("/api/pending");
    const item = pending.find((row) => row.id === body.pendingId);
    expect(item?.fileName).toBe("Holiday Clip.mp4");
    expect(item?.title).toBe("Holiday Clip");

    const accepted = await env.post<{ videoId: number }>(
      `/api/pending/${body.pendingId}/accept`,
      {},
    );
    const detail = await env.json<VideoDetail>(`/api/videos/${accepted.videoId}`);
    expect(detail.title).toBe("Holiday Clip");
    expect(detail.fileStatus).toBe("present");
    expect(detail.durationMs).toBeGreaterThan(1500);
  });

  it("imports automatically when review is disabled and handles duplicates and collisions", async () => {
    await patchSettings({ reviewNewFiles: false });

    const first = await upload(secondClip, "Performers - Beach Day.mp4");
    expect(first.res.status).toBe(201);
    expect(first.body.outcome).toBe("added");
    expect(first.body.videoId).toBeGreaterThan(0);
    expect(first.body.jobId).toBeGreaterThan(0);
    await env.ctx.jobs.idle();

    const detail = await env.json<VideoDetail>(`/api/videos/${first.body.videoId}`);
    expect(detail.title).toContain("Beach Day");
    expect(detail.durationMs).toBeGreaterThan(1500);
    expect(detail.thumbState).toBe("ready");
    expect(detail.spriteState).toBe("ready");

    const duplicate = await upload(secondClip, "Copy of Beach Day.mp4");
    expect(duplicate.res.status).toBe(201);
    expect(duplicate.body.outcome).toBe("duplicate");
    expect(duplicate.body.videoId).toBe(first.body.videoId);
    expect(duplicate.body.jobId).toBeNull();

    const collision = await upload(thirdClip, "Performers - Beach Day.mp4");
    expect(collision.res.status).toBe(201);
    expect(collision.body.fileName).toBe("Performers - Beach Day (1).mp4");
    expect(collision.body.videoId).not.toBe(first.body.videoId);
    await env.ctx.jobs.idle();

    const list = await env.json<VideoListResult>("/api/videos?limit=50");
    expect(list.videos.length).toBeGreaterThanOrEqual(3);
  });

  it("relinks a missing video when the same content is uploaded again", async () => {
    const added = await upload(secondClip, "Temp Name.mp4");
    expect(added.body.outcome).toBe("duplicate");
    const videoId = added.body.videoId!;

    const detail = await env.json<VideoDetail>(`/api/videos/${videoId}`);
    const originalFile = detail.files.find((file) => file.status === "present")!;
    fs.unlinkSync(originalFile.path);
    await env.scan();

    const relinked = await upload(secondClip, "Restored.mp4");
    expect(relinked.res.status).toBe(201);
    expect(relinked.body.outcome).toBe("relinked");
    expect(relinked.body.videoId).toBe(videoId);
    await env.ctx.jobs.idle();

    const restored = await env.json<VideoDetail>(`/api/videos/${videoId}`);
    expect(restored.fileStatus).toBe("present");
  });

  it("reports preview failures and stops retrying when the source file is missing", async () => {
    const safeClip = path.join(env.root, "safe-check.mp4");
    makeClip(safeClip, { seconds: 2.1, frequency: 990, container: "mp4" });
    const added = await upload(safeClip, "Safe Check.mp4");
    expect(added.res.status).toBe(201);
    expect(added.body.outcome).toBe("added");
    await env.ctx.jobs.idle();
    const videoId = added.body.videoId!;

    const detail = await env.json<VideoDetail>(`/api/videos/${videoId}`);
    const sourcePath = detail.files.find((file) => file.status === "present")!.path;
    fs.unlinkSync(sourcePath);
    env.ctx.db
      .prepare(
        "UPDATE videos SET thumb_state = 'pending', thumb_key = NULL, sprite_state = 'pending', sprite_key = NULL, sprite_meta = NULL WHERE id = ?",
      )
      .run(videoId);
    env.ctx.db.prepare("UPDATE files SET probed_json = NULL WHERE video_id = ?").run(videoId);

    const job = env.ctx.jobs.enqueue("ingest", { videoIds: [videoId] });
    await env.ctx.jobs.idle();
    const finished = env.ctx.jobs.get(job.id)!;
    expect(finished.status).toBe("done");
    expect(finished.message).toContain("Imported 1 video");
    expect(finished.message).toContain("1 thumbnail failed");
    expect(finished.message).toContain("1 scrub preview failed");

    const after = await env.json<VideoDetail>(`/api/videos/${videoId}`);
    expect(after.thumbState).toBe("failed");
    expect(after.spriteState).toBe("failed");
  });

  it("rejects invalid uploads", async () => {
    const badExt = await upload(thirdClip, "notes.txt");
    expect(badExt.res.status).toBe(400);
    expect(badExt.body.error).toContain("unsupported video file type");

    const partial = await upload(thirdClip, "download.mkv.part");
    expect(partial.res.status).toBe(400);

    const empty = await env.req("/api/library/uploads?fileName=empty.mp4", {
      method: "POST",
      body: new Uint8Array(),
    });
    expect(empty.status).toBe(400);

    const noName = await env.req("/api/library/uploads", {
      method: "POST",
      body: fs.readFileSync(thirdClip),
    });
    expect(noName.status).toBe(400);

    const traversal = await upload(thirdClip, "..\\..\\sub\\escape.mp4");
    expect(traversal.res.status).toBe(201);
    expect(traversal.body.fileName).toBe("escape.mp4");
    await env.ctx.jobs.idle();
  });
});
