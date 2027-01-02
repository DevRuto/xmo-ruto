import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import type { VideoDetail } from "@xmo/shared";
import {
  ArrowLeft,
  FileWarning,
  HardDriveDownload,
  Heart,
  RefreshCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AssignmentEditor } from "../components/AssignmentsEditor";
import { MultiPicker } from "../components/Picker";
import { Player, type PlayerHandle } from "../components/Player";
import {
  Button,
  ConfirmDialog,
  cn,
  EmptyState,
  Input,
  Spinner,
  StarRating,
} from "../components/ui";
import { api, type VideoPatchBody } from "../lib/api";
import {
  errorMessage,
  formatBitrate,
  formatBytes,
  formatDuration,
  formatRecorded,
  formatRelative,
  fromDateTimeLocal,
  resolutionLabel,
  thumbnailUrl,
  toDateTimeLocal,
} from "../lib/format";
import {
  useCollections,
  useInvalidateLibrary,
  useMisakaStatus,
  useSimilar,
  useVideo,
} from "../lib/queries";

function InfoRow({
  label,
  value,
  title,
  wide,
}: {
  label: string;
  value: string;
  title?: string;
  wide?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-3 border-b border-line-soft pb-1 last:border-b-0",
        wide && "col-span-2 flex-col items-stretch gap-0.5",
      )}
    >
      <span className="shrink-0 text-zinc-500">{label}</span>
      <span
        className={cn(
          "min-w-0 text-right text-zinc-200",
          wide ? "break-all text-left font-mono text-[10.5px] leading-relaxed" : "truncate",
        )}
        title={title ?? value}
      >
        {value}
      </span>
    </div>
  );
}

export function VideoPage() {
  const params = useParams({ strict: false }) as { id?: string };
  const id = Number(params.id);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const invalidate = useInvalidateLibrary();

  const videoQuery = useVideo(id);
  const video = videoQuery.data;
  const { data: collections = [] } = useCollections();
  const { data: misakaStatus } = useMisakaStatus();
  const similarQuery = useSimilar(id);

  const playerRef = useRef<PlayerHandle>(null);
  const [title, setTitle] = useState("");
  const [code, setCode] = useState("");
  const [recorded, setRecorded] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [moving, setMoving] = useState(false);
  const [theatre, setTheatre] = useState(false);

  useEffect(() => {
    if (!video) return;
    setTitle(video.title);
    setCode(video.code);
    setRecorded(toDateTimeLocal(video.recordedAt));
    setTheatre(false);
  }, [video?.id]);

  const toggleTheatre = useCallback(() => setTheatre((value) => !value), []);

  useEffect(() => {
    if (!theatre) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.fullscreenElement) setTheatre(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [theatre]);

  const applyVideo = (updated: VideoDetail) => {
    qc.setQueryData(["video", id], updated);
    invalidate();
  };

  const patch = async (key: string, body: VideoPatchBody) => {
    setSaving(key);
    setError(null);
    try {
      const updated = await api.patchVideo(id, body);
      applyVideo(updated);
      return updated;
    } catch (err) {
      setError(errorMessage(err));
      return null;
    } finally {
      setSaving(null);
    }
  };

  if (videoQuery.isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  if (videoQuery.isError || !video) {
    return (
      <div className="h-full overflow-y-auto">
        <EmptyState
          icon={<FileWarning className="h-6 w-6" />}
          title="Video not found"
          description={
            errorMessage(videoQuery.error) || "It may have been removed from the catalog."
          }
          action={
            <Link to="/library" className="btn btn-primary btn-md">
              Back to library
            </Link>
          }
        />
      </div>
    );
  }

  const hasPlayable = video.fileStatus === "present" || video.fileStatus === "mixed";
  const primaryFile = video.files.find((file) => file.isPrimary) ?? video.files[0];
  const similar = similarQuery.data?.items ?? [];

  const saveTitle = () => {
    const trimmed = title.trim();
    if (!trimmed) {
      setTitle(video.title);
      return;
    }
    if (trimmed !== video.title) void patch("title", { title: trimmed });
  };

  const saveRecorded = () => {
    const iso = fromDateTimeLocal(recorded);
    if (iso !== video.recordedAt) void patch("recordedAt", { recordedAt: iso });
  };

  const saveCode = () => {
    const trimmed = code.trim();
    if (trimmed !== video.code) void patch("code", { code: trimmed });
  };

  const reparse = async () => {
    setSaving("reparse");
    setError(null);
    try {
      const updated = await api.reparse(id);
      setTitle(updated.title);
      setCode(updated.code);
      setRecorded(toDateTimeLocal(updated.recordedAt));
      applyVideo(updated);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(null);
    }
  };

  const updateCollections = async (ids: number[]) => {
    setSaving("collections");
    setError(null);
    try {
      const current = new Set(video.collectionIds);
      const next = new Set(ids);
      const requests: Promise<unknown>[] = [];
      for (const collectionId of next) {
        if (!current.has(collectionId)) requests.push(api.addCollectionVideos(collectionId, [id]));
      }
      for (const collectionId of current) {
        if (!next.has(collectionId)) requests.push(api.removeCollectionVideo(collectionId, id));
      }
      await Promise.all(requests);
      void qc.invalidateQueries({ queryKey: ["video", id] });
      void qc.invalidateQueries({ queryKey: ["collections"] });
      void qc.invalidateQueries({ queryKey: ["videos"] });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(null);
    }
  };

  const confirmDelete = async () => {
    setDeleting(true);
    setError(null);
    try {
      await api.deleteVideo(id);
      invalidate();
      void qc.invalidateQueries({ queryKey: ["jobs"] });
      void navigate({ to: "/library" });
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(false);
    }
  };

  const confirmMoveToMisaka = async () => {
    setMoving(true);
    setError(null);
    setNotice(null);
    try {
      const job = await api.moveVideoToMisaka(id);
      setMoveOpen(false);
      setMoving(false);
      setNotice(`Move to Misaka queued (job #${job.id}). Playback stays available while it runs.`);
      void qc.invalidateQueries({ queryKey: ["jobs"] });
    } catch (err) {
      setError(errorMessage(err));
      setMoving(false);
    }
  };

  const collectionOptions = collections.map((collection) => ({
    id: collection.id,
    name: collection.name,
    sub: collection.videoCount !== undefined ? String(collection.videoCount) : undefined,
  }));

  return (
    <div className="h-full overflow-y-auto">
      <div
        className={cn(
          "mx-auto pb-16 pt-5",
          theatre ? "max-w-none px-3 sm:px-4" : "max-w-[1600px] px-6",
        )}
      >
        {!theatre && (
          <div className="mb-5 flex flex-wrap items-start gap-3">
            <Link
              to="/library"
              className="btn btn-ghost btn-icon-sm mt-1"
              aria-label="Back to library"
              title="Back to library"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0 flex-1">
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                onBlur={saveTitle}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                maxLength={300}
                aria-label="Title"
                className="-ml-2 w-full rounded-lg border border-transparent bg-transparent px-2 py-1 font-display text-[27px] font-semibold leading-tight tracking-[-0.025em] text-[#f4efe6] outline-none transition-colors hover:border-line focus:border-indigo-500/70 focus:bg-surface-2"
              />
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-1 text-xs text-zinc-500">
                <span>
                  {video.recordedAt ? formatRecorded(video.recordedAt) : "No recorded date"}
                </span>
                {video.code && (
                  <span className="font-mono text-[11px] text-indigo-300/80">{video.code}</span>
                )}
                {video.onMisaka && (
                  <span className="rounded border border-mint/30 bg-mint/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-mint">
                    Misaka
                  </span>
                )}
                {video.fileStatus === "missing" && (
                  <span className="text-amber-300">File missing</span>
                )}
                {video.fileStatus === "mixed" && (
                  <span className="text-amber-300">Some files missing</span>
                )}
                {video.playCount > 0 && (
                  <span>
                    {video.playCount} play{video.playCount === 1 ? "" : "s"}
                    {video.lastPlayedAt ? ` · last ${formatRelative(video.lastPlayedAt)}` : ""}
                  </span>
                )}
                {saving && (
                  <span className="inline-flex items-center gap-1 text-indigo-300">
                    <Spinner className="h-3 w-3" /> Saving…
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {misakaStatus?.configured && !video.onMisaka && hasPlayable && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setMoveOpen(true)}
                  title="Copy this video to the local Misaka folder and remove the B2 copy"
                >
                  <HardDriveDownload className="h-4 w-4" /> Move to Misaka
                </Button>
              )}
              <Button
                variant="secondary"
                size="icon"
                onClick={() => void patch("favorite", { favorite: !video.favorite })}
                title={video.favorite ? "Remove favorite" : "Favorite"}
                aria-label="Toggle favorite"
              >
                <Heart className={cn("h-4 w-4", video.favorite && "fill-rose-500 text-rose-500")} />
              </Button>
              <div className="rounded-lg border border-line bg-surface-2 px-2 py-1.5">
                <StarRating
                  value={video.rating}
                  onChange={(rating) => void patch("rating", { rating })}
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setDeleteOpen(true)}
                title="Flag for deletion"
                aria-label="Flag for deletion"
              >
                <Trash2 className="h-4 w-4 text-zinc-400 hover:text-red-400" />
              </Button>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-4 flex flex-wrap items-center gap-x-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
            <span>{notice}</span>
            <Link
              to="/misaka"
              className="underline decoration-emerald-400/50 hover:text-emerald-200"
            >
              View progress
            </Link>
          </div>
        )}

        <div
          className={cn("grid grid-cols-1 gap-6", !theatre && "xl:grid-cols-[minmax(0,1fr)_380px]")}
        >
          <div className={cn("min-w-0", !theatre && "space-y-5")}>
            {hasPlayable ? (
              <div
                className={cn(theatre && "mx-auto w-full")}
                style={
                  theatre ? { maxWidth: "min(100%, calc((100vh - 76px) * 16 / 9))" } : undefined
                }
              >
                <Player
                  ref={playerRef}
                  video={video}
                  theatre={theatre}
                  onToggleTheatre={toggleTheatre}
                />
              </div>
            ) : (
              <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-8 text-center">
                <FileWarning className="h-9 w-9 text-amber-300" />
                <div className="text-sm font-medium text-amber-200">The video file is missing</div>
                <p className="max-w-md text-xs leading-relaxed text-zinc-400">
                  It may have been moved, renamed, or the drive is offline. Restore the file and
                  rescan — if the content is identical, tags, markers and collections are kept.
                </p>
              </div>
            )}

            {!theatre && similar.length > 0 && (
              <div className="card p-4">
                <div className="label">More from the same author</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {similar.map((item) => {
                    const thumb = thumbnailUrl(item);
                    return (
                      <Link
                        key={item.id}
                        to="/videos/$id"
                        params={{ id: String(item.id) }}
                        className="row-hover flex items-center gap-3 rounded-lg border border-line bg-surface-2 p-2"
                      >
                        <div className="h-14 w-24 shrink-0 overflow-hidden rounded-md bg-zinc-900">
                          {thumb && (
                            <img
                              src={thumb}
                              alt=""
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="line-clamp-1 text-sm font-medium text-zinc-100">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {formatDuration(item.durationMs)}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {!theatre && (
            <aside className="space-y-4">
              <div className="card space-y-4 p-4">
                <AssignmentEditor
                  label="Tags"
                  kind="tags"
                  items={video.tags}
                  onChange={(ids) => patch("tags", { tagIds: ids })}
                />
                <AssignmentEditor
                  label="Creators"
                  kind="creators"
                  items={video.creators}
                  onChange={(ids) => patch("creators", { creatorIds: ids })}
                />
                <div>
                  <div className="label">Collections</div>
                  {saving === "collections" && (
                    <div className="mb-1 text-[11px] text-indigo-300">Saving…</div>
                  )}
                  <MultiPicker
                    options={collectionOptions}
                    selected={video.collectionIds}
                    onChange={(ids) => void updateCollections(ids)}
                    placeholder="Not in any collection"
                    emptyText="No collections yet — create one on the Collections page"
                  />
                </div>
              </div>

              <div className="card space-y-3 p-4">
                <div>
                  <div className="label">Studio code</div>
                  <Input
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    onBlur={saveCode}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") event.currentTarget.blur();
                    }}
                    placeholder="—"
                    maxLength={120}
                  />
                </div>
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="label">Recorded</div>
                    <Input
                      type="datetime-local"
                      value={recorded}
                      onChange={(event) => setRecorded(event.target.value)}
                      onBlur={saveRecorded}
                    />
                  </div>
                  <Button
                    variant="secondary"
                    onClick={() => void reparse()}
                    disabled={saving === "reparse"}
                    title="Re-derive title, studio code and recorded date from the filename"
                  >
                    {saving === "reparse" ? <Spinner /> : <Sparkles className="h-4 w-4" />}
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs">
                  <InfoRow label="Duration" value={formatDuration(video.durationMs)} />
                  <InfoRow label="Resolution" value={resolutionLabel(video) || "—"} />
                  <InfoRow
                    label="Video"
                    value={video.videoCodec ? video.videoCodec.toUpperCase() : "—"}
                  />
                  <InfoRow
                    label="Audio"
                    value={video.audioCodec ? video.audioCodec.toUpperCase() : "—"}
                  />
                  <InfoRow label="Container" value={video.container ?? "—"} />
                  <InfoRow label="Bitrate" value={formatBitrate(video.bitRate)} />
                  <InfoRow
                    label="Size"
                    value={formatBytes(primaryFile?.sizeBytes ?? video.sizeBytes)}
                  />
                  <InfoRow label="FPS" value={video.fps ? String(video.fps) : "—"} />
                  <InfoRow
                    label="Status"
                    value={
                      video.fileStatus === "present"
                        ? "Present"
                        : video.fileStatus === "missing"
                          ? "Missing"
                          : video.fileStatus === "mixed"
                            ? "Partially missing"
                            : "Unknown"
                    }
                  />
                  <InfoRow label="Added" value={formatRelative(video.createdAt)} />
                  {primaryFile && <InfoRow label="Path" value={primaryFile.path} wide />}
                  {primaryFile?.quickHash && (
                    <InfoRow
                      label="Quick hash"
                      value={`${primaryFile.quickHash.slice(0, 16)}…`}
                      title={primaryFile.quickHash}
                      wide
                    />
                  )}
                  {video.phash && <InfoRow label="Visual hash" value={video.phash} wide />}
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-zinc-500">
                    {video.files.length} file{video.files.length === 1 ? "" : "s"}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      void invalidate();
                      void qc.invalidateQueries({ queryKey: ["video", id] });
                    }}
                    title="Refresh details"
                  >
                    <RefreshCcw className="h-3.5 w-3.5" /> Refresh
                  </Button>
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Flag for deletion"
        message={`Flag “${video.title}” for deletion? It is hidden from the library but its file stays where it is. You can restore it or permanently delete it later.`}
        confirmLabel="Flag for deletion"
        danger
        busy={deleting}
        onConfirm={() => void confirmDelete()}
      />

      <ConfirmDialog
        open={moveOpen}
        onClose={() => setMoveOpen(false)}
        title="Move to Misaka"
        message={`Copy “${video.title}” to the local Misaka folder? The library will point to the new file, playback stays the same, and the B2 copy is deleted after the move completes.`}
        confirmLabel="Move to Misaka"
        busy={moving}
        onConfirm={() => void confirmMoveToMisaka()}
      />
    </div>
  );
}
