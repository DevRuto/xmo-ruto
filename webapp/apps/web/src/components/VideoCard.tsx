import { Link } from "@tanstack/react-router";
import { type SpriteMeta, spriteFrameAt, type VideoSummary } from "@xmo/shared";
import { Check, Film, Star } from "lucide-react";
import { type MouseEvent, useState } from "react";
import {
  formatDuration,
  formatFps,
  resolutionLabel,
  spriteSheetUrl,
  thumbnailUrl,
} from "../lib/format";
import { cn } from "./ui";

/**
 * Replay card: 16:9 shot with mono duration stamp, hover scrubbing, circular
 * selection pick, resume bar, and a caption with title / author / resolution+fps / duration.
 */
export function VideoCard({
  video,
  selected,
  selectionMode,
  onToggleSelect,
  showCaption = true,
}: {
  video: VideoSummary;
  selected?: boolean;
  selectionMode?: boolean;
  onToggleSelect?: () => void;
  showCaption?: boolean;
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

  const author = video.creators[0]?.name ?? "Unknown";
  const extraCreators = video.creators.length > 1 ? ` +${video.creators.length - 1}` : "";
  const resolution = resolutionLabel(video);
  const fps = formatFps(video.fps);

  return (
    <Link
      to="/videos/$id"
      params={{ id: String(video.id) }}
      onClick={handleClick}
      draggable={false}
      aria-label={video.title}
      className={cn("piece group block", selected && "is-picked")}
    >
      <div
        className="piece-shot"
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
              backgroundSize: `${meta.cols * 100}% ${meta.rows * 100}%`,
              backgroundPosition: `${
                meta.cols > 1 ? (frame.col / (meta.cols - 1)) * 100 : 0
              }% ${meta.rows > 1 ? (frame.row / (meta.rows - 1)) * 100 : 0}%`,
            }}
          />
        )}

        {video.favorite && (
          <Star className="pointer-events-none absolute left-2 top-2 z-[5] h-3.5 w-3.5 fill-indigo-400 text-indigo-400 drop-shadow" />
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

        {hoverFrame !== null && meta && (
          <span className="piece-time">{formatDuration(hoverFrame * meta.intervalMs)}</span>
        )}

        {video.resumeMs > 1000 && video.durationMs ? (
          <span className="piece-resume">
            <i style={{ width: `${Math.min(100, (video.resumeMs / video.durationMs) * 100)}%` }} />
          </span>
        ) : null}

        {video.fileStatus === "missing" && (
          <span className="pointer-events-none absolute inset-0 z-[2] flex items-center justify-center bg-black/60 font-mono text-[11px] font-medium uppercase tracking-wider text-indigo-300">
            Missing file
          </span>
        )}
      </div>

      {showCaption && (
        <div className="px-0.5 pt-2">
          <div className="line-clamp-1 text-[13.5px] font-medium leading-5 text-zinc-100 transition-colors group-hover:text-indigo-200">
            {video.title}
          </div>
          <div className="mt-0.5 flex h-4 items-center gap-1.5 overflow-hidden whitespace-nowrap font-mono text-[10.5px] leading-4 text-zinc-500">
            <span className="min-w-0 truncate text-zinc-300">
              {author}
              {extraCreators}
            </span>
            {resolution && (
              <>
                <span className="text-zinc-700">·</span>
                <span className="shrink-0">{resolution}</span>
              </>
            )}
            {fps && (
              <>
                <span className="text-zinc-700">·</span>
                <span className="shrink-0">{fps} fps</span>
              </>
            )}
            {video.durationMs !== null && (
              <>
                <span className="text-zinc-700">·</span>
                <span className="shrink-0 text-indigo-300/80">
                  {formatDuration(video.durationMs)}
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </Link>
  );
}
