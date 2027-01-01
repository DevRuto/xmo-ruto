import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { type CreatorDto, defaultVideoFilter } from "@xmo/shared";
import {
  ArrowLeft,
  HardDriveDownload,
  ImagePlus,
  Pencil,
  Play,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  ConfirmDialog,
  cn,
  EmptyState,
  Input,
  Modal,
  Spinner,
  StarRating,
  Textarea,
} from "../components/ui";
import { VideoCard } from "../components/VideoCard";
import { api } from "../lib/api";
import { creatorImageUrl, errorMessage } from "../lib/format";
import { useCreators, useInvalidateLibrary, useMisakaStatus, useVideos } from "../lib/queries";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function CreatorPage() {
  const params = useParams({ strict: false }) as { id?: string };
  const id = Number(params.id);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const invalidate = useInvalidateLibrary();
  const { data: creators = [], isLoading } = useCreators();
  const creator = creators.find((item) => item.id === id);
  const { data: misakaStatus } = useMisakaStatus();
  const filter = useMemo(() => ({ ...defaultVideoFilter, creators: [id] }), [id]);
  const videosQuery = useVideos(filter);
  const videos = useMemo(
    () => videosQuery.data?.pages.flatMap((page) => page.videos) ?? [],
    [videosQuery.data],
  );
  const total = videosQuery.data?.pages[0]?.total ?? 0;
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  if (!creator) {
    return (
      <div className="h-full overflow-y-auto">
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="Creator not found"
          description="It may have been removed from the catalog."
          action={
            <Link to="/creators" className="btn btn-primary btn-md">
              All creators
            </Link>
          }
        />
      </div>
    );
  }

  const image = creatorImageUrl(creator);
  const count = creator.videoCount ?? total;
  const onMisakaCount = videos.filter((video) => video.onMisaka).length;
  const allOnMisaka =
    videos.length > 0 && videos.length >= count && onMisakaCount === videos.length;

  const rateCreator = async (rating: number) => {
    setActionError(null);
    try {
      await api.patchCreator(creator.id, { rating });
      void qc.invalidateQueries({ queryKey: ["creators"] });
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const confirmDelete = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await api.deleteCreator(creator.id);
      invalidate();
      void qc.invalidateQueries({ queryKey: ["jobs"] });
      void navigate({ to: "/creators" });
    } catch (err) {
      setActionError(errorMessage(err));
      setBusy(false);
    }
  };

  const confirmMoveToMisaka = async () => {
    setMoving(true);
    setActionError(null);
    setNotice(null);
    try {
      const job = await api.moveCreatorToMisaka(creator.id);
      setMoveOpen(false);
      setMoving(false);
      setNotice(`Move to Misaka queued (job #${job.id}). Playback stays available while it runs.`);
      void qc.invalidateQueries({ queryKey: ["jobs"] });
    } catch (err) {
      setActionError(errorMessage(err));
      setMoving(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-6 pb-16 pt-5">
        <div className="mb-5 flex items-start gap-3">
          <Link
            to="/creators"
            className="btn btn-ghost btn-icon-sm mt-1"
            aria-label="All creators"
            title="All creators"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="flex flex-1 flex-col gap-4 sm:flex-row">
            <div className="aspect-[4/5] w-32 shrink-0 overflow-hidden rounded-xl border border-line bg-[#08070a] sm:w-40">
              {image ? (
                <img src={image} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-surface-2 to-[#08070a]">
                  <span className="font-display text-4xl font-semibold tracking-tight text-zinc-600">
                    {initials(creator.name)}
                  </span>
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium uppercase tracking-[0.16em] text-zinc-500">
                Creator
              </div>
              <h1 className="mt-1 font-display text-[28px] font-semibold leading-tight tracking-[-0.025em] text-[#f4efe6]">
                {creator.name}
              </h1>
              <div className="-ml-1 mt-1">
                <StarRating
                  value={creator.rating}
                  onChange={(rating) => void rateCreator(rating)}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                <span>
                  {count} video{count === 1 ? "" : "s"}
                </span>
                {onMisakaCount > 0 && (
                  <span className="rounded border border-mint/30 bg-mint/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-mint">
                    {onMisakaCount} on Misaka
                  </span>
                )}
              </div>
              {creator.description && <CreatorDescription text={creator.description} />}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {videos.length > 0 && (
                  <Link
                    to="/videos/$id"
                    params={{ id: String(videos[0]!.id) }}
                    className="btn btn-primary btn-md"
                  >
                    <Play className="h-4 w-4 fill-white" /> Play first
                  </Link>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setEditOpen(true)}
                  title="Edit creator"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </Button>
                {misakaStatus?.configured && count > 0 && !allOnMisaka && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setMoveOpen(true)}
                    title="Copy this creator's videos to the local Misaka folder and remove the B2 copies"
                  >
                    <HardDriveDownload className="h-3.5 w-3.5" /> Move to Misaka
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDeleteOpen(true)}
                  title="Delete creator"
                >
                  <Trash2 className="h-3.5 w-3.5 text-zinc-400 hover:text-red-400" /> Delete
                </Button>
              </div>
            </div>
          </div>
        </div>

        {actionError && (
          <div className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {actionError}
          </div>
        )}
        {notice && (
          <div className="mb-3 flex flex-wrap items-center gap-x-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
            <span>{notice}</span>
            <Link
              to="/misaka"
              className="underline decoration-emerald-400/50 hover:text-emerald-200"
            >
              View progress
            </Link>
          </div>
        )}

        {videosQuery.isLoading ? (
          <div className="flex justify-center py-16">
            <Spinner className="h-6 w-6" />
          </div>
        ) : videos.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No videos for this creator"
            description="Assign videos to this creator from a video page."
            action={
              <Link to="/library" className="btn btn-primary btn-md">
                Go to library
              </Link>
            }
          />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {videos.map((video) => (
                <VideoCard key={video.id} video={video} />
              ))}
            </div>
            {videosQuery.hasNextPage && (
              <div className="mt-5 flex justify-center">
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => void videosQuery.fetchNextPage()}
                  disabled={videosQuery.isFetchingNextPage}
                >
                  {videosQuery.isFetchingNextPage && <Spinner />}
                  Load more
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      {editOpen && <CreatorEditModal creator={creator} onClose={() => setEditOpen(false)} />}

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete creator"
        message={
          <>
            Delete the creator <strong className="text-zinc-200">{creator.name}</strong>? Videos
            keep their other metadata.
          </>
        }
        confirmLabel="Delete creator"
        danger
        busy={busy}
        onConfirm={() => void confirmDelete()}
      />

      <ConfirmDialog
        open={moveOpen}
        onClose={() => setMoveOpen(false)}
        title="Move to Misaka"
        message={`Copy all videos by “${creator.name}” to the local Misaka folder? The library will point to the new files, playback stays the same, and the B2 copies are deleted after each move completes.`}
        confirmLabel="Move to Misaka"
        busy={moving}
        onConfirm={() => void confirmMoveToMisaka()}
      />
    </div>
  );
}

function CreatorDescription({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || expanded) return;
    const check = () => setCanExpand(element.scrollHeight > element.clientHeight + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, expanded]);

  return (
    <div className="mt-3 max-w-2xl">
      <p
        ref={ref}
        className={cn("text-sm leading-relaxed text-zinc-400", !expanded && "line-clamp-3")}
      >
        {text}
      </p>
      {canExpand && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="mt-1 text-xs font-medium text-indigo-300 transition-colors hover:text-indigo-200"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

function CreatorEditModal({ creator, onClose }: { creator: CreatorDto; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(creator.name);
  const [description, setDescription] = useState(creator.description);
  const [rating, setRating] = useState(creator.rating);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  const clearPreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setImagePreview(null);
  };

  const handleImageFile = (file: File | null) => {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) {
      setError("Use a JPEG, PNG, WebP or GIF image");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("Image is too large (max 5 MB)");
      return;
    }
    setError(null);
    clearPreview();
    const url = URL.createObjectURL(file);
    previewUrlRef.current = url;
    setImagePreview(url);
    setImageFile(file);
    setRemoveImage(false);
  };

  const preview = imagePreview ?? (!removeImage ? creatorImageUrl(creator) : null);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Name is required");
      return;
    }
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.patchCreator(creator.id, {
        name: trimmed,
        description: description.trim(),
        rating,
      });
      if (imageFile) {
        await api.uploadCreatorImage(creator.id, imageFile, imageFile.name);
      } else if (removeImage && creator.imageKey) {
        await api.deleteCreatorImage(creator.id);
      }
      void qc.invalidateQueries({ queryKey: ["creators"] });
      void qc.invalidateQueries({ queryKey: ["videos"] });
      void qc.invalidateQueries({ queryKey: ["video"] });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Edit creator">
      <div className="space-y-4">
        <div>
          <span className="label">Portrait</span>
          <div className="flex items-center gap-3">
            <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-line bg-[#08070a]">
              {preview ? (
                <img src={preview} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-surface-2 to-[#08070a]">
                  <Users className="h-7 w-7 text-zinc-700" />
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
              >
                <ImagePlus className="h-3.5 w-3.5" />
                {preview ? "Replace image" : "Add image"}
              </Button>
              {preview && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    clearPreview();
                    setImageFile(null);
                    setRemoveImage(Boolean(creator.imageKey));
                  }}
                  disabled={busy}
                >
                  <X className="h-3.5 w-3.5" /> Remove
                </Button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept={IMAGE_TYPES.join(",")}
                className="hidden"
                onChange={(event) => {
                  handleImageFile(event.target.files?.[0] ?? null);
                  event.target.value = "";
                }}
              />
              <div className="w-full text-[11px] text-zinc-500">
                JPEG, PNG, WebP or GIF up to 5 MB.
              </div>
            </div>
          </div>
        </div>
        <div>
          <span className="label">Name</span>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={120}
            placeholder="Person, channel or group"
          />
        </div>
        <div>
          <span className="label">Rating</span>
          <StarRating value={rating} onChange={setRating} />
        </div>
        <div>
          <span className="label">Description (optional)</span>
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            maxLength={2000}
          />
        </div>
        {error && <div className="text-sm text-red-400">{error}</div>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="primary" onClick={() => void submit()} disabled={!name.trim() || busy}>
          {busy && <Spinner />}
          Save changes
        </Button>
      </div>
    </Modal>
  );
}
