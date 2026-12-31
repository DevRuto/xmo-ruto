import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { ArrowDown, ArrowLeft, ArrowUp, ListVideo, Pencil, Play, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  Spinner,
  Textarea,
} from "../components/ui";
import { api } from "../lib/api";
import { errorMessage, formatDuration, formatRecorded, thumbnailUrl } from "../lib/format";
import { useCollection, useInvalidateLibrary } from "../lib/queries";

export function CollectionPage() {
  const params = useParams({ strict: false }) as { id?: string };
  const id = Number(params.id);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const invalidate = useInvalidateLibrary();
  const { data: collection, isLoading, isError, error } = useCollection(id);

  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const dragIndex = useRef<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  useEffect(() => {
    if (!collection) return;
    setName(collection.name);
    setDescription(collection.description);
  }, [collection?.id]);

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  if (isError || !collection) {
    return (
      <div className="h-full overflow-y-auto">
        <EmptyState
          icon={<ListVideo className="h-6 w-6" />}
          title="Collection not found"
          description={errorMessage(error) || "It may have been deleted."}
          action={
            <Link to="/collections" className="btn btn-primary btn-md">
              All collections
            </Link>
          }
        />
      </div>
    );
  }

  const videos = collection.videos;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["collection", id] });
    void qc.invalidateQueries({ queryKey: ["collections"] });
    void qc.invalidateQueries({ queryKey: ["videos"] });
  };

  const saveOrder = async (videoIds: number[]) => {
    setActionError(null);
    setBusy(true);
    try {
      await api.reorderCollection(id, videoIds);
      refresh();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const move = async (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= videos.length) return;
    const ids = videos.map((video) => video.id);
    const a = ids[index]!;
    const b = ids[target]!;
    ids[index] = b;
    ids[target] = a;
    await saveOrder(ids);
  };

  const moveTo = async (from: number, to: number) => {
    if (from === to) return;
    const ids = videos.map((video) => video.id);
    const [moved] = ids.splice(from, 1);
    if (moved === undefined) return;
    ids.splice(to, 0, moved);
    await saveOrder(ids);
  };

  const removeVideo = async (videoId: number) => {
    setActionError(null);
    setBusy(true);
    try {
      await api.removeCollectionVideo(id, videoId);
      refresh();
      invalidate();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const saveMeta = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError("Name is required");
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await api.patchCollection(id, { name: trimmed, description: description.trim() });
      refresh();
      setEditOpen(false);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    setBusy(true);
    try {
      await api.deleteCollection(id);
      invalidate();
      void navigate({ to: "/collections" });
    } catch (err) {
      setActionError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-6 pb-16 pt-5">
        <div className="mb-5 flex flex-wrap items-start gap-3">
          <Link
            to="/collections"
            className="btn btn-ghost btn-icon-sm mt-1"
            aria-label="All collections"
            title="All collections"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-[26px] font-semibold leading-none tracking-[-0.025em] text-[#f4efe6]">
              {collection.name}
            </h1>
            <div className="mt-0.5 text-xs text-zinc-500">
              {videos.length} video{videos.length === 1 ? "" : "s"}
              {collection.description ? ` · ${collection.description}` : ""}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {videos.length > 0 && (
              <Link
                to="/videos/$id"
                params={{ id: String(videos[0]!.id) }}
                className="btn btn-primary btn-md"
              >
                <Play className="h-4 w-4 fill-white" /> Play all
              </Link>
            )}
            <Button
              variant="secondary"
              size="icon"
              onClick={() => {
                setFormError(null);
                setEditOpen(true);
              }}
              title="Edit collection"
              aria-label="Edit collection"
            >
              <Pencil className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setDeleteOpen(true)}
              title="Delete collection"
              aria-label="Delete collection"
            >
              <Trash2 className="h-4 w-4 text-zinc-400 hover:text-red-400" />
            </Button>
          </div>
        </div>

        {actionError && (
          <div className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {actionError}
          </div>
        )}

        {videos.length === 0 ? (
          <EmptyState
            icon={<ListVideo className="h-6 w-6" />}
            title="This collection is empty"
            description="Add videos from a video page or select several in the library and use “Collection” in the bulk bar."
            action={
              <Link to="/library" className="btn btn-primary btn-md">
                Go to library
              </Link>
            }
          />
        ) : (
          <div className="card overflow-hidden">
            {videos.map((video, index) => {
              const thumb = thumbnailUrl(video);
              return (
                <div
                  key={video.id}
                  draggable
                  onDragStart={(event) => {
                    dragIndex.current = index;
                    event.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (dragOver !== index) setDragOver(index);
                  }}
                  onDragLeave={() => {
                    if (dragOver === index) setDragOver(null);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragOver(null);
                    const from = dragIndex.current;
                    dragIndex.current = null;
                    if (from !== null && from !== index) void moveTo(from, index);
                  }}
                  onDragEnd={() => {
                    dragIndex.current = null;
                    setDragOver(null);
                  }}
                  className={
                    "flex items-center gap-3 border-b border-line-soft px-3 py-2 last:border-b-0 " +
                    (dragOver === index ? "bg-indigo-500/10" : "row-hover")
                  }
                >
                  <span className="w-5 shrink-0 text-right text-xs tabular-nums text-zinc-500">
                    {index + 1}
                  </span>
                  <Link
                    to="/videos/$id"
                    params={{ id: String(video.id) }}
                    className="h-12 w-20 shrink-0 overflow-hidden rounded-md bg-zinc-900"
                  >
                    {thumb && (
                      <img
                        src={thumb}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link
                      to="/videos/$id"
                      params={{ id: String(video.id) }}
                      className="line-clamp-1 text-sm font-medium text-zinc-100 hover:text-indigo-300"
                    >
                      {video.title}
                    </Link>
                    <div className="text-[11px] text-zinc-500">
                      {formatDuration(video.durationMs)}
                      {video.recordedAt ? ` · ${formatRecorded(video.recordedAt)}` : ""}
                      {video.fileStatus === "missing" ? " · file missing" : ""}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={busy || index === 0}
                      onClick={() => void move(index, -1)}
                      title="Move up"
                      aria-label="Move up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={busy || index === videos.length - 1}
                      onClick={() => void move(index, 1)}
                      title="Move down"
                      aria-label="Move down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={busy}
                      onClick={() => void removeVideo(video.id)}
                      title="Remove from collection"
                      aria-label="Remove from collection"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-zinc-500 hover:text-red-400" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit collection">
        <div className="space-y-3">
          <div>
            <span className="label">Name</span>
            <Input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
            />
          </div>
          <div>
            <span className="label">Description (optional)</span>
            <Textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
              maxLength={4000}
            />
          </div>
          {formError && <div className="text-sm text-red-400">{formError}</div>}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setEditOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void saveMeta()} disabled={!name.trim() || busy}>
            {busy && <Spinner />}
            Save changes
          </Button>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete collection"
        message={
          <>
            Delete the collection <strong className="text-zinc-200">{collection.name}</strong>? The
            videos themselves are not affected.
          </>
        }
        confirmLabel="Delete collection"
        danger
        busy={busy}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
