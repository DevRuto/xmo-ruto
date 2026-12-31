import { useVirtualizer } from "@tanstack/react-virtual";
import type { VideoSummary } from "@xmo/shared";
import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { VideoCard } from "./VideoCard";

const GAP = 12;
const MIN_CARD = 250;
const CAPTION_HEIGHT = 46;

export function VideoGrid({
  videos,
  hasNextPage,
  fetchNextPage,
  isFetchingNextPage,
  selectionMode,
  selectedIds,
  onToggleSelect,
  resetKey,
}: {
  videos: VideoSummary[];
  hasNextPage: boolean;
  fetchNextPage: () => void;
  isFetchingNextPage: boolean;
  selectionMode: boolean;
  selectedIds: Set<number>;
  onToggleSelect: (id: number) => void;
  resetKey: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [resetKey]);

  const innerWidth = Math.max(0, width - 48);
  const cols = Math.max(1, Math.min(7, Math.floor((innerWidth + GAP) / (MIN_CARD + GAP)) || 1));
  const cardWidth = cols > 0 ? (innerWidth - GAP * (cols - 1)) / cols : MIN_CARD;
  const rowHeight = Math.round((cardWidth * 9) / 16) + CAPTION_HEIGHT + GAP;
  const rowCount = Math.ceil(videos.length / cols);

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 3,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [rowHeight, cols]);

  const virtualItems = virtualizer.getVirtualItems();
  const lastIndex = virtualItems.length ? virtualItems[virtualItems.length - 1]!.index : 0;

  useEffect(() => {
    if (lastIndex >= rowCount - 2 && hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [lastIndex, rowCount, hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <div
      ref={scrollRef}
      className={`min-h-0 flex-1 overflow-y-auto px-6 pb-28 pt-4 ${selectionMode ? "is-selecting" : ""}`}
    >
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualItems.map((item) => {
          const start = item.index * cols;
          const rowVideos = videos.slice(start, start + cols);
          return (
            <div
              key={item.key}
              className="absolute left-0 top-0 grid w-full"
              style={{
                height: rowHeight,
                transform: `translateY(${item.start}px)`,
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                gap: GAP,
                paddingBottom: GAP,
              }}
            >
              {rowVideos.map((video) => (
                <VideoCard
                  key={video.id}
                  video={video}
                  selected={selectedIds.has(video.id)}
                  selectionMode={selectionMode}
                  onToggleSelect={() => onToggleSelect(video.id)}
                />
              ))}
            </div>
          );
        })}
      </div>
      {isFetchingNextPage && (
        <div className="flex items-center justify-center gap-2 py-6 text-sm text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading more…
        </div>
      )}
    </div>
  );
}
