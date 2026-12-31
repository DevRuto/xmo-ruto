import { Link } from "@tanstack/react-router";
import { type SpriteMeta, spriteFrameAt, type VideoSummary } from "@xmo/shared";
import { Check, Film, Heart } from "lucide-react";
import { type MouseEvent, useState } from "react";
import {
  formatDuration,
  formatRecorded,
  formatRelative,
  spriteSheetUrl,
  tagColor,
  thumbnailUrl,
} from "../lib/format";
import { cn } from "./ui";

export function VideoCard({
  video,
  selected,
  selectionMode,
  onToggleSelect,
}: {
  video: VideoSummary;
  selected?: boolean;
  selectionMode?: boolean;
  onToggleSelect?: () => void;
}) {
  const [hoverFrame, setHoverFrame] = useState<number | null>(null);
  const meta: SpriteMeta | null = video.spriteMeta;
  const thumb = thumbnailUrl(video);
  const frame =
    hoverFrame !== null && meta && video.spriteState === "ready"
      ? spriteFrameAt(meta, hoverFrame * meta.intervalMs)
      : null;

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    if (!meta || meta.frameCount <= 1 || video.spriteState !== "ready") return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const fraction = Math.min(0.999, Math.max(0, (event.clientX - rect.left) / rect.width));
    setHoverFrame(Math.min(meta.frameCount - 1, Math.floor(fraction * meta.frameCount)));
  };

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (selectionMode) {
      event.preventDefault();
      onToggleSelect?.();
    }
  };

  return (
    <Link
      to="/videos/$id"
      params={{ id: String(video.id) }}
      onClick={handleClick}
      draggable={false}
      className={cn(
        "group block overflow-hidden rounded-xl border bg-surface-1 transition-all hover:bg-surface-2",
        selected
          ? "border-indigo-500 ring-2 ring-indigo-500/40"
          : "border-line hover:border-indigo-400/50",
      )}
    >
      <div
        className="relative aspect-video w-full overflow-hidden bg-zinc-900"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverFrame(null)}
      >
        {thumb ? (
          <img
            src={thumb}
            alt=""
            loading="lazy"
            draggable={false}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-zinc-700">
            <Film className="h-8 w-8" />
          </div>
        )}

        {frame && meta && frame.sheet < meta.sheetCount && (
          <div
            className="pointer-events-none absolute inset-0 bg-no-repeat"
            style={{
              backgroundImage: `url(${spriteSheetUrl(video.id, frame.sheet, video.spriteKey)})`,
              backgroundSize: `${frame.bgWidth}px ${frame.bgHeight}px`,
              backgroundPosition: `-${frame.left}px -${frame.top}px`,
            }}
          />
        )}

        {hoverFrame !== null && meta && (
          <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-zinc-200">
            {formatDuration(hoverFrame * meta.intervalMs)}
          </span>
        )}

        {video.favorite && (
          <Heart className="absolute left-2 top-2 h-4 w-4 fill-rose-500 text-rose-500 drop-shadow" />
        )}

        {(selectionMode || selected) && (
          <span
            className={cn(
              "absolute flex h-5 w-5 items-center justify-center rounded-md border",
              video.favorite ? "left-8 top-2" : "left-2 top-2",
              selected
                ? "border-indigo-400 bg-indigo-500 text-white"
                : "border-zinc-300/70 bg-black/50 text-transparent",
            )}
          >
            <Check className="h-3.5 w-3.5" />
          </span>
        )}

        {video.durationMs !== null && (
          <span className="absolute bottom-2 right-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-white">
            {formatDuration(video.durationMs)}
          </span>
        )}

        {video.height ? (
          <span className="absolute right-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200">
            {video.height}p
          </span>
        ) : null}

        {video.fileStatus === "missing" && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/65 text-xs font-semibold uppercase tracking-wider text-amber-300">
            Missing file
          </span>
        )}
      </div>

      <div className="h-[104px] overflow-hidden p-2.5">
        <div className="line-clamp-2 h-10 text-sm font-medium leading-5 text-zinc-100">
          {video.title}
        </div>
        <div className="mt-1 flex h-4 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11px] leading-4 text-zinc-500">
          <span className="truncate">
            {video.recordedAt
              ? formatRecorded(video.recordedAt)
              : `Added ${formatRelative(video.createdAt)}`}
          </span>
          {video.playCount > 0 && (
            <span className="shrink-0">
              · {video.playCount} play{video.playCount === 1 ? "" : "s"}
            </span>
          )}
          {video.resumeMs > 3000 && (
            <span className="shrink-0 text-indigo-400">· {formatDuration(video.resumeMs)}</span>
          )}
        </div>
        <div className="mt-1.5 flex h-[18px] flex-nowrap gap-1 overflow-hidden">
          {video.tags.slice(0, 4).map((tag) => (
            <span
              key={tag.id}
              className="max-w-[110px] truncate rounded px-1.5 py-0.5 text-[10px] font-medium leading-[14px]"
              style={{ backgroundColor: `${tagColor(tag)}22`, color: tagColor(tag) }}
            >
              {tag.name}
            </span>
          ))}
          {video.tags.length > 4 && (
            <span className="text-[10px] leading-[18px] text-zinc-500">
              +{video.tags.length - 4}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
