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
  cleanup(): Promise<void>;
  req(pathname: string, init?: RequestInit): Promise<Response>;
  json<T = any>(pathname: string, init?: RequestInit): Promise<T>;
  scan(): Promise<void>;
}

export function makeClip(
  filePath: string,
  opts: { seconds?: number; frequency?: number; container?: "mkv" | "mp4" } = {},
): void {
  const seconds = opts.seconds ?? 2.5;
  const frequency = opts.frequency ?? 440;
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
      `sine=frequency=${frequency}:duration=${seconds}`,
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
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

export function createTestEnv(prefix = "xmo-test-"): TestEnv {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const dataDir = path.join(root, "data");
  const mediaDir = path.join(root, "media");
  fs.mkdirSync(mediaDir, { recursive: true });
  const config = loadConfig(
    {
      XMO_DATA_DIR: dataDir,
      XMO_WEB_DIR: path.join(root, "web"),
      XMO_PORT: "8420",
      XMO_HOST: "127.0.0.1",
    },
    root,
  );
  const ctx = bootstrap(config, silentLogger);
  const app = createApp(ctx);

  const req = (pathname: string, init?: RequestInit) =>
    Promise.resolve(app.request(`http://localhost${pathname}`, init));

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
    req,
    json,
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
  (env as any).post = (pathname: string, body?: unknown) => json(pathname, jsonBody("POST", body));
  return env;
}
