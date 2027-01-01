import { Link, useParams } from "@tanstack/react-router";
import { ArrowLeft, Play, Tv } from "lucide-react";
import { EmptyState, Spinner } from "../components/ui";
import { VideoCard } from "../components/VideoCard";
import { errorMessage } from "../lib/format";
import { useShow } from "../lib/queries";

export function ShowPage() {
  const params = useParams({ strict: false }) as { id?: string };
  const id = params.id ?? "";
  const { data: show, isLoading, isError, error } = useShow(id);

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  if (isError || !show) {
    return (
      <div className="h-full overflow-y-auto">
        <EmptyState
          icon={<Tv className="h-6 w-6" />}
          title="Show not found"
          description={errorMessage(error) || "It may have no videos in the catalog."}
          action={
            <Link to="/shows" className="btn btn-primary btn-md">
              All shows
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-6 pb-16 pt-5">
        <div className="mb-5 flex flex-wrap items-start gap-3">
          <Link
            to="/shows"
            className="btn btn-ghost btn-icon-sm mt-1"
            aria-label="All shows"
            title="All shows"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-medium uppercase tracking-[0.16em] text-zinc-500">
              Show
            </div>
            <h1 className="mt-1 font-display text-[28px] font-semibold leading-tight tracking-[-0.025em] text-[#f4efe6]">
              {show.name}
            </h1>
            <div className="mt-1 text-xs text-zinc-500">
              {show.videos.length} episode{show.videos.length === 1 ? "" : "s"} · {show.rootName}
              {show.folder ? ` · ${show.folder}` : ""}
            </div>
          </div>
          {show.videos.length > 0 && (
            <Link
              to="/videos/$id"
              params={{ id: String(show.videos[0]!.id) }}
              className="btn btn-primary btn-md"
            >
              <Play className="h-4 w-4 fill-white" /> Play first
            </Link>
          )}
        </div>

        {show.videos.length === 0 ? (
          <EmptyState
            icon={<Tv className="h-6 w-6" />}
            title="No episodes found"
            description="This show has no present video files in the catalog."
          />
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {show.videos.map((video) => (
              <VideoCard key={video.id} video={video} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
