import { Link } from "@tanstack/react-router";
import {
  defaultVideoFilter,
  type RootStats,
  type VideoFilter,
  type VideoSummary,
} from "@xmo/shared";
import {
  Eye,
  EyeOff,
  FolderOpen,
  Heart,
  History,
  RefreshCw,
  Shuffle,
  Sparkles,
} from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { BulkBar } from "../components/BulkBar";
import { Button, cn, EmptyState, Spinner } from "../components/ui";
import { VideoCard } from "../components/VideoCard";
import { api } from "../lib/api";
import { useEventsState } from "../lib/events";
import { formatBytes, formatCount, formatHours } from "../lib/format";
import { usePrefs } from "../lib/prefs";
import { useStats, useVideos } from "../lib/queries";

function greetingForNow(): string {
  const hour = new Date().getHours();
  if (hour < 5) return "Late night.";
  if (hour < 12) return "Good morning.";
  if (hour < 18) return "Good afternoon.";
  if (hour < 23) return "Good evening.";
  return "Late night.";
}

function HomeSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <h2 className="hatch text-[24px] font-bold leading-none tracking-tight text-[#eef3ff]">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function PieceRow({
  videos,
  selectedIds,
  onToggleSelect,
}: {
  videos: VideoSummary[];
  selectedIds: Set<number>;
  onToggleSelect: (id: number) => void;
}) {
  return (
    <div className="-mx-1 flex snap-x gap-2.5 overflow-x-auto px-1 pb-3">
      {videos.map((video) => (
        <div key={video.id} className="w-[250px] shrink-0 snap-start sm:w-[300px]">
          <VideoCard
            video={video}
            selected={selectedIds.has(video.id)}
            onToggleSelect={() => onToggleSelect(video.id)}
          />
        </div>
      ))}
    </div>
  );
}

function RoomCard({ root }: { root: RootStats }) {
  return (
    <Link to="/library" search={{ rootId: String(root.id) }} className="room group block">
      <div className="room-art" data-count={Math.min(root.thumbs.length, 3)}>
        {root.thumbs.slice(0, 3).map((thumb, index) => (
          <img
            key={`${thumb.videoId}-${index}`}
            src={`/api/media/thumbs/${thumb.videoId}?v=${encodeURIComponent(thumb.thumbKey)}`}
            alt=""
            loading="lazy"
          />
        ))}
        {root.thumbs.length === 0 && (
          <div className="col-span-2 row-span-2 flex items-center justify-center text-zinc-500">
            <FolderOpen className="h-9 w-9" />
          </div>
        )}
      </div>
      <b className="mt-2 block truncate text-[20px] font-bold leading-tight tracking-tight text-[#eef3ff] transition-colors group-hover:text-indigo-300">
        {root.name}
      </b>
      <small className="mt-0.5 block text-xs text-zinc-400">
        {root.videos} video{root.videos === 1 ? "" : "s"}
        {root.missing > 0 ? ` · ${root.missing} missing` : ""}
      </small>
    </Link>
  );
}

function filterWith(partial: Partial<VideoFilter>): VideoFilter {
  return { ...defaultVideoFilter, ...partial };
}

export function HomePage() {
  const { data: stats } = useStats();
  const { activeJob } = useEventsState();
  const { blur, toggleBlur } = usePrefs();
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [scanError, setScanError] = useState<string | null>(null);
  const [startingScan, setStartingScan] = useState(false);

  const continueFilter = useMemo(
    () => filterWith({ inProgress: true, sort: "lastPlayed", order: "desc", limit: 18 }),
    [],
  );
  const randomFilter = useMemo(() => filterWith({ sort: "random", limit: 18 }), []);
  const favoritesFilter = useMemo(
    () => filterWith({ favorite: true, sort: "added", limit: 18 }),
    [],
  );
  const recentFilter = useMemo(() => filterWith({ sort: "added", limit: 18 }), []);

  const continueQuery = useVideos(continueFilter);
  const randomQuery = useVideos(randomFilter);
  const favoritesQuery = useVideos(favoritesFilter);
  const recentQuery = useVideos(recentFilter);

  const continueVideos = continueQuery.data?.pages[0]?.videos ?? [];
  const randomVideos = randomQuery.data?.pages[0]?.videos ?? [];
  const favoriteVideos = favoritesQuery.data?.pages[0]?.videos ?? [];
  const recentVideos = recentQuery.data?.pages[0]?.videos ?? [];

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startScan = async () => {
    if (startingScan) return;
    setStartingScan(true);
    setScanError(null);
    try {
      await api.scan();
    } catch (err) {
      setScanError(err instanceof Error ? err.message : String(err));
    } finally {
      setStartingScan(false);
    }
  };

  const scanning = activeJob?.type === "scan";
  const noVideos = stats ? stats.videos === 0 : false;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1500px] px-6 pb-24 pt-6">
        <header className="flex flex-wrap items-end gap-x-8 gap-y-4 pb-1">
          <div className="min-w-0 flex-1">
            <h1 className="text-[clamp(38px,5vw,64px)] font-bold leading-[0.98] tracking-[-0.02em] text-[#eef3ff]">
              {greetingForNow()}
            </h1>
            {stats && (
              <div className="mt-4 flex flex-wrap items-baseline gap-x-7 gap-y-2 text-[15px] text-[#b9c6e4]">
                <span>
                  <b className="mr-1.5 text-[26px] font-bold leading-none text-indigo-400">
                    {formatCount(stats.videos)}
                  </b>
                  video{stats.videos === 1 ? "" : "s"}
                </span>
                <span>
                  <b className="mr-1.5 text-[26px] font-bold leading-none text-indigo-400">
                    {formatHours(stats.hours)}
                  </b>
                  hours of video
                </span>
                <span>
                  <b className="mr-1.5 text-[26px] font-bold leading-none text-indigo-400">
                    {formatCount(stats.plays)}
                  </b>
                  plays
                </span>
                <span>
                  <b className="mr-1.5 text-[26px] font-bold leading-none text-indigo-400">
                    {formatCount(stats.favorites)}
                  </b>
                  favorites
                </span>
                <span>
                  <b className="mr-1.5 text-[26px] font-bold leading-none text-indigo-400">
                    {formatCount(stats.tags)}
                  </b>
                  tags
                </span>
                <span className="text-[13px] text-zinc-500">
                  {formatBytes(stats.bytes)} on disk
                </span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              onClick={toggleBlur}
              aria-pressed={blur}
              title="Blur thumbnails and scrub previews until hovered"
            >
              {blur ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              {blur ? "Blurred" : "Blur previews"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => void startScan()}
              disabled={startingScan}
              title="Scan library folders for new or changed videos"
            >
              {startingScan ? (
                <Spinner />
              ) : (
                <RefreshCw className={cn("h-4 w-4", scanning && "animate-spin")} />
              )}
              Scan
            </Button>
          </div>
        </header>

        {scanError && <div className="mt-3 text-xs text-red-400">{scanError}</div>}
        {scanning && activeJob && (
          <div className="mt-3 flex items-center gap-2 text-xs text-indigo-300">
            <Spinner className="h-3.5 w-3.5" />
            <span>
              {activeJob.message || "Scanning…"} ({Math.round(activeJob.progress * 100)}%)
            </span>
          </div>
        )}

        {!stats ? (
          <div className="flex justify-center py-24">
            <Spinner className="h-6 w-6" />
          </div>
        ) : noVideos ? (
          <EmptyState
            icon={<Sparkles className="h-6 w-6" />}
            title="Your library is empty"
            description="Add a folder of videos in Settings, then run a scan. Files are never copied or moved — xmo-ruto only indexes them."
            action={
              <>
                <Link to="/settings" className="btn btn-primary btn-md">
                  Open settings
                </Link>
                <Button
                  variant="secondary"
                  onClick={() => void startScan()}
                  disabled={startingScan}
                >
                  {startingScan ? <Spinner /> : <RefreshCw className="h-4 w-4" />}
                  Scan now
                </Button>
              </>
            }
          />
        ) : (
          <>
            {continueVideos.length > 0 && (
              <HomeSection
                title="Continue watching"
                action={
                  <Link
                    to="/library"
                    search={{ played: "true" }}
                    className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-indigo-300"
                  >
                    <History className="h-3.5 w-3.5" /> History
                  </Link>
                }
              >
                <PieceRow
                  videos={continueVideos}
                  selectedIds={selectedIds}
                  onToggleSelect={toggleSelect}
                />
              </HomeSection>
            )}

            <HomeSection
              title="Random"
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void randomQuery.refetch()}
                  disabled={randomQuery.isFetching}
                  title="Shuffle"
                >
                  <Shuffle
                    className={cn("h-3.5 w-3.5", randomQuery.isFetching && "animate-spin")}
                  />
                  Shuffle
                </Button>
              }
            >
              {randomVideos.length > 0 ? (
                <PieceRow
                  videos={randomVideos}
                  selectedIds={selectedIds}
                  onToggleSelect={toggleSelect}
                />
              ) : (
                <div className="flex items-center gap-2 py-6 text-sm text-zinc-500">
                  <Spinner /> Shuffling…
                </div>
              )}
            </HomeSection>

            {favoriteVideos.length > 0 && (
              <HomeSection
                title="Favorites"
                action={
                  <Link
                    to="/library"
                    search={{ favorite: "true" }}
                    className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-indigo-300"
                  >
                    <Heart className="h-3.5 w-3.5" /> See all
                  </Link>
                }
              >
                <PieceRow
                  videos={favoriteVideos}
                  selectedIds={selectedIds}
                  onToggleSelect={toggleSelect}
                />
              </HomeSection>
            )}

            <HomeSection
              title="Recently added"
              action={
                <Link
                  to="/library"
                  className="text-sm text-zinc-400 transition-colors hover:text-indigo-300"
                >
                  See all
                </Link>
              }
            >
              <PieceRow
                videos={recentVideos}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
              />
            </HomeSection>

            {stats.roots.length > 0 && (
              <HomeSection title="Folders">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {stats.roots.map((root) => (
                    <RoomCard key={root.id} root={root} />
                  ))}
                </div>
              </HomeSection>
            )}
          </>
        )}
      </div>

      <BulkBar selectedIds={selectedIds} onClear={() => setSelectedIds(new Set())} />
    </div>
  );
}
