import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { CollectionDto } from "@xmo/shared";
import { ListVideo, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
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
import { errorMessage, formatRelative } from "../lib/format";
import { useCollections } from "../lib/queries";

export function CollectionsPage() {
  const qc = useQueryClient();
  const { data: collections = [], isLoading } = useCollections();
  const [createOpen, setCreateOpen] = useState(false);
  const [deleting, setDeleting] = useState<CollectionDto | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["collections"] });
    void qc.invalidateQueries({ queryKey: ["videos"] });
  };

  const openCreate = () => {
    setName("");
    setDescription("");
    setError(null);
    setCreateOpen(true);
  };

  const submitCreate = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.createCollection({ name: trimmed, description: description.trim() });
      refresh();
      setCreateOpen(false);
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
      await api.deleteCollection(deleting.id);
      refresh();
      setDeleting(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-6 pb-16 pt-5">
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <div className="mr-1">
            <h1 className="font-display text-[26px] font-semibold leading-none tracking-[-0.025em] text-[#f4efe6]">
              Collections
            </h1>
            <div className="text-xs text-zinc-500">
              {collections.length} collection{collections.length === 1 ? "" : "s"}
            </div>
          </div>
          <span className="flex-1" />
          <Button variant="primary" onClick={openCreate}>
            <Plus className="h-4 w-4" /> New collection
          </Button>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Spinner className="h-6 w-6" />
          </div>
        ) : collections.length === 0 ? (
          <EmptyState
            icon={<ListVideo className="h-6 w-6" />}
            title="No collections yet"
            description="Collections are ordered playlists you curate by hand. Add videos from a video page or with bulk selection in the library."
            action={
              <Button variant="primary" onClick={openCreate}>
                <Plus className="h-4 w-4" /> New collection
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {collections.map((collection) => (
              <div
                key={collection.id}
                className="card group relative p-4 transition-colors hover:border-indigo-400/50"
              >
                <Link
                  to="/collections/$id"
                  params={{ id: String(collection.id) }}
                  className="block pr-8"
                >
                  <div className="flex items-center gap-2">
                    <ListVideo className="h-4 w-4 shrink-0 text-indigo-300" />
                    <span className="truncate text-sm font-semibold text-zinc-100">
                      {collection.name}
                    </span>
                  </div>
                  <div className="mt-1.5 line-clamp-2 min-h-[2rem] text-xs leading-relaxed text-zinc-500">
                    {collection.description || "No description"}
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-[11px] text-zinc-500">
                    <span className="rounded bg-surface-3 px-1.5 py-0.5 font-medium text-zinc-300">
                      {collection.videoCount ?? 0} video
                      {(collection.videoCount ?? 0) === 1 ? "" : "s"}
                    </span>
                    <span>· created {formatRelative(collection.createdAt)}</span>
                  </div>
                </Link>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="absolute right-2 top-2 opacity-0 transition-opacity group-hover:opacity-100"
                  onClick={() => {
                    setDeleting(collection);
                    setError(null);
                  }}
                  title="Delete collection"
                  aria-label={`Delete ${collection.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5 text-zinc-500 hover:text-red-400" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="New collection">
        <div className="space-y-3">
          <div>
            <span className="label">Name</span>
            <Input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              placeholder="e.g. Best replays"
              onKeyDown={(event) => {
                if (event.key === "Enter") void submitCreate();
              }}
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
          {error && <div className="text-sm text-red-400">{error}</div>}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setCreateOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void submitCreate()}
            disabled={!name.trim() || busy}
          >
            {busy && <Spinner />}
            Create collection
          </Button>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete collection"
        message={
          <>
            Delete the collection <strong className="text-zinc-200">{deleting?.name}</strong>? The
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
