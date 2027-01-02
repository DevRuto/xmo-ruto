import { useQueryClient } from "@tanstack/react-query";
import type { TrashItemDto } from "@xmo/shared";
import { AlertTriangle, Film, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge, Button, ConfirmDialog, EmptyState, Spinner } from "../components/ui";
import { api } from "../lib/api";
import {
  errorMessage,
  formatBytes,
  formatDuration,
  formatRecorded,
  formatRelative,
  thumbnailUrl,
} from "../lib/format";
import { useInvalidateLibrary, useTrash } from "../lib/queries";

function TrashRow({
  item,
  busy,
  disabled,
  onRestore,
  onDelete,
}: {
  item: TrashItemDto;
  busy: string | null;
  disabled: boolean;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const thumb = thumbnailUrl(item);
  const primary = item.files.find((file) => file.isPrimary) ?? item.files[0];
  const extraPaths = item.files.length > 1 ? ` +${item.files.length - 1} more` : "";

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-start gap-4">
        <div className="h-20 w-32 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-2">
          {thumb ? (
            <img src={thumb} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-zinc-700">
              <Film className="h-7 w-7" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 truncate text-sm font-medium text-zinc-100">{item.title}</span>
            {item.code && <Badge>{item.code}</Badge>}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-zinc-500">
            <span>flagged for deletion {formatRelative(item.deletedAt)}</span>
            {item.durationMs !== null && <span>{formatDuration(item.durationMs)}</span>}
            <span>{formatBytes(item.sizeBytes)}</span>
            {item.recordedAt && <span>recorded {formatRecorded(item.recordedAt)}</span>}
          </div>
          {primary && (
            <div
              className="mt-1 break-all font-mono text-[10.5px] text-zinc-500"
              title={primary.path}
            >
              {primary.path}
              {extraPaths}
            </div>
          )}
          {(item.tags.length > 0 || item.creators.length > 0) && (
            <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-zinc-400">
              {item.creators.map((creator) => (
                <span key={`creator-${creator.id}`}>{creator.name}</span>
              ))}
              {item.tags.map((tag) => (
                <span key={`tag-${tag.id}`} className="text-indigo-300/80">
                  #{tag.name}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" onClick={onRestore} disabled={disabled}>
            {busy === "restore" ? <Spinner /> : <RotateCcw className="h-3.5 w-3.5" />}
            Restore
          </Button>
          <Button variant="ghost" size="sm" onClick={onDelete} disabled={disabled}>
            {busy === "delete" ? (
              <Spinner className="text-red-400" />
            ) : (
              <Trash2 className="h-3.5 w-3.5 text-red-400" />
            )}
            <span className="text-red-300">Delete forever</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

export function TrashPage() {
  const qc = useQueryClient();
  const invalidate = useInvalidateLibrary();
  const { data: items = [], isLoading } = useTrash();
  const [busy, setBusy] = useState<{ id: number; action: string } | null>(null);
  const [emptying, setEmptying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<TrashItemDto | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  const restore = async (item: TrashItemDto) => {
    setBusy({ id: item.id, action: "restore" });
    setError(null);
    try {
      await api.restoreTrashVideo(item.id);
      invalidate();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const deleteForever = async () => {
    const item = deleting;
    if (!item) return;
    setBusy({ id: item.id, action: "delete" });
    setError(null);
    try {
      await api.deleteTrashVideo(item.id);
      setDeleting(null);
      invalidate();
      void qc.invalidateQueries({ queryKey: ["jobs"] });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const emptyTrash = async () => {
    setEmptying(true);
    setError(null);
    try {
      await api.emptyTrash();
      setConfirmEmpty(false);
      invalidate();
      void qc.invalidateQueries({ queryKey: ["jobs"] });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setEmptying(false);
    }
  };

  const totalBytes = items.reduce((sum, item) => sum + item.sizeBytes, 0);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-6 pb-20 pt-5">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="mr-1">
            <h1 className="font-display text-[26px] font-semibold leading-none tracking-[-0.025em] text-[#f4efe6]">
              Trash
            </h1>
            <div className="text-xs text-zinc-500">
              {isLoading
                ? "Loading…"
                : `${items.length} video${items.length === 1 ? "" : "s"} · ${formatBytes(totalBytes)}`}
            </div>
          </div>
          <div className="ml-auto">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmEmpty(true)}
              disabled={items.length === 0 || busy !== null || emptying}
            >
              {emptying ? (
                <Spinner className="text-red-400" />
              ) : (
                <Trash2 className="h-3.5 w-3.5 text-red-400" />
              )}
              <span className="text-red-300">Empty trash</span>
            </Button>
          </div>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
              <span aria-hidden="true">×</span>
            </button>
          </div>
        )}

        <div className="mb-4 rounded-lg border border-line bg-surface-2/60 px-3 py-2 text-xs leading-relaxed text-zinc-500">
          Videos here are flagged for deletion and hidden from the library, while their files stay
          where they are. Restore clears the flag; Delete forever removes the source file and its
          database record.
        </div>

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Spinner className="h-6 w-6" />
          </div>
        ) : (
          <div className="space-y-3">
            {items.length === 0 && (
              <div className="card">
                <EmptyState
                  icon={<Trash2 className="h-6 w-6" />}
                  title="Trash is empty"
                  description="When you delete a video, it is flagged for deletion and shows up here for review."
                />
              </div>
            )}
            {items.map((item) => (
              <TrashRow
                key={item.id}
                item={item}
                busy={busy?.id === item.id ? busy.action : null}
                disabled={busy !== null || emptying}
                onRestore={() => void restore(item)}
                onDelete={() => setDeleting(item)}
              />
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => {
          if (!busy) setDeleting(null);
        }}
        title="Delete forever"
        message={
          deleting ? (
            <>
              Permanently delete <strong className="text-zinc-200">{deleting.title}</strong>? The
              source file and its database record will be removed. This cannot be undone.
            </>
          ) : null
        }
        confirmLabel="Delete forever"
        danger
        busy={busy?.action === "delete"}
        onConfirm={() => void deleteForever()}
      />

      <ConfirmDialog
        open={confirmEmpty}
        onClose={() => {
          if (!emptying) setConfirmEmpty(false);
        }}
        title="Empty trash"
        message={
          <>
            Permanently delete all{" "}
            <strong className="text-zinc-200">
              {items.length} video{items.length === 1 ? "" : "s"}
            </strong>{" "}
            in trash? Their source files and database records will be removed. This cannot be
            undone.
          </>
        }
        confirmLabel="Empty trash"
        danger
        busy={emptying}
        onConfirm={() => void emptyTrash()}
      />
    </div>
  );
}
