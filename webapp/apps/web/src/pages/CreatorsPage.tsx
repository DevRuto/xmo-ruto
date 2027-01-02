import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { CreatorDto } from "@xmo/shared";
import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  Select,
  Spinner,
  StarRating,
  Textarea,
} from "../components/ui";
import { api } from "../lib/api";
import { creatorImageUrl, errorMessage, formatBytes } from "../lib/format";
import { useCreators } from "../lib/queries";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

type CreatorSort = "name" | "added" | "count" | "rating" | "size";
const CREATOR_SORT_LABELS: Record<CreatorSort, string> = {
  name: "Alphabet",
  added: "Date added",
  count: "Video count",
  rating: "Rating",
  size: "Total size",
};
const DEFAULT_ORDER: Record<CreatorSort, "asc" | "desc"> = {
  name: "asc",
  added: "desc",
  count: "desc",
  rating: "desc",
  size: "desc",
};

type RatingFilter = "any" | "unrated" | "1" | "2" | "3" | "4" | "5";
const RATING_FILTER_LABELS: Record<RatingFilter, string> = {
  any: "Any rating",
  unrated: "Unrated",
  "1": "1+ stars",
  "2": "2+ stars",
  "3": "3+ stars",
  "4": "4+ stars",
  "5": "5 stars",
};

function matchesRating(rating: number, filter: RatingFilter): boolean {
  if (filter === "any") return true;
  if (filter === "unrated") return rating === 0;
  return rating >= Number(filter);
}

function compareCreators(a: CreatorDto, b: CreatorDto, sort: CreatorSort): number {
  if (sort === "name") {
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id;
  }
  if (sort === "added") {
    return a.createdAt.localeCompare(b.createdAt) || a.id - b.id;
  }
  if (sort === "rating") {
    return (
      a.rating - b.rating ||
      (a.videoCount ?? 0) - (b.videoCount ?? 0) ||
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) ||
      a.id - b.id
    );
  }
  if (sort === "size") {
    return (
      (a.totalSizeBytes ?? 0) - (b.totalSizeBytes ?? 0) ||
      (a.videoCount ?? 0) - (b.videoCount ?? 0) ||
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) ||
      a.id - b.id
    );
  }
  return (
    (a.videoCount ?? 0) - (b.videoCount ?? 0) ||
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) ||
    a.id - b.id
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function CreatorsPage() {
  const qc = useQueryClient();
  const { data: creators = [], isLoading } = useCreators();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<CreatorSort>("count");
  const [order, setOrder] = useState<"asc" | "desc">(DEFAULT_ORDER.count);
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>("any");
  const [showJav, setShowJav] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<CreatorDto | null>(null);
  const [deleting, setDeleting] = useState<CreatorDto | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [formRating, setFormRating] = useState(0);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = creators.filter(
      (creator) =>
        (!q || creator.name.toLowerCase().includes(q)) &&
        matchesRating(creator.rating, ratingFilter) &&
        (showJav || (creator.javVideoCount ?? 0) === 0),
    );
    const dir = order === "asc" ? 1 : -1;
    return [...list].sort((a, b) => compareCreators(a, b, sort) * dir);
  }, [creators, query, ratingFilter, showJav, sort, order]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["creators"] });
    void qc.invalidateQueries({ queryKey: ["videos"] });
    void qc.invalidateQueries({ queryKey: ["video"] });
  };

  const clearPreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setImagePreview(null);
  };

  const resetImage = () => {
    clearPreview();
    setImageFile(null);
    setRemoveImage(false);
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

  const openCreate = () => {
    setName("");
    setDescription("");
    setFormRating(0);
    resetImage();
    setError(null);
    setCreateOpen(true);
  };

  const closeCreate = () => {
    setCreateOpen(false);
    resetImage();
  };

  const openEdit = (creator: CreatorDto) => {
    setName(creator.name);
    setDescription(creator.description);
    setFormRating(creator.rating);
    resetImage();
    setError(null);
    setEditing(creator);
  };

  const closeEdit = () => {
    setEditing(null);
    resetImage();
  };

  const clearImage = () => {
    clearPreview();
    setImageFile(null);
    setRemoveImage(Boolean(editing?.imageKey));
  };

  const submitCreate = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api.createCreator({
        name: trimmed,
        description: description.trim(),
        rating: formRating,
      });
      if (imageFile) await api.uploadCreatorImage(created.id, imageFile, imageFile.name);
      refresh();
      closeCreate();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submitEdit = async () => {
    if (!editing || busy) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Name is required");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.patchCreator(editing.id, {
        name: trimmed,
        description: description.trim(),
        rating: formRating,
      });
      if (imageFile) {
        await api.uploadCreatorImage(editing.id, imageFile, imageFile.name);
      } else if (removeImage && editing.imageKey) {
        await api.deleteCreatorImage(editing.id);
      }
      refresh();
      closeEdit();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteCreator(deleting.id);
      refresh();
      void qc.invalidateQueries({ queryKey: ["jobs"] });
      setDeleting(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const existingImage = editing && !removeImage ? creatorImageUrl(editing) : null;
  const preview = imagePreview ?? existingImage;

  const rateCreator = async (creator: CreatorDto, rating: number) => {
    setError(null);
    try {
      await api.patchCreator(creator.id, { rating });
      refresh();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const formFields = (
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
              <Button variant="ghost" size="sm" onClick={clearImage} disabled={busy}>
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
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={120}
          placeholder="Person, channel or group"
        />
      </div>
      <div>
        <span className="label">Rating</span>
        <StarRating value={formRating} onChange={setFormRating} />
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
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-6 pb-16">
        <div className="sticky top-0 z-20 -mx-6 mb-5 flex flex-wrap items-center gap-2 border-b border-line/60 bg-surface-0/90 px-6 pb-3 pt-5 backdrop-blur">
          <div className="mr-1">
            <h1 className="font-display text-[26px] font-semibold leading-none tracking-[-0.025em] text-[#f4efe6]">
              Creators
            </h1>
            <div className="text-xs text-zinc-500">
              {creators.length} creator{creators.length === 1 ? "" : "s"}
            </div>
          </div>
          <span className="flex-1" />
          <div className="relative w-full max-w-xs sm:w-60">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter creators…"
              className="input h-9 pl-9"
            />
          </div>
          <Select
            value={ratingFilter}
            onChange={(event) => setRatingFilter(event.target.value as RatingFilter)}
            className="h-9 w-32"
            aria-label="Filter creators by rating"
          >
            {(Object.keys(RATING_FILTER_LABELS) as RatingFilter[]).map((option) => (
              <option key={option} value={option}>
                {RATING_FILTER_LABELS[option]}
              </option>
            ))}
          </Select>
          <Button
            variant={showJav ? "primary" : "secondary"}
            onClick={() => setShowJav((value) => !value)}
            aria-pressed={showJav}
            title={showJav ? "Hide JAV creators" : "Show JAV creators"}
          >
            JAV
          </Button>
          <Select
            value={sort}
            onChange={(event) => {
              const next = event.target.value as CreatorSort;
              setSort(next);
              setOrder(DEFAULT_ORDER[next]);
            }}
            className="h-9 w-36"
            aria-label="Sort creators by"
          >
            {(Object.keys(CREATOR_SORT_LABELS) as CreatorSort[]).map((field) => (
              <option key={field} value={field}>
                {CREATOR_SORT_LABELS[field]}
              </option>
            ))}
          </Select>
          <Button
            variant="secondary"
            size="icon"
            onClick={() => setOrder((value) => (value === "asc" ? "desc" : "asc"))}
            title={
              order === "asc"
                ? "Ascending — click for descending"
                : "Descending — click for ascending"
            }
            aria-label="Toggle sort order"
          >
            {order === "asc" ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
          </Button>
          <Button variant="primary" onClick={openCreate}>
            <Plus className="h-4 w-4" /> New creator
          </Button>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Spinner className="h-6 w-6" />
          </div>
        ) : creators.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No creators yet"
            description="Creators are people, channels or groups. Add them from a video's detail page, or create one here."
            action={
              <Button variant="primary" onClick={openCreate}>
                <Plus className="h-4 w-4" /> New creator
              </Button>
            }
          />
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-zinc-500">
            {query.trim()
              ? `No creators match “${query}”.`
              : "No creators match the current filters."}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filtered.map((creator) => {
              const image = creatorImageUrl(creator);
              const count = creator.videoCount ?? 0;
              return (
                <div
                  key={creator.id}
                  className="group card flex flex-col overflow-hidden transition-colors hover:border-indigo-500/50"
                >
                  <Link
                    to="/creators/$id"
                    params={{ id: String(creator.id) }}
                    draggable={false}
                    aria-label={creator.name}
                    className="relative block aspect-[4/5] overflow-hidden border-b border-line-soft bg-[#08070a]"
                  >
                    {image ? (
                      <img
                        src={image}
                        alt=""
                        loading="lazy"
                        draggable={false}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-surface-2 to-[#08070a]">
                        <span className="font-display text-3xl font-semibold tracking-tight text-zinc-600 transition-colors group-hover:text-zinc-500">
                          {initials(creator.name)}
                        </span>
                      </div>
                    )}
                    <span className="absolute left-2 top-2 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-zinc-300">
                      {count} video{count === 1 ? "" : "s"}
                    </span>
                    <span
                      className="absolute bottom-2 left-2 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-zinc-300"
                      title="Total file size"
                    >
                      {formatBytes(creator.totalSizeBytes)}
                    </span>
                  </Link>
                  <div className="flex flex-1 flex-col gap-1 p-3">
                    <div className="flex items-start gap-1">
                      <Link
                        to="/creators/$id"
                        params={{ id: String(creator.id) }}
                        className="line-clamp-1 min-w-0 flex-1 text-sm font-medium text-zinc-100 transition-colors hover:text-indigo-300"
                      >
                        {creator.name}
                      </Link>
                      <div className="flex shrink-0 gap-0.5">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => openEdit(creator)}
                          title="Edit creator"
                          aria-label={`Edit ${creator.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => {
                            setDeleting(creator);
                            setError(null);
                          }}
                          title="Delete creator"
                          aria-label={`Delete ${creator.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-zinc-500 hover:text-red-400" />
                        </Button>
                      </div>
                    </div>
                    <div className="-ml-1">
                      <StarRating
                        size="sm"
                        value={creator.rating}
                        onChange={(rating) => void rateCreator(creator, rating)}
                      />
                    </div>
                    <p
                      className="line-clamp-3 text-xs leading-5 text-zinc-500"
                      title={creator.description || undefined}
                    >
                      {creator.description || "No details yet."}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Modal open={createOpen} onClose={closeCreate} title="New creator">
        {formFields}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={closeCreate} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void submitCreate()}
            disabled={!name.trim() || busy}
          >
            {busy && <Spinner />}
            Create creator
          </Button>
        </div>
      </Modal>

      <Modal open={editing !== null} onClose={closeEdit} title="Edit creator">
        {formFields}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={closeEdit} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void submitEdit()}
            disabled={!name.trim() || busy}
          >
            {busy && <Spinner />}
            Save changes
          </Button>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete creator"
        message={
          <>
            Delete the creator <strong className="text-zinc-200">{deleting?.name}</strong>? Videos
            keep their other metadata.
          </>
        }
        confirmLabel="Delete creator"
        danger
        busy={busy}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
