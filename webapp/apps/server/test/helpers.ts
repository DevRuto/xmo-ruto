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
