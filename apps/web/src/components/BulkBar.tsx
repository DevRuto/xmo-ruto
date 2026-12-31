import { useQueryClient } from "@tanstack/react-query";
import { CirclePlus, Heart, HeartOff, Star, Tag, TagsIcon, Trash2, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { api, type BulkBody } from "../lib/api";
import { errorMessage, tagColor } from "../lib/format";
import { useCollections, useInvalidateLibrary, useTags } from "../lib/queries";
import { Button, Popover, Spinner } from "./ui";

function MenuItem({
  onClick,
  children,
  icon,
}: {
  onClick: () => void;
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-zinc-300 transition-colors hover:bg-surface-3 hover:text-white"
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  );
}

export function BulkBar({
  selectedIds,
  onClear,
}: {
  selectedIds: Set<number>;
  onClear: () => void;
}) {
  const ids = [...selectedIds];
  const { data: tags = [] } = useTags();
  const { data: collections = [] } = useCollections();
  const invalidate = useInvalidateLibrary();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const run = async (body: Omit<BulkBody, "ids">, note: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await api.bulk({ ids, ...body });
      setMessage(`${note} · ${result.updated} video${result.updated === 1 ? "" : "s"}`);
      invalidate();
      void qc.invalidateQueries({ queryKey: ["jobs"] });
    } catch (err) {
      setMessage(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (!ids.length) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-30 flex justify-center px-4">
      <div className="card pointer-events-auto flex max-w-full flex-wrap items-center gap-1.5 rounded-2xl bg-surface-2/95 px-3 py-2 shadow-2xl shadow-black/60 backdrop-blur">
        <Button variant="ghost" size="icon-sm" onClick={onClear} aria-label="Clear selection">
          <X className="h-4 w-4" />
        </Button>
        <span className="px-1 text-sm font-medium text-white">{ids.length} selected</span>
        <span className="mx-1 h-5 w-px bg-line" />

        <Popover
          trigger={({ toggle }) => (
            <Button variant="ghost" size="sm" onClick={toggle}>
              <Tag className="h-3.5 w-3.5" /> Tag
            </Button>
          )}
        >
          {(close) => (
            <div className="max-h-64 space-y-0.5 overflow-y-auto">
              {tags.length === 0 && (
                <div className="px-2 py-3 text-center text-xs text-zinc-500">No tags yet</div>
              )}
              {tags.map((tag) => (
                <MenuItem
                  key={tag.id}
                  icon={
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: tagColor(tag) }}
                    />
                  }
                  onClick={() => {
                    close();
                    void run({ addTagIds: [tag.id] }, `Tagged “${tag.name}”`);
                  }}
                >
                  {tag.name}
                </MenuItem>
              ))}
            </div>
          )}
        </Popover>

        <Popover
          trigger={({ toggle }) => (
            <Button variant="ghost" size="sm" onClick={toggle}>
              <TagsIcon className="h-3.5 w-3.5" /> Untag
            </Button>
          )}
        >
          {(close) => (
            <div className="max-h-64 space-y-0.5 overflow-y-auto">
              {tags.length === 0 && (
                <div className="px-2 py-3 text-center text-xs text-zinc-500">No tags yet</div>
              )}
              {tags.map((tag) => (
                <MenuItem
                  key={tag.id}
                  icon={<Trash2 className="h-3 w-3 text-zinc-500" />}
                  onClick={() => {
                    close();
                    void run({ removeTagIds: [tag.id] }, `Removed “${tag.name}”`);
                  }}
                >
                  {tag.name}
                </MenuItem>
              ))}
            </div>
          )}
        </Popover>

        <Popover
          trigger={({ toggle }) => (
            <Button variant="ghost" size="sm" onClick={toggle}>
              <CirclePlus className="h-3.5 w-3.5" /> Collection
            </Button>
          )}
        >
          {(close) => (
            <div className="max-h-64 space-y-0.5 overflow-y-auto">
              {collections.length === 0 && (
                <div className="px-2 py-3 text-center text-xs text-zinc-500">
                  No collections yet
                </div>
              )}
              {collections.map((collection) => (
                <MenuItem
                  key={collection.id}
                  onClick={() => {
                    close();
                    void run({ addCollectionId: collection.id }, `Added to “${collection.name}”`);
                  }}
                >
                  {collection.name}
                </MenuItem>
              ))}
            </div>
          )}
        </Popover>

        <Popover
          align="right"
          trigger={({ toggle }) => (
            <Button variant="ghost" size="sm" onClick={toggle}>
              <Star className="h-3.5 w-3.5" /> Rate
            </Button>
          )}
        >
          {(close) => (
            <div className="flex items-center gap-0.5 p-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => {
                    close();
                    void run({ rating: n }, `Rated ${n}★`);
                  }}
                  className="rounded p-1 transition-colors hover:bg-surface-3"
                  aria-label={`Set rating to ${n} stars`}
                >
                  <Star className="h-5 w-5 text-amber-400" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  close();
                  void run({ rating: 0 }, "Cleared rating");
                }}
                className="ml-1 rounded px-2 py-1 text-xs text-zinc-400 transition-colors hover:bg-surface-3 hover:text-white"
              >
                Clear
              </button>
            </div>
          )}
        </Popover>

        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => void run({ favorite: true }, "Favorited")}
        >
          <Heart className="h-3.5 w-3.5" /> Favorite
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => void run({ favorite: false }, "Unfavorited")}
        >
          <HeartOff className="h-3.5 w-3.5" />
        </Button>

        {busy && <Spinner className="ml-1" />}
        {message && <span className="px-2 text-xs text-zinc-400">{message}</span>}
      </div>
    </div>
  );
}
