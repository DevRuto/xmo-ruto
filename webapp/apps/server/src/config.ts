import fs from "node:fs";
import path from "node:path";
import { DEFAULT_PORT } from "@xmo/shared";

export interface AppConfig {
  dataDir: string;
  port: number;
  host: string;
  ffmpegPath: string;
  ffprobePath: string;
  webDir: string;
  initialUser: { username: string; password: string } | null;
  jobConcurrency: number;
  misakaConcurrency: number;
  misakaDir: string | null;
}

export interface MediaEnv {
  ffmpegPath: string;
  ffprobePath: string;
}

/** Walks up from the working directory to the workspace root (package.json with `workspaces`). */
function findProjectRoot(start: string): string {
  let dir = path.resolve(start);
  for (let depth = 0; depth < 10; depth++) {
    const pkgPath = path.join(dir, "package.json");
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
        if (Array.isArray(pkg.workspaces)) return dir;
      } catch {
        // ignore malformed package.json and keep walking
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.resolve(start);
}

export function loadConfig(
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): AppConfig {
  const projectRoot = findProjectRoot(cwd);
  const dataDir = path.resolve(cwd, env.XMO_DATA_DIR || path.join(projectRoot, "data"));
  const rawPort = Number(env.XMO_PORT || DEFAULT_PORT);
  const rawConcurrency = Number(env.XMO_JOB_CONCURRENCY || 2);
  const rawMisakaConcurrency = Number(env.XMO_MISAKA_CONCURRENCY || 5);
  const authUser = (env.XMO_AUTH_USER ?? "").trim().slice(0, 64) || "admin";
  const authPassword = (env.XMO_AUTH_PASSWORD ?? "").slice(0, 200) || "ruto";
  const misakaRaw = (env.XMO_MISAKA_DIR ?? "").trim();
  return {
    dataDir,
    port: Number.isFinite(rawPort) && rawPort > 0 ? rawPort : DEFAULT_PORT,
    host: env.XMO_HOST || "127.0.0.1",
    ffmpegPath: env.XMO_FFMPEG_PATH || "ffmpeg",
    ffprobePath: env.XMO_FFPROBE_PATH || "ffprobe",
    webDir: path.resolve(cwd, env.XMO_WEB_DIR || path.join(projectRoot, "apps", "web", "dist")),
    initialUser: { username: authUser, password: authPassword },
    jobConcurrency:
      Number.isFinite(rawConcurrency) && rawConcurrency >= 1
        ? Math.min(16, Math.floor(rawConcurrency))
        : 2,
    misakaConcurrency:
      Number.isFinite(rawMisakaConcurrency) && rawMisakaConcurrency >= 1
        ? Math.min(16, Math.floor(rawMisakaConcurrency))
        : 5,
    misakaDir: misakaRaw ? path.resolve(cwd, misakaRaw) : null,
  };
}

export function mediaEnv(config: AppConfig): MediaEnv {
  return { ffmpegPath: config.ffmpegPath, ffprobePath: config.ffprobePath };
}

export const dataPaths = {
  db: (dataDir: string) => path.join(dataDir, "app.db"),
  thumbs: (dataDir: string) => path.join(dataDir, "thumbs"),
  sprites: (dataDir: string) => path.join(dataDir, "sprites"),
  hls: (dataDir: string) => path.join(dataDir, "cache", "hls"),
  subtitles: (dataDir: string) => path.join(dataDir, "cache", "subtitles"),
  trash: (dataDir: string) => path.join(dataDir, "trash"),
  creatorImages: (dataDir: string) => path.join(dataDir, "creator-images"),
  tmp: (dataDir: string) => path.join(dataDir, "tmp"),
  uploads: (dataDir: string) => path.join(dataDir, "uploads"),
  androidReleases: (dataDir: string) => path.join(dataDir, "android-releases"),
};
