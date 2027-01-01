import { Link } from "@tanstack/react-router";
import type { ShowDto } from "@xmo/shared";
import { AlertTriangle, Search, Tv } from "lucide-react";
import { useMemo, useState } from "react";
import { EmptyState, Spinner } from "../components/ui";
import { errorMessage } from "../lib/format";
import { useShows } from "../lib/queries";

function showCoverUrl(show: ShowDto): string | null {
  if (show.coverVideoId === null || !show.coverThumbKey) return null;
  return `/api/media/thumbs/${show.coverVideoId}?v=${encodeURIComponent(show.coverThumbKey)}`;
}

export function ShowsPage() {
  const { data: shows = [], isLoading, isError, error } = useShows();
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return shows;
    return shows.filter(
      (show) =>
        show.name.toLowerCase().includes(needle) ||
        show.folder.toLowerCase().includes(needle) ||
        show.rootName.toLowerCase().includes(needle),
    );
  }, [shows, query]);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-6 pb-16 pt-5">
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <div className="mr-1">
            <h1 className="font-display text-[26px] font-semibold leading-none tracking-[-0.025em] text-[#f4efe6]">
              Shows
            </h1>
            <div className="text-xs text-zinc-500">
              {shows.length} show{shows.length === 1 ? "" : "s"} from the Hentai folder
            </div>
          </div>
          <span className="flex-1" />
          <div className="relative w-full max-w-xs sm:w-60">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter shows…"
              className="input h-9 pl-9"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Spinner className="h-6 w-6" />
          </div>
        ) : isError ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Could not load shows: {errorMessage(error)}</span>
          </div>
        ) : shows.length === 0 ? (
          <EmptyState
            icon={<Tv className="h-6 w-6" />}
            title="No shows yet"
            description="Videos inside a folder named Hentai are grouped into shows by their show folder and ordered by episode number."
          />
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-zinc-500">
            No shows match “{query.trim()}”.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filtered.map((show) => {
              const cover = showCoverUrl(show);
              return (
                <Link
                  key={show.id}
                  to="/shows/$id"
                  params={{ id: show.id }}
                  className="group card overflow-hidden transition-colors hover:border-indigo-500/50"
                >
                  <div className="relative aspect-video overflow-hidden border-b border-line-soft bg-[#08070a]">
                    {cover ? (
                      <img
                        src={cover}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-surface-2 to-[#08070a]">
                        <Tv className="h-8 w-8 text-zinc-700" />
                      </div>
                    )}
                    <span className="absolute left-2 top-2 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-zinc-300">
                      {show.videoCount} episode{show.videoCount === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className="p-3">
                    <div className="line-clamp-1 text-sm font-medium text-zinc-100 transition-colors group-hover:text-indigo-300">
                      {show.name}
                    </div>
                    <div className="mt-1 truncate font-mono text-[10.5px] text-zinc-500">
                      {show.rootName}
                      {show.folder ? ` · ${show.folder}` : ""}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
