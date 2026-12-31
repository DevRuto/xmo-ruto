import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { CreatorDto } from "@xmo/shared";
import { Pencil, Plus, Search, Trash2, Users } from "lucide-react";
import { useMemo, useState } from "react";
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
import { errorMessage } from "../lib/format";
import { useCreators } from "../lib/queries";

export function CreatorsPage() {
  const qc = useQueryClient();
  const { data: creators = [], isLoading } = useCreators();
  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<CreatorDto | null>(null);
  const [deleting, setDeleting] = useState<CreatorDto | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? creators.filter((creator) => creator.name.toLowerCase().includes(q)) : creators;
  }, [creators, query]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["creators"] });
    void qc.invalidateQueries({ queryKey: ["videos"] });
    void qc.invalidateQueries({ queryKey: ["video"] });
  };

  const openCreate = () => {
    setName("");
    setDescription("");
    setError(null);
    setCreateOpen(true);
  };

  const openEdit = (creator: CreatorDto) => {
    setName(creator.name);
    setDescription(creator.description);
    setError(null);
    setEditing(creator);
  };

  const submitCreate = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.createCreator({ name: trimmed, description: description.trim() });
      refresh();
      setCreateOpen(false);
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
      await api.patchCreator(editing.id, { name: trimmed, description: description.trim() });
      refresh();
      setEditing(null);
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
      setDeleting(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const formFields = (
    <div className="space-y-3">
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
        <span className="label">Description (optional)</span>
        <Textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={2}
          maxLength={2000}
        />
      </div>
      {error && <div className="text-sm text-red-400">{error}</div>}
    </div>
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-6 pb-16 pt-5">
        <div className="mb-4 flex flex-wrap items-center gap-2">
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
        ) : (
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="table-head">
                <tr>
                  <th>Name</th>
                  <th className="w-24">Videos</th>
                  <th className="hidden md:table-cell">Description</th>
                  <th className="w-24 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((creator) => (
                  <tr
                    key={creator.id}
                    className="row-hover border-b border-line-soft last:border-b-0"
                  >
                    <td className="px-3 py-2.5">
                      <Link
                        to="/library"
                        search={{ creators: String(creator.id) }}
                        className="font-medium text-zinc-100 hover:text-indigo-300"
                      >
                        {creator.name}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5">
                      <Link
                        to="/library"
                        search={{ creators: String(creator.id) }}
                        className="text-zinc-400 hover:text-indigo-300"
                      >
                        {creator.videoCount ?? 0}
                      </Link>
                    </td>
                    <td className="hidden max-w-md truncate px-3 py-2.5 text-xs text-zinc-500 md:table-cell">
                      {creator.description || "—"}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex justify-end gap-0.5">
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
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-8 text-center text-sm text-zinc-500">
                      No creators match “{query}”.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="New creator">
        {formFields}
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
            Create creator
          </Button>
        </div>
      </Modal>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title="Edit creator">
        {formFields}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setEditing(null)} disabled={busy}>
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
