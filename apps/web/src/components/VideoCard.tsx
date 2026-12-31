import { Link } from "@tanstack/react-router";
import { type SpriteMeta, spriteFrameAt, type VideoSummary } from "@xmo/shared";
import { Check, Film, Heart } from "lucide-react";
import { type MouseEvent, useState } from "react";
import { formatDuration, spriteSheetUrl, thumbnailUrl } from "../lib/format";
import { cn } from "./ui";

/**
 * Overlay-style media card ("piece"): 16:9 thumbnail with hover scrubbing,
 * duration stamp, resume progress bar, selection pick and a hover placard.
 */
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

  const handlePick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onToggleSelect?.();
  };

  const tagNames = video.tags
    .slice(0, 2)
    .map((tag) => tag.name)
    .join(", ");
  const baseMeta = [
    "Video",
    formatDuration(video.durationMs),
    video.height ? `${video.height}p` : null,
    tagNames || null,
  ]
    .filter(Boolean)
    .join(", ");
  const metaLine =
    hoverFrame !== null && meta
      ? `${formatDuration(hoverFrame * meta.intervalMs)} · ${baseMeta}`
      : baseMeta;

  return (
    <Link
      to="/videos/$id"
      params={{ id: String(video.id) }}
      onClick={handleClick}
      draggable={false}
      aria-label={video.title}
      className={cn(
        "piece aspect-video w-full",
        selected && "is-picked",
        video.fileStatus === "missing" && "opacity-75",
      )}
    >
      <div
        className="piece-media"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverFrame(null)}
      >
        {thumb ? (
          <img src={thumb} alt="" loading="lazy" draggable={false} />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-zinc-700">
            <Film className="h-8 w-8" />
          </div>
        )}
        {frame && meta && frame.sheet < meta.sheetCount && (
          <div
            className="piece-sprite"
            style={{
              backgroundImage: `url(${spriteSheetUrl(video.id, frame.sheet, video.spriteKey)})`,
              backgroundSize: `${frame.bgWidth}px ${frame.bgHeight}px`,
              backgroundPosition: `-${frame.left}px -${frame.top}px`,
            }}
          />
        )}
      </div>

      {video.favorite && (
        <Heart className="pointer-events-none absolute left-2 top-2 z-[5] h-4 w-4 fill-rose-500 text-rose-500 drop-shadow" />
      )}

      {onToggleSelect && (
        <button
          type="button"
          onClick={handlePick}
          aria-label={selected ? `Deselect ${video.title}` : `Select ${video.title}`}
          aria-pressed={Boolean(selected)}
          className={cn("piece-pick", video.favorite && "left-8")}
        >
          <Check strokeWidth={3} />
        </button>
      )}

      {video.durationMs !== null && (
        <span className="piece-stamp">{formatDuration(video.durationMs)}</span>
      )}

      {video.resumeMs > 1000 && video.durationMs ? (
        <span className="piece-resume">
          <i style={{ width: `${Math.min(100, (video.resumeMs / video.durationMs) * 100)}%` }} />
        </span>
      ) : null}

      {video.fileStatus === "missing" && (
        <span className="pointer-events-none absolute inset-0 z-[2] flex items-center justify-center bg-black/60 text-xs font-semibold uppercase tracking-wider text-amber-300">
          Missing file
        </span>
      )}

      <span className="piece-placard">
        <b>{video.title}</b>
        <small>{metaLine}</small>
      </span>
    </Link>
  );
}
