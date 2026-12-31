import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { TagDto } from "@xmo/shared";
import { GitMerge, Pencil, Plus, Search, Tag as TagIcon, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Button,
  ColorDot,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  Select,
  Spinner,
  Textarea,
} from "../components/ui";
import { api } from "../lib/api";
import { errorMessage } from "../lib/format";
import { useTags } from "../lib/queries";

export function TagsPage() {
  const qc = useQueryClient();
  const { data: tags = [], isLoading } = useTags();
  const [query, setQuery] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<TagDto | null>(null);
  const [merging, setMerging] = useState<TagDto | null>(null);
  const [deleting, setDeleting] = useState<TagDto | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState("");
  const [description, setDescription] = useState("");
  const [mergeTarget, setMergeTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? tags.filter((tag) => tag.name.toLowerCase().includes(q)) : tags;
  }, [tags, query]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["tags"] });
    void qc.invalidateQueries({ queryKey: ["videos"] });
    void qc.invalidateQueries({ queryKey: ["video"] });
  };

  const openCreate = () => {
    setName("");
    setColor("");
    setDescription("");
    setError(null);
    setCreateOpen(true);
  };

  const openEdit = (tag: TagDto) => {
    setName(tag.name);
    setColor(tag.color ?? "");
    setDescription(tag.description);
    setError(null);
    setEditing(tag);
  };

  const submitCreate = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.createTag({
        name: trimmed,
        color: color.trim() || null,
        description: description.trim(),
      });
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
      await api.patchTag(editing.id, {
        name: trimmed,
        color: color.trim() || null,
        description: description.trim(),
      });
      refresh();
      setEditing(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submitMerge = async () => {
    if (!merging || !mergeTarget || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.patchTag(merging.id, { mergeIntoId: Number(mergeTarget) });
      refresh();
      setMerging(null);
      setMergeTarget("");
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
      await api.deleteTag(deleting.id);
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
          maxLength={80}
          placeholder="e.g. Boss fight"
        />
      </div>
      <div>
        <span className="label">Color (optional)</span>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={color || "#818cf8"}
            onChange={(event) => setColor(event.target.value)}
            className="h-9 w-10 cursor-pointer rounded-lg border border-line bg-surface-2 p-1"
            aria-label="Pick tag color"
          />
          <Input
            value={color}
            onChange={(event) => setColor(event.target.value)}
            placeholder="#818cf8 (or empty for auto)"
            maxLength={7}
          />
          {color && (
            <Button variant="ghost" size="sm" onClick={() => setColor("")}>
              Auto
            </Button>
          )}
        </div>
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
              Tags
            </h1>
            <div className="text-xs text-zinc-500">
              {tags.length} tag{tags.length === 1 ? "" : "s"}
            </div>
          </div>
          <span className="flex-1" />
          <div className="relative w-full max-w-xs sm:w-60">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter tags…"
              className="input h-9 pl-9"
            />
          </div>
          <Button variant="primary" onClick={openCreate}>
            <Plus className="h-4 w-4" /> New tag
          </Button>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Spinner className="h-6 w-6" />
          </div>
        ) : tags.length === 0 ? (
          <EmptyState
            icon={<TagIcon className="h-6 w-6" />}
            title="No tags yet"
            description="Tags can be added from any video's detail page, or created here."
            action={
              <Button variant="primary" onClick={openCreate}>
                <Plus className="h-4 w-4" /> New tag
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
                  <th className="w-32 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((tag) => (
                  <tr key={tag.id} className="row-hover border-b border-line-soft last:border-b-0">
                    <td className="px-3 py-2.5">
                      <Link
                        to="/library"
                        search={{ tagsAll: String(tag.id) }}
                        className="inline-flex items-center gap-2 font-medium text-zinc-100 hover:text-indigo-300"
                      >
                        <ColorDot name={tag.name} color={tag.color} />
                        {tag.name}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5">
                      <Link
                        to="/library"
                        search={{ tagsAll: String(tag.id) }}
                        className="text-zinc-400 hover:text-indigo-300"
                      >
                        {tag.videoCount ?? 0}
                      </Link>
                    </td>
                    <td className="hidden max-w-md truncate px-3 py-2.5 text-xs text-zinc-500 md:table-cell">
                      {tag.description || "—"}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex justify-end gap-0.5">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => openEdit(tag)}
                          title="Edit tag"
                          aria-label={`Edit ${tag.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => {
                            setMerging(tag);
                            setMergeTarget("");
                            setError(null);
                          }}
                          title="Merge into another tag"
                          aria-label={`Merge ${tag.name}`}
                        >
                          <GitMerge className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => {
                            setDeleting(tag);
                            setError(null);
                          }}
                          title="Delete tag"
                          aria-label={`Delete ${tag.name}`}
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
                      No tags match “{query}”.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="New tag">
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
            Create tag
          </Button>
        </div>
      </Modal>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title="Edit tag">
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

      <Modal
        open={merging !== null}
        onClose={() => setMerging(null)}
        title={`Merge “${merging?.name ?? ""}”`}
      >
        <p className="mb-3 text-sm leading-relaxed text-zinc-400">
          Videos and markers tagged with <strong className="text-zinc-200">{merging?.name}</strong>{" "}
          will be moved to the tag you select, then the old tag is deleted.
        </p>
        <Select value={mergeTarget} onChange={(event) => setMergeTarget(event.target.value)}>
          <option value="">Choose a destination tag…</option>
          {tags
            .filter((tag) => tag.id !== merging?.id)
            .map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.name} ({tag.videoCount ?? 0})
              </option>
            ))}
        </Select>
        {error && <div className="mt-2 text-sm text-red-400">{error}</div>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setMerging(null)} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void submitMerge()}
            disabled={!mergeTarget || busy}
          >
            {busy && <Spinner />}
            Merge tags
          </Button>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete tag"
        message={
          <>
            Delete the tag <strong className="text-zinc-200">{deleting?.name}</strong>? Videos keep
            their other tags; markers tagged with it will lose the tag. Use merge instead if you
            want to keep the assignments under another tag.
          </>
        }
        confirmLabel="Delete tag"
        danger
        busy={busy}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
