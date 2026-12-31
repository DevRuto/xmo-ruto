import { useQueryClient } from "@tanstack/react-query";
import {
  decodeVideoFilter,
  encodeVideoFilter,
  filterKey,
  hasActiveFilters,
  type SavedFilterDto,
  type VideoFilter,
} from "@xmo/shared";
import { Bookmark, Plus, X } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import { errorMessage } from "../lib/format";
import { useSavedFilters } from "../lib/queries";
import { Button, cn, Input, Modal, Spinner } from "./ui";

export function SavedFilters({
  filter,
  onApply,
}: {
  filter: VideoFilter;
  onApply: (filter: VideoFilter) => void;
}) {
  const { data: saved = [] } = useSavedFilters();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSave = hasActiveFilters(filter) || filter.sort !== "added" || filter.order !== "desc";

  const isActive = (item: SavedFilterDto) => {
    try {
      const decoded = decodeVideoFilter(JSON.parse(item.filterJson));
      return filterKey(decoded) === filterKey(filter);
    } catch {
      return false;
    }
  };

  const apply = (item: SavedFilterDto) => {
    try {
      const decoded = decodeVideoFilter(JSON.parse(item.filterJson));
      onApply({ ...decoded, limit: filter.limit, offset: 0 });
    } catch {
      // ignore corrupt filter
    }
  };

  const remove = async (item: SavedFilterDto) => {
    try {
      await api.deleteSavedFilter(item.id);
      void qc.invalidateQueries({ queryKey: ["savedFilters"] });
    } catch {
      // ignore
    }
  };

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.createSavedFilter({ name: trimmed, filter: encodeVideoFilter(filter) });
      void qc.invalidateQueries({ queryKey: ["savedFilters"] });
      setOpen(false);
      setName("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (saved.length === 0 && !canSave) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {saved.map((item) => {
        const active = isActive(item);
        return (
          <span
            key={item.id}
            className={cn(
              "inline-flex items-center overflow-hidden rounded-lg border text-xs transition-colors",
              active
                ? "border-indigo-400/70 bg-indigo-500/15 text-indigo-200"
                : "border-line bg-surface-2 text-zinc-300 hover:border-zinc-600 hover:text-white",
            )}
          >
            <button
              type="button"
              onClick={() => apply(item)}
              className="inline-flex items-center gap-1.5 py-1 pl-2 pr-1.5"
              title="Apply saved filter"
            >
              <Bookmark className={cn("h-3 w-3", active && "fill-indigo-300 text-indigo-300")} />
              {item.name}
            </button>
            <button
              type="button"
              onClick={() => void remove(item)}
              className="px-1.5 py-1 text-zinc-500 transition-colors hover:bg-surface-3 hover:text-red-300"
              aria-label={`Delete saved filter ${item.name}`}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        );
      })}
      {canSave && (
        <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> Save filter
        </Button>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Save current filter">
        <div className="space-y-3">
          <div>
            <span className="label">Name</span>
            <Input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void save();
              }}
              placeholder="e.g. Unplayed replays over 4 minutes"
              maxLength={100}
            />
          </div>
          {error && <div className="text-sm text-red-400">{error}</div>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void save()} disabled={!name.trim() || busy}>
              {busy && <Spinner />}
              Save filter
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
