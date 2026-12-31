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
  Play,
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
import {
  formatBytes,
  formatCount,
  formatDuration,
  formatHours,
  formatRecorded,
} from "../lib/format";
import { usePrefs } from "../lib/prefs";
import { useStats, useVideos } from "../lib/queries";

function HomeSection({
  index,
  title,
  action,
  children,
}: {
  index: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-9">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="font-mono text-[11px] font-medium tabular-nums text-indigo-400">
          {index}
        </span>
        <h2 className="font-display text-[26px] font-semibold leading-none tracking-[-0.02em] text-[#f4efe6]">
          {title}
        </h2>
        <span className="hidden h-px min-w-6 flex-1 bg-line/70 sm:block" />
        {action}
      </div>
      {children}
    </section>
  );
}

function Sep() {
  return <span className="text-zinc-700">·</span>;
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
    <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-3">
      {videos.map((video) => (
        <div key={video.id} className="w-[244px] shrink-0 snap-start sm:w-[288px]">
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

function ShelfCard({ root }: { root: RootStats }) {
  const thumbs = root.thumbs.slice(0, 3);
  return (
    <Link to="/library" search={{ rootId: String(root.id) }} className="shelf group block">
      <div className="shelf-art" data-count={Math.max(1, thumbs.length)}>
        {thumbs.length === 0 ? (
          <div className="shelf-thumb flex items-center justify-center text-zinc-600">
            <FolderOpen className="h-8 w-8" />
          </div>
        ) : (
          thumbs.map((thumb, index) => (
            <div key={`${thumb.videoId}-${index}`} className="shelf-thumb">
              <img
                src={`/api/media/thumbs/${thumb.videoId}?v=${encodeURIComponent(thumb.thumbKey)}`}
                alt=""
                loading="lazy"
              />
            </div>
          ))
        )}
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <div className="truncate font-display text-[17px] font-semibold leading-tight tracking-[-0.01em] text-[#f4efe6] transition-colors group-hover:text-indigo-300">
          {root.name}
        </div>
        <div className="shrink-0 font-mono text-[10.5px] text-zinc-500">
          {root.videos} vid{root.videos === 1 ? "" : "s"}
        </div>
      </div>
      <div className="mt-0.5 truncate font-mono text-[10px] text-zinc-600">
        {root.path}
        {root.missing > 0 ? ` · ${root.missing} missing` : ""}
      </div>
    </Link>
  );
}

function filterWith(partial: Partial<VideoFilter>): VideoFilter {
  return { ...defaultVideoFilter, ...partial };
}

export function HomePage() {
  const { data: stats } = useStats();
  const { activeJobs } = useEventsState();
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

  const scanJob = activeJobs.find((job) => job.type === "scan") ?? null;
  const scanning = scanJob !== null;
  const noVideos = stats ? stats.videos === 0 : false;

  const hero: VideoSummary | undefined = continueVideos[0];
  const heroPct =
    hero?.durationMs && hero.durationMs > 0
      ? Math.min(100, Math.max(0, (hero.resumeMs / hero.durationMs) * 100))
      : 0;

  const sections: { key: string; title: string; action?: ReactNode; content: ReactNode }[] = [];
  if (continueVideos.length > 1) {
    sections.push({
      key: "continue",
      title: "Up next",
      action: (
        <Link
          to="/library"
          search={{ played: "true" }}
          className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-indigo-300"
        >
          <History className="h-3.5 w-3.5" /> History
        </Link>
      ),
      content: (
        <PieceRow
          videos={continueVideos.slice(1)}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
        />
      ),
    });
  }
  sections.push({
    key: "random",
    title: "Random",
    action: (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => void randomQuery.refetch()}
        disabled={randomQuery.isFetching}
        title="Reshuffle"
      >
        <Shuffle className={cn("h-3.5 w-3.5", randomQuery.isFetching && "animate-spin")} />
        Reshuffle
      </Button>
    ),
    content:
      randomVideos.length > 0 ? (
        <PieceRow videos={randomVideos} selectedIds={selectedIds} onToggleSelect={toggleSelect} />
      ) : (
        <div className="flex items-center gap-2 py-6 text-sm text-zinc-500">
          <Spinner /> Shuffling…
        </div>
      ),
  });
  sections.push({
    key: "recent",
    title: "Fresh from the scanner",
    action: (
      <Link to="/library" className="text-sm text-zinc-400 transition-colors hover:text-indigo-300">
        See all
      </Link>
    ),
    content: (
      <PieceRow videos={recentVideos} selectedIds={selectedIds} onToggleSelect={toggleSelect} />
    ),
  });
  if (favoriteVideos.length > 0) {
    sections.push({
      key: "favorites",
      title: "Starred",
      action: (
        <Link
          to="/library"
          search={{ favorite: "true" }}
          className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-indigo-300"
        >
          <Heart className="h-3.5 w-3.5" /> See all
        </Link>
      ),
      content: (
        <PieceRow videos={favoriteVideos} selectedIds={selectedIds} onToggleSelect={toggleSelect} />
      ),
    });
  }
  if (stats?.roots.length) {
    sections.push({
      key: "shelves",
      title: "Shelves",
      content: (
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {stats.roots.map((root) => (
            <ShelfCard key={root.id} root={root} />
          ))}
        </div>
      ),
    });
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1520px] px-6 pb-24 pt-6">
        <header className="pb-1">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <div className="kicker">XMO-RUTO / HOME</div>
              <h1 className="mt-2 font-display text-[clamp(40px,5.6vw,72px)] font-semibold leading-[0.95] tracking-[-0.035em] text-[#f4efe6]">
                Your deck.
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-zinc-400">
                Everything you&rsquo;ve recorded, indexed and ready to replay.
              </p>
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
          </div>

          {stats && (
            <div className="mt-5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-y border-line/70 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-400">
              <span>
                <b className="font-semibold text-indigo-300">{formatCount(stats.videos)}</b> videos
              </span>
              <Sep />
              <span>
                <b className="font-semibold text-indigo-300">{formatHours(stats.hours)} h</b>{" "}
                recorded
              </span>
              <Sep />
              <span>
                <b className="font-semibold text-indigo-300">{formatCount(stats.plays)}</b> plays
              </span>
              <Sep />
              <span>
                <b className="font-semibold text-indigo-300">{formatCount(stats.favorites)}</b>{" "}
                starred
              </span>
              <Sep />
              <span>
                <b className="font-semibold text-indigo-300">{formatCount(stats.tags)}</b> tags
              </span>
              <Sep />
              <span className="text-zinc-500">{formatBytes(stats.bytes)} on disk</span>
            </div>
          )}
        </header>

        {scanError && <div className="mt-3 text-xs text-red-400">{scanError}</div>}
        {scanning && scanJob && (
          <div className="mt-3 flex items-center gap-2 font-mono text-[11px] text-indigo-300">
            <Spinner className="h-3.5 w-3.5" />
            <span>
              {scanJob.message || "Scanning…"} ({Math.round(scanJob.progress * 100)}%)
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
            title="Your deck is empty"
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
            {hero && (
              <section className="mt-7">
                <div className="relative overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-surface-1 via-surface-1 to-[#1f1913] p-2.5 sm:p-3">
                  <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                    <div className="min-w-0">
                      <VideoCard
                        video={hero}
                        showCaption={false}
                        selected={selectedIds.has(hero.id)}
                        onToggleSelect={() => toggleSelect(hero.id)}
                      />
                    </div>
                    <div className="flex min-w-0 flex-col justify-between gap-5 px-1 pb-1 pt-2 sm:px-2">
                      <div>
                        <div className="kicker flex items-center gap-2">
                          <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-400" />
                          On deck
                        </div>
                        <h2 className="mt-3 line-clamp-2 font-display text-[clamp(26px,2.6vw,40px)] font-semibold leading-[1.02] tracking-[-0.025em] text-[#f4efe6]">
                          {hero.title}
                        </h2>
                        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-zinc-400">
                          {hero.recordedAt && <span>{formatRecorded(hero.recordedAt)}</span>}
                          {hero.recordedAt && <Sep />}
                          <span>{hero.height ? `${hero.height}p` : "video"}</span>
                          <Sep />
                          <span>{formatDuration(hero.durationMs)}</span>
                          {hero.tags.slice(0, 2).map((tag) => (
                            <span key={tag.id} className="text-indigo-300/80">
                              · {tag.name}
                            </span>
                          ))}
                        </div>
                        <div className="mt-5 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-surface-3">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-indigo-300"
                            style={{ width: `${heroPct}%` }}
                          />
                        </div>
                        <div className="mt-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-zinc-500">
                          Paused at {formatDuration(hero.resumeMs)} · {Math.round(heroPct)}% watched
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <Link
                          to="/videos/$id"
                          params={{ id: String(hero.id) }}
                          className="btn btn-primary btn-md"
                        >
                          <Play className="h-4 w-4 fill-[#1a1208]" /> Resume
                        </Link>
                        <span className="font-mono text-[10.5px] text-zinc-500">
                          {hero.playCount} play{hero.playCount === 1 ? "" : "s"} so far
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {sections.map((section, index) => (
              <HomeSection
                key={section.key}
                index={String(index + 1).padStart(2, "0")}
                title={section.title}
                action={section.action}
              >
                {section.content}
              </HomeSection>
            ))}
          </>
        )}
      </div>

      <BulkBar selectedIds={selectedIds} onClear={() => setSelectedIds(new Set())} />
    </div>
  );
}
