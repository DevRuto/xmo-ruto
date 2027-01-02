import { describe, expect, it } from "vitest";
import { EventBus } from "../src/jobs/bus";
import { JobQueue } from "../src/jobs/queue";
import { silentLogger } from "../src/log";
import { dctHash } from "../src/media/hash";
import { chooseStrategy, hlsKey, hlsPlaylistForTranscode } from "../src/media/hls";
import { parseProbeJson, subtitleTracksFromProbeJson } from "../src/media/probe";
import { sanitizeWebVtt } from "../src/media/subtitles";
import { isPartialFileName } from "../src/scanner/ignore";
import { createTestEnv } from "./helpers";

describe("dctHash", () => {
  it("returns a stable 16-char hex hash", () => {
    const pixels = new Uint8Array(1024);
    for (let i = 0; i < 1024; i++) pixels[i] = (i * 7 + (i % 13) * 11) % 256;
    const a = dctHash(pixels);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(dctHash(pixels)).toBe(a);
  });

  it("differs for very different images", () => {
    const flat = new Uint8Array(1024).fill(128);
    const checker = new Uint8Array(1024);
    for (let i = 0; i < 1024; i++) checker[i] = i % 2 ? 255 : 0;
    expect(dctHash(flat)).not.toBe(dctHash(checker));
  });

  it("throws for short input", () => {
    expect(() => dctHash(new Uint8Array(10))).toThrow();
  });
});

describe("parseProbeJson", () => {
  it("parses duration, streams, fps and container", () => {
    const parsed = parseProbeJson(
      {
        format: {
          format_name: "mov,mp4,m4a,3gp,3g2,mj2",
          duration: "12.5",
          bit_rate: "1234567",
          size: "2000000",
        },
        streams: [
          {
            codec_type: "video",
            codec_name: "h264",
            width: 1920,
            height: 1080,
            avg_frame_rate: "30000/1001",
            r_frame_rate: "30/1",
          },
          { codec_type: "audio", codec_name: "aac" },
        ],
      },
      "/x/clip.mp4",
    );
    expect(parsed).toEqual({
      durationMs: 12500,
      width: 1920,
      height: 1080,
      fps: 29.97,
      videoCodec: "h264",
      audioCodec: "aac",
      container: "mp4",
      bitRate: 1234567,
      sizeBytes: 2000000,
      subtitles: [],
    });
  });

  it("distinguishes matroska from webm by extension and handles missing audio", () => {
    const base = {
      format: { format_name: "matroska,webm", duration: "5.0" },
      streams: [{ codec_type: "video", codec_name: "vp9", width: 640, height: 360 }],
    };
    expect(parseProbeJson(base, "/a/file.mkv").container).toBe("matroska");
    const webm = parseProbeJson(base, "/a/file.webm");
    expect(webm.container).toBe("webm");
    expect(webm.audioCodec).toBeNull();
    expect(webm.fps).toBeNull();
  });

  it("ignores attached cover art when choosing the video stream", () => {
    const parsed = parseProbeJson(
      {
        format: { format_name: "mp3", duration: "3" },
        streams: [
          {
            codec_type: "video",
            codec_name: "mjpeg",
            width: 500,
            height: 500,
            disposition: { attached_pic: 1 },
          },
          { codec_type: "video", codec_name: "h264", width: 320, height: 180 },
        ],
      },
      "/a/song.mp4",
    );
    expect(parsed.width).toBe(320);
    expect(parsed.height).toBe(180);
  });

  it("collects subtitle tracks with language, flags and bitmap detection", () => {
    const parsed = parseProbeJson(
      {
        format: { format_name: "matroska,webm", duration: "5.0" },
        streams: [
          { codec_type: "video", codec_name: "h264", width: 1280, height: 720 },
          {
            codec_type: "subtitle",
            codec_name: "ass",
            tags: { language: "eng", title: "Emotion - Translated by Mitsuyoshi" },
            disposition: { default: 1 },
          },
          {
            codec_type: "subtitle",
            codec_name: "hdmv_pgs_subtitle",
            tags: { language: "jpn" },
            disposition: { forced: 1 },
          },
        ],
      },
      "/x/show.mkv",
    );
    expect(parsed.subtitles).toEqual([
      {
        index: 0,
        format: "ass",
        language: "eng",
        title: "Emotion - Translated by Mitsuyoshi",
        default: true,
        forced: false,
        bitmap: false,
      },
      {
        index: 1,
        format: "hdmv_pgs_subtitle",
        language: "jpn",
        title: null,
        default: false,
        forced: true,
        bitmap: true,
      },
    ]);
    expect(subtitleTracksFromProbeJson({ streams: [] })).toEqual([]);
  });
});

describe("sanitizeWebVtt", () => {
  it("drops ASS drawing cues while keeping text cues", () => {
    const vtt = sanitizeWebVtt(
      [
        "WEBVTT",
        "",
        "00:00:00.000 --> 00:00:02.000",
        "m 10 10 l 100 10 100 50 10 50",
        "",
        "00:00:01.000 --> 00:00:03.000",
        "Hello there",
        "m 0 0 l 5 5",
        "",
        "00:00:02.000 --> 00:00:04.000",
        "Second line",
      ].join("\r\n"),
    );
    expect(vtt).toBe(
      [
        "WEBVTT",
        "",
        "00:00:01.000 --> 00:00:03.000",
        "Hello there",
        "",
        "00:00:02.000 --> 00:00:04.000",
        "Second line",
        "",
      ].join("\n"),
    );
    expect(sanitizeWebVtt("")).toBe("WEBVTT\n\n");
  });
});

describe("playback strategy", () => {
  it("direct-plays browser friendly mp4 and webm", () => {
    expect(chooseStrategy({ container: "mp4", video_codec: "h264", audio_codec: "aac" })).toEqual({
      strategy: "direct",
      transcode: false,
    });
    expect(chooseStrategy({ container: "webm", video_codec: "vp9", audio_codec: "opus" })).toEqual({
      strategy: "direct",
      transcode: false,
    });
  });

  it("remuxes h264/aac matroska without transcoding", () => {
    expect(
      chooseStrategy({ container: "matroska", video_codec: "h264", audio_codec: "aac" }),
    ).toEqual({ strategy: "hls", transcode: false });
    expect(
      chooseStrategy({ container: "matroska", video_codec: "h264", audio_codec: null }),
    ).toEqual({ strategy: "hls", transcode: false });
  });

  it("transcodes hevc and non-aac audio in matroska", () => {
    expect(
      chooseStrategy({ container: "matroska", video_codec: "hevc", audio_codec: "aac" }),
    ).toEqual({ strategy: "hls", transcode: true });
    expect(
      chooseStrategy({ container: "matroska", video_codec: "h264", audio_codec: "ac3" }),
    ).toEqual({ strategy: "hls", transcode: true });
  });

  it("builds cache keys from video id, hash prefix and mode", () => {
    expect(hlsKey(3, "abcdef0123456789zz", false)).toBe("3-abcdef0123456789-c");
    expect(hlsKey(3, "abcdef0123456789zz", true)).toBe("3-abcdef0123456789-t");
  });

  it("synthesizes complete VOD playlists for progressive transcodes", () => {
    const tenSeconds = hlsPlaylistForTranscode({ duration_ms: 10_000, fps: 25 })!;
    expect(tenSeconds.segmentCount).toBe(3);
    expect(tenSeconds.durations).toEqual([4, 4, 2]);
    expect(tenSeconds.text).toContain("#EXT-X-PLAYLIST-TYPE:VOD");
    expect(tenSeconds.text).toContain("#EXT-X-ENDLIST");
    expect(tenSeconds.text).toContain("seg-00000.ts");
    expect(tenSeconds.text).toContain("seg-00002.ts");
    expect(tenSeconds.text).not.toContain("seg-00003.ts");

    const frameAligned = hlsPlaylistForTranscode({ duration_ms: 8_008, fps: 25 })!;
    expect(frameAligned.segmentCount).toBe(3);
    expect(frameAligned.durations[0]).toBeCloseTo(4.0, 3);
    expect(frameAligned.durations[1]).toBeCloseTo(4.0, 3);
    expect(frameAligned.durations[2]).toBeCloseTo(0.04, 3);

    const noFps = hlsPlaylistForTranscode({ duration_ms: 9_000, fps: null })!;
    expect(noFps.segmentCount).toBe(3);
    expect(noFps.durations).toEqual([4, 4, 1]);

    expect(hlsPlaylistForTranscode({ duration_ms: null, fps: 30 })).toBeNull();
    expect(hlsPlaylistForTranscode({ duration_ms: 0, fps: 30 })).toBeNull();

    const exact = hlsPlaylistForTranscode({ duration_ms: 8_000, fps: 25 })!;
    expect(exact.segmentCount).toBe(2);
    expect(exact.durations).toEqual([4, 4]);
  });

  it("tries direct playback for unprobed browser containers and falls back to HLS otherwise", () => {
    expect(chooseStrategy({}, "/media/clip.mp4")).toEqual({
      strategy: "direct",
      transcode: false,
    });
    expect(chooseStrategy({}, "/media/clip.webm")).toEqual({
      strategy: "direct",
      transcode: false,
    });
    expect(chooseStrategy({}, "/media/clip.mkv")).toEqual({
      strategy: "hls",
      transcode: true,
    });
  });

  it("allows native clients to play matroska and wider codecs directly", () => {
    expect(
      chooseStrategy({ container: "matroska", video_codec: "h264", audio_codec: "aac" }, null, {
        native: true,
      }),
    ).toEqual({ strategy: "direct", transcode: false });
    expect(
      chooseStrategy({ container: "matroska", video_codec: "hevc", audio_codec: "ac3" }, null, {
        native: true,
      }),
    ).toEqual({ strategy: "direct", transcode: false });
    expect(chooseStrategy({}, "/media/clip.mkv", { native: true })).toEqual({
      strategy: "direct",
      transcode: false,
    });
    expect(
      chooseStrategy({ container: "matroska", video_codec: "vc1", audio_codec: "aac" }, null, {
        native: true,
      }),
    ).toEqual({ strategy: "hls", transcode: true });
  });
});

describe("partial file names", () => {
  it("matches common in-progress capture and download patterns", () => {
    for (const name of [
      "clip.mkv.part",
      "clip.part.mkv",
      "cap.tmp.mp4",
      "cap.tmp",
      "file.partial.mkv",
      "file.mkv.crdownload",
      "file.mkv.download",
      "file.mkv.filepart",
      "file.aria2",
      "file.mkv.!qB",
      "file.bc!",
      "file.xltd",
      "file.opdownload",
      "CAPTURE.PART.MKV",
    ]) {
      expect(isPartialFileName(name), name).toBe(true);
    }
  });

  it("does not match completed video names", () => {
    for (const name of [
      "Replay 2026-12-04 23-39-56.mkv",
      "holiday clip.mp4",
      "partial.mkv",
      "templates.mkv",
      "tempest.mkv",
      "part1.mkv",
      "parts.mkv",
      "foo.particular.mkv",
    ]) {
      expect(isPartialFileName(name), name).toBe(false);
    }
  });
});

describe("JobQueue type concurrency", () => {
  it("runs configured types up to their limit and serializes unconfigured types", async () => {
    const env = await createTestEnv("xmo-queue-", { initialUser: false });
    try {
      const queue = new JobQueue(env.ctx.db, new EventBus(), silentLogger, {
        concurrency: 5,
        typeConcurrency: { "move-misaka": 5, other: 3 },
      });
      let activeMove = 0;
      let peakMove = 0;
      let activeOther = 0;
      let peakOther = 0;
      queue.register("move-misaka", async () => {
        activeMove++;
        peakMove = Math.max(peakMove, activeMove);
        await new Promise((resolve) => setTimeout(resolve, 40));
        activeMove--;
      });
      queue.register("other", async () => {
        activeOther++;
        peakOther = Math.max(peakOther, activeOther);
        await new Promise((resolve) => setTimeout(resolve, 40));
        activeOther--;
      });
      for (let i = 0; i < 8; i++) queue.enqueue("move-misaka");
      await queue.idle();
      expect(peakMove).toBe(5);
      for (let i = 0; i < 4; i++) queue.enqueue("other");
      await queue.idle();
      expect(peakOther).toBe(3);
      const serial = new JobQueue(env.ctx.db, new EventBus(), silentLogger, {
        concurrency: 5,
      });
      let activeSerial = 0;
      let peakSerial = 0;
      serial.register("serial", async () => {
        activeSerial++;
        peakSerial = Math.max(peakSerial, activeSerial);
        await new Promise((resolve) => setTimeout(resolve, 20));
        activeSerial--;
      });
      for (let i = 0; i < 4; i++) serial.enqueue("serial");
      await serial.idle();
      expect(peakSerial).toBe(1);
    } finally {
      await env.cleanup();
    }
  });
});
