import path from "node:path";
import { DEFAULT_PORT } from "@xmo/shared";

export interface AppConfig {
  dataDir: string;
  port: number;
  host: string;
  ffmpegPath: string;
  ffprobePath: string;
  webDir: string;
}

export interface MediaEnv {
  ffmpegPath: string;
  ffprobePath: string;
}

export function loadConfig(
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): AppConfig {
  const dataDir = path.resolve(cwd, env.XMO_DATA_DIR || "data");
  const rawPort = Number(env.XMO_PORT || DEFAULT_PORT);
  return {
    dataDir,
    port: Number.isFinite(rawPort) && rawPort > 0 ? rawPort : DEFAULT_PORT,
    host: env.XMO_HOST || "127.0.0.1",
    ffmpegPath: env.XMO_FFMPEG_PATH || "ffmpeg",
    ffprobePath: env.XMO_FFPROBE_PATH || "ffprobe",
    webDir: path.resolve(cwd, env.XMO_WEB_DIR || "apps/web/dist"),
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
  tmp: (dataDir: string) => path.join(dataDir, "tmp"),
};
