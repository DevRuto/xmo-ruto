import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApp } from "../src/app";
import { type AppContext, bootstrap } from "../src/bootstrap";
import { loadConfig } from "../src/config";
import { silentLogger } from "../src/log";

export interface TestEnv {
  ctx: AppContext;
  app: ReturnType<typeof createApp>;
  root: string;
  mediaDir: string;
  dataDir: string;
  misakaDir: string | null;
  cleanup(): Promise<void>;
  req(pathname: string, init?: RequestInit): Promise<Response>;
  rawReq(pathname: string, init?: RequestInit): Promise<Response>;
  json<T = any>(pathname: string, init?: RequestInit): Promise<T>;
  post<T = any>(pathname: string, body?: unknown): Promise<T>;
  scan(): Promise<void>;
}

const ASS_HEADER = `[Script Info]
ScriptType: v4.00+
PlayResX: 320
PlayResY: 180

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Lato,18,&H00FFFFFF,&H00FFFFFF,&H00000000,&H96000000,0,0,0,0,100,100,0,0,1,1,0,2,10,10,10,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,0:00:02.50,Default,,0,0,0,,{\\pos(160,150)}Hello from the test subtitle
Dialogue: 0,0:00:00.00,0:00:02.50,Default,,0,0,0,,{\\p1}m 10 10 l 100 10 100 50 10 50
`;

function makeSubtitleFile(filePath: string, text: string, format: "ass" | "srt"): string {
  const ext = format === "ass" ? ".ass" : ".srt";
  const subPath = `${filePath}.sub${ext}`;
  fs.writeFileSync(
    subPath,
    format === "ass"
      ? `${ASS_HEADER.replace("Hello from the test subtitle", text)}`
      : `1\n00:00:00,000 --> 00:00:02,500\n${text}\n`,
    "utf8",
  );
  return subPath;
}

export function makeClip(
  filePath: string,
  opts: {
    seconds?: number;
    frequency?: number;
    container?: "mkv" | "mp4";
    subtitle?: string;
    subtitleFormat?: "ass" | "srt";
    subtitleTitle?: string;
    subtitleLanguage?: string;
  } = {},
): void {
  const seconds = opts.seconds ?? 2.5;
  const frequency = opts.frequency ?? 440;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const subPath = opts.subtitle
    ? makeSubtitleFile(filePath, opts.subtitle, opts.subtitleFormat ?? "ass")
    : null;
  const args = [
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
    `sine=frequency=${frequency}:duration=${seconds}`,
    ...(subPath ? ["-i", subPath] : []),
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    ...(subPath
      ? [
          "-map",
          "2:s:0",
          "-c:s",
          "copy",
          "-metadata:s:s:0",
          `language=${opts.subtitleLanguage ?? "eng"}`,
          "-metadata:s:s:0",
          `title=${opts.subtitleTitle ?? "English Test"}`,
          "-disposition:s:0",
          "default",
        ]
      : []),
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    ...(subPath ? [] : ["-shortest"]),
    filePath,
  ];
  try {
    execFileSync("ffmpeg", args, { stdio: "ignore" });
  } finally {
    if (subPath) fs.rmSync(subPath, { force: true });
  }
}

export async function createTestEnv(
  prefix = "xmo-test-",
  opts: { initialUser?: boolean; misaka?: boolean } = {},
): Promise<TestEnv> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const dataDir = path.join(root, "data");
  const mediaDir = path.join(root, "media");
  fs.mkdirSync(mediaDir, { recursive: true });
  const misakaDir = opts.misaka ? path.join(root, "misaka") : null;
  if (misakaDir) fs.mkdirSync(misakaDir, { recursive: true });
  const config = loadConfig(
    {
      XMO_DATA_DIR: dataDir,
      XMO_WEB_DIR: path.join(root, "web"),
      XMO_PORT: "8420",
      XMO_HOST: "127.0.0.1",
      ...(misakaDir ? { XMO_MISAKA_DIR: misakaDir } : {}),
      ...(opts.initialUser === false
        ? {}
        : { XMO_AUTH_USER: "admin", XMO_AUTH_PASSWORD: "test-pass" }),
    },
    root,
  );
  const ctx = await bootstrap(config, silentLogger);
  if (opts.initialUser === false) {
    ctx.db.prepare("DELETE FROM sessions").run();
    ctx.db.prepare("DELETE FROM users").run();
  }
  const app = createApp(ctx);
  const basicAuth = `Basic ${Buffer.from("admin:test-pass").toString("base64")}`;

  const rawReq = (pathname: string, init?: RequestInit) =>
    Promise.resolve(app.request(`http://localhost${pathname}`, init));

  const req = (pathname: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    if (!headers.has("authorization") && !headers.has("x-api-key") && !headers.has("cookie")) {
      headers.set("authorization", basicAuth);
    }
    return rawReq(pathname, { ...init, headers });
  };

  const json = async <T = any>(pathname: string, init?: RequestInit): Promise<T> => {
    const res = await req(pathname, init);
    const text = await res.text();
    if (!res.ok) throw new Error(`${init?.method ?? "GET"} ${pathname} -> ${res.status}: ${text}`);
    return (text ? JSON.parse(text) : null) as T;
  };

  const jsonBody = (method: string, body?: unknown): RequestInit => ({
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const env: TestEnv = {
    ctx,
    app,
    root,
    mediaDir,
    dataDir,
    misakaDir,
    req,
    rawReq,
    json,
    post<T = any>(pathname: string, body?: unknown) {
      return json<T>(pathname, jsonBody("POST", body));
    },
    async scan() {
      await json("/api/library/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      await ctx.jobs.idle();
    },
    async cleanup() {
      await ctx.jobs.idle();
      ctx.close();
      await fs.promises.rm(root, { recursive: true, force: true }).catch(() => {});
    },
  };
  return env;
}
