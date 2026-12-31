import type { CreatorDto, VideoSummary } from "@xmo/shared";

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "--:--";
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

export function formatTimePrecise(ms: number): string {
  const total = Math.max(0, ms / 1000);
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const tenths = Math.floor((total % 1) * 10);
  return `${m}:${String(s).padStart(2, "0")}.${tenths}`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index++;
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

export function formatBitrate(bps: number | null | undefined): string {
  if (!bps || !Number.isFinite(bps)) return "—";
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(1)} Mbps`;
  return `${Math.round(bps / 1000)} kbps`;
}

const recordedFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const recordedDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
});

/**
 * Recorded timestamps are stored as wall-clock times encoded in UTC (so
 * filename-derived dates never shift with the viewer's timezone).
 */
export function formatRecorded(iso: string | null | undefined, dateOnly = false): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return (dateOnly ? recordedDateFormatter : recordedFormatter).format(date);
}

export function toDateTimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 16);
}

export function fromDateTimeLocal(value: string): string | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match) return null;
  const date = new Date(
    Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4]),
      Number(match[5]),
      Number(match[6] ?? 0),
    ),
  );
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const diff = Date.now() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString();
}

export function thumbnailUrl(video: Pick<VideoSummary, "id" | "thumbKey">): string | null {
  if (!video.thumbKey) return null;
  return `/api/media/thumbs/${video.id}?v=${encodeURIComponent(video.thumbKey)}`;
}

export function creatorImageUrl(creator: Pick<CreatorDto, "id" | "imageKey">): string | null {
  if (!creator.imageKey) return null;
  return `/api/media/creators/${creator.id}/image?v=${encodeURIComponent(creator.imageKey)}`;
}

export function spriteSheetUrl(
  videoId: number,
  sheetIndex: number,
  spriteKey: string | null,
): string {
  return `/api/media/sprites/${videoId}/${sheetIndex}${spriteKey ? `?v=${encodeURIComponent(spriteKey)}` : ""}`;
}

const TAG_PALETTE = [
  "#f472b6",
  "#fb923c",
  "#facc15",
  "#4ade80",
  "#2dd4bf",
  "#38bdf8",
  "#818cf8",
  "#c084fc",
  "#f87171",
  "#a3e635",
];

export function colorForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return TAG_PALETTE[hash % TAG_PALETTE.length]!;
}

export function tagColor(tag: { name: string; color?: string | null }): string {
  return tag.color || colorForName(tag.name);
}

export function resolutionLabel(video: Pick<VideoSummary, "width" | "height">): string {
  if (!video.width || !video.height) return "";
  return `${video.width}×${video.height}`;
}

export function formatFps(fps: number | null | undefined): string {
  if (!fps || !Number.isFinite(fps)) return "";
  if (Number.isInteger(fps)) return String(fps);
  return fps.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

const countFormatter = new Intl.NumberFormat("en-US");

export function formatCount(value: number): string {
  return countFormatter.format(value);
}

export function formatHours(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return "0";
  return hours >= 100 ? String(Math.round(hours)) : hours.toFixed(1).replace(/\.0$/, "");
}
