import type { SpriteMeta } from "./types";

export interface SpriteFrame {
  sheet: number;
  col: number;
  row: number;
  left: number;
  top: number;
  bgWidth: number;
  bgHeight: number;
}

export function spriteFrameAt(meta: SpriteMeta, timeMs: number): SpriteFrame {
  const idx = Math.max(
    0,
    Math.min(meta.frameCount - 1, Math.floor(Math.max(0, timeMs) / meta.intervalMs)),
  );
  const perSheet = meta.cols * meta.rows;
  const sheet = Math.floor(idx / perSheet);
  const local = idx % perSheet;
  const col = local % meta.cols;
  const row = Math.floor(local / meta.cols);
  return {
    sheet,
    col,
    row,
    left: col * meta.tileW,
    top: row * meta.tileH,
    bgWidth: meta.cols * meta.tileW,
    bgHeight: meta.rows * meta.tileH,
  };
}

export function spriteIntervalForDuration(durationMs: number | null): number {
  const d = Math.max(0, durationMs ?? 0);
  const raw = Math.round(d / 150 / 500) * 500;
  return Math.min(30000, Math.max(1000, raw));
}
