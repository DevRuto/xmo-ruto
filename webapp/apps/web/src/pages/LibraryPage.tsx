import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
  countActiveFilters,
  decodeVideoFilter,
  defaultVideoFilter,
  encodeVideoFilter,
  filterKey,
  hasActiveFilters,
  SORT_FIELDS,
  SORT_LABELS,
  type SortField,
  type VideoFilter,
} from "@xmo/shared";
import {
  ArrowDown,
  ArrowUp,
  FolderOpen,
  ListChecks,
  RefreshCw,
  Search,
  SearchX,
  Settings2,
  Shuffle,
  SlidersHorizontal,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BulkBar } from "../components/BulkBar";
import { FilterPanel } from "../components/FilterPanel";
import { SavedFilters } from "../components/SavedFilters";
import { UploadDialog } from "../components/UploadDialog";
import { Button, cn, EmptyState, Select, Spinner } from "../components/ui";
import { VideoGrid } from "../components/VideoGrid";
import { api } from "../lib/api";
import { useEventsState } from "../lib/events";
import { errorMessage } from "../lib/format";
import { useHealth, useRoots, useVideos } from "../lib/queries";

export function LibraryPage() {
  const search = useSearch({ strict: false }) as Record<string, string>;
  const filter = useMemo(() => decodeVideoFilter(search), [search]);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { activeJobs } = useEventsState();

  const [showFilters, setShowFilters] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [searchText, setSearchText] = useState(filter.q ?? "");
  const [scanError, setScanError] = useState<string | null>(null);
  const [startingScan, setStartingScan] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const filterRef = useRef(filter);
  filterRef.current = filter;

  const videosQuery = useVideos(filter);
  const { data: roots = [] } = useRoots();
  const { data: health } = useHealth();

  const videos = useMemo(
    () => videosQuery.data?.pages.flatMap((page) => page.videos) ?? [],
    [videosQuery.data],
  );
  const total = videosQuery.data?.pages[0]?.total ?? 0;
  const activeFilterCount = countActiveFilters(filter);
  const ffmpegMissing = health ? !health.ffmpeg.available : false;

  const setFilter = (next: VideoFilter) => {
    void navigate({ to: "/library", search: encodeVideoFilter(next) });
  };

  const updateFilter = (patch: Partial<VideoFilter>) => {
    setFilter({ ...filterRef.current, ...patch, offset: 0 });
  };

  // Open the filter panel automatically when arriving with filters (e.g. from a tag page).
  useEffect(() => {
    if (activeFilterCountFor(filter) > 0) setShowFilters(true);
  }, []);

  // Keep the search box in sync with URL changes (saved filters, back/forward).
  useEffect(() => {
    setSearchText(filter.q ?? "");
  }, [filter.q]);

  // Debounced search text -> URL query.
  useEffect(() => {
    const trimmed = searchText.trim();
    const currentQ = filterRef.current.q ?? "";
    if (trimmed === currentQ) return;
    const timer = window.setTimeout(() => {
      setFilter({ ...filterRef.current, q: trimmed || undefined, offset: 0 });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [filterKey(filter)]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        event.key === "/" &&
        target &&
        target.tagName !== "INPUT" &&
        target.tagName !== "TEXTAREA" &&
        target.tagName !== "SELECT" &&
        !target.isContentEditable
      ) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const startScan = async () => {
    if (startingScan) return;
    setStartingScan(true);
    setScanError(null);
    try {
      await api.scan();
      void qc.invalidateQueries({ queryKey: ["jobs"] });
    } catch (err) {
      setScanError(errorMessage(err));
    } finally {
      setStartingScan(false);
    }
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectionMode = () => {
    setSelectionMode((prev) => {
      if (prev) setSelectedIds(new Set());
      return !prev;
    });
  };

  const clearAllFilters = () => {
    setFilter({ ...defaultVideoFilter });
    setShowFilters(false);
  };

  const shuffleLibrary = () => {
    const current = filterRef.current;
    const next = { ...current, sort: "random" as SortField, offset: 0 };
    if (current.sort === "random") {
      setSelectedIds(new Set());
      void qc.resetQueries({ queryKey: ["videos", filterKey(next)] });
    } else {
      setFilter(next);
    }
  };

  const scanJob = activeJobs.find((job) => job.type === "scan") ?? null;
  const scanning = scanJob !== null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-3 px-6 pb-3 pt-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-1">
            <h1 className="font-display text-[28px] font-semibold leading-none tracking-[-0.025em] text-[#f4efe6]">
              Library
            </h1>
            <div className="h-4 text-xs text-zinc-500">
              {videosQuery.isLoading
                ? "Loading…"
                : `${total} video${total === 1 ? "" : "s"}${
                    hasActiveFilters(filter) || filter.q ? " matching" : ""
                  }`}
              {videosQuery.isFetching && !videosQuery.isLoading && !videosQuery.isFetchingNextPage
                ? " · updating…"
                : ""}
            </div>
          </div>

          <span className="flex-1" />

          <div className="relative w-full max-w-sm sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              ref={searchInputRef}
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setSearchText("");
              }}
              placeholder="Search titles & descriptions…  /"
              aria-label="Search videos"
              className="input h-9 pl-9 pr-8"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-500 transition-colors hover:text-zinc-200"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <Select
            value={filter.sort}
            onChange={(event) => updateFilter({ sort: event.target.value as SortField })}
            className="h-9 w-36"
            aria-label="Sort by"
          >
            {SORT_FIELDS.map((field) => (
              <option key={field} value={field}>
                {SORT_LABELS[field]}
              </option>
            ))}
          </Select>

          <Button
            variant={filter.sort === "random" ? "primary" : "secondary"}
            onClick={shuffleLibrary}
            title={
              filter.sort === "random"
                ? "Reshuffle in random order"
                : "Shuffle the library in random order"
            }
            aria-pressed={filter.sort === "random"}
          >
            <Shuffle
              className={cn(
                "h-4 w-4",
                filter.sort === "random" && videosQuery.isFetching && "animate-spin",
              )}
            />
            Shuffle
          </Button>

          <Button
            variant="secondary"
            size="icon"
            onClick={() => updateFilter({ order: filter.order === "asc" ? "desc" : "asc" })}
            title={
              filter.order === "asc"
                ? "Ascending — click for descending"
                : "Descending — click for ascending"
            }
            aria-label="Toggle sort order"
          >
            {filter.order === "asc" ? (
              <ArrowUp className="h-4 w-4" />
            ) : (
              <ArrowDown className="h-4 w-4" />
            )}
          </Button>

          <Button
            variant={showFilters || activeFilterCount > 0 ? "primary" : "secondary"}
            onClick={() => setShowFilters((value) => !value)}
            aria-expanded={showFilters}
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filters
            {activeFilterCount > 0 && (
              <span className="rounded bg-black/25 px-1.5 text-[11px]">{activeFilterCount}</span>
            )}
          </Button>

          {activeFilterCount > 0 && (
            <Button
              variant="ghost"
              size="icon"
              onClick={clearAllFilters}
              title="Clear all filters"
              aria-label="Clear all filters"
            >
              <X className="h-4 w-4" />
            </Button>
          )}

          <Button
            variant={selectionMode ? "primary" : "secondary"}
            onClick={toggleSelectionMode}
            title="Select multiple videos"
          >
            <ListChecks className="h-4 w-4" />
            {selectionMode ? "Done" : "Select"}
          </Button>

          <Button
            variant="secondary"
            onClick={() => setUploadOpen(true)}
            title="Upload videos to the server"
          >
            <Upload className="h-4 w-4" />
            Upload
          </Button>

          <Button
            variant="secondary"
            size="icon"
            onClick={() => void startScan()}
            disabled={startingScan || ffmpegMissing}
            title={
              ffmpegMissing
                ? "FFmpeg is not available — check Settings"
                : "Scan library folders for new or changed videos"
            }
            aria-label="Scan library"
          >
            {startingScan ? (
              <Spinner />
            ) : (
              <RefreshCw className={cn("h-4 w-4", scanning && "animate-spin")} />
            )}
          </Button>
        </div>

        {scanning && scanJob && (
          <div className="flex items-center gap-2 text-xs text-indigo-300">
            <Spinner className="h-3.5 w-3.5" />
            <span>
              {scanJob.message || "Scanning…"} ({Math.round(scanJob.progress * 100)}%)
            </span>
          </div>
        )}
        {scanError && <div className="text-xs text-red-400">{scanError}</div>}
        {ffmpegMissing && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
            FFmpeg was not found. Scanning, thumbnails, scrub previews and playback need it — see
            Settings for details.
          </div>
        )}

        <SavedFilters
          filter={filter}
          onApply={(next) => {
            setSelectedIds(new Set());
            setFilter(next);
          }}
        />
      </div>

      {showFilters && <FilterPanel filter={filter} update={updateFilter} />}

      <div className="flex min-h-0 flex-1 flex-col">
        {videosQuery.isLoading ? (
          <div className="flex flex-1 items-center justify-center">
            <Spinner className="h-6 w-6" />
          </div>
        ) : videosQuery.isError ? (
          <EmptyState
            icon={<SearchX className="h-6 w-6" />}
            title="Could not load the library"
            description={errorMessage(videosQuery.error)}
            action={
              <Button variant="primary" onClick={() => void videosQuery.refetch()}>
                Try again
              </Button>
            }
          />
        ) : total === 0 ? (
          filter.q || activeFilterCount > 0 ? (
            <EmptyState
              icon={<Search className="h-6 w-6" />}
              title="No videos match these filters"
              description="Try removing a filter, or clearing the search."
              action={
                <Button variant="primary" onClick={clearAllFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : roots.length === 0 ? (
            <EmptyState
              icon={<FolderOpen className="h-6 w-6" />}
              title="Set up your video library"
              description="Add a folder of videos in Settings and run a scan. Files are never copied or moved — xmo-ruto only indexes them."
              action={
                <>
                  <Link to="/settings" className="btn btn-primary btn-md">
                    <Settings2 className="h-4 w-4" /> Open settings
                  </Link>
                  <Button variant="secondary" onClick={() => setUploadOpen(true)}>
                    <Upload className="h-4 w-4" /> Upload videos
                  </Button>
                </>
              }
            />
          ) : (
            <EmptyState
              icon={<RefreshCw className="h-6 w-6" />}
              title="No videos indexed yet"
              description="Your library folders are set up, but no videos have been indexed. Run a scan to pick up new files."
              action={
                <Button variant="primary" onClick={() => void startScan()} disabled={startingScan}>
                  {startingScan ? <Spinner /> : <RefreshCw className="h-4 w-4" />}
                  Scan now
                </Button>
              }
            />
          )
        ) : (
          <VideoGrid
            videos={videos}
            hasNextPage={Boolean(videosQuery.hasNextPage)}
            fetchNextPage={() => void videosQuery.fetchNextPage()}
            isFetchingNextPage={videosQuery.isFetchingNextPage}
            selectionMode={selectionMode}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            resetKey={filterKey(filter)}
          />
        )}
      </div>

      <BulkBar
        selectedIds={selectedIds}
        onClear={() => {
          setSelectedIds(new Set());
        }}
      />

      <UploadDialog open={uploadOpen} onClose={() => setUploadOpen(false)} />
    </div>
  );
}

function activeFilterCountFor(filter: VideoFilter): number {
  let count = countActiveFilters(filter);
  if (filter.sort !== "added") count++;
  if (filter.order !== "desc") count++;
  return count;
}
