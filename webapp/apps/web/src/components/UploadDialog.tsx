import { Link } from "@tanstack/react-router";
import { type UploadOutcome, type UploadResultDto, VIDEO_EXTENSIONS } from "@xmo/shared";
import { CheckCircle2, CircleAlert, Film, Upload, X } from "lucide-react";
import { type ChangeEvent, type DragEvent, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { errorMessage, formatBytes } from "../lib/format";
import { useInvalidateLibrary, useSettings } from "../lib/queries";
import { Button, cn, Modal, ProgressBar, Spinner } from "./ui";

type UploadStatus = "queued" | "uploading" | "done" | "error";

interface UploadItem {
  id: string;
  file: File;
  status: UploadStatus;
  progress: number;
  result?: UploadResultDto;
  error?: string;
}

const ACCEPT = VIDEO_EXTENSIONS.map((ext) => `.${ext}`).join(",");
const EXTENSIONS = new Set<string>(VIDEO_EXTENSIONS);

function outcomeLabel(outcome: UploadOutcome): string {
  switch (outcome) {
    case "pending":
      return "Waiting in Review";
    case "added":
      return "Added to library";
    case "relinked":
      return "Restored existing video";
    case "duplicate":
      return "Duplicate — linked to existing video";
  }
}

function outcomeColor(outcome: UploadOutcome): string {
  return outcome === "pending" ? "text-amber-300" : "text-emerald-300";
}

let nextItemId = 0;

export function UploadDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const invalidate = useInvalidateLibrary();
  const { data: settings } = useSettings();
  const [items, setItems] = useState<UploadItem[]>([]);
  const [running, setRunning] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const itemsRef = useRef<UploadItem[]>([]);
  const runningRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    if (open) return;
    if (runningRef.current) return;
    setItems([]);
    setNotice(null);
    setDragging(false);
  }, [open]);

  if (!open) return null;

  const patchItem = (id: string, patch: Partial<UploadItem>) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const addFiles = (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    const rejected: string[] = [];
    const accepted: UploadItem[] = [];
    for (const file of files) {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      if (!EXTENSIONS.has(ext)) {
        rejected.push(file.name);
        continue;
      }
      nextItemId++;
      accepted.push({
        id: `upload-${Date.now()}-${nextItemId}`,
        file,
        status: "queued",
        progress: 0,
      });
    }
    setNotice(
      rejected.length > 0
        ? `Skipped unsupported file${rejected.length === 1 ? "" : "s"}: ${rejected.join(", ")}`
        : null,
    );
    if (accepted.length > 0) {
      setItems((prev) => [...prev, ...accepted]);
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (runningRef.current) return;
    addFiles(event.dataTransfer.files);
  };

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) addFiles(event.target.files);
    event.target.value = "";
  };

  const startUploads = async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    setNotice(null);
    let uploaded = 0;
    try {
      while (true) {
        const next = itemsRef.current.find((item) => item.status === "queued");
        if (!next) break;
        patchItem(next.id, { status: "uploading", progress: 0, error: undefined });
        try {
          const result = await api.uploadVideo(next.file, {
            onProgress: (fraction) => patchItem(next.id, { progress: fraction }),
          });
          patchItem(next.id, { status: "done", progress: 1, result });
          uploaded++;
        } catch (err) {
          patchItem(next.id, { status: "error", error: errorMessage(err) });
        }
      }
    } finally {
      runningRef.current = false;
      setRunning(false);
      if (uploaded > 0) invalidate();
    }
  };

  const queuedCount = items.filter((item) => item.status === "queued").length;
  const hasPending = items.some(
    (item) => item.status === "done" && item.result?.outcome === "pending",
  );

  const handleClose = () => {
    if (runningRef.current) return;
    onClose();
  };

  return (
    <Modal open={open} onClose={handleClose} title="Upload videos" width="max-w-xl">
      <div className="space-y-4">
        <p className="text-xs leading-relaxed text-zinc-500">
          Videos are uploaded to the server's{" "}
          <span className="font-medium text-zinc-300">Uploads</span> library folder.{" "}
          {settings?.reviewNewFiles
            ? "New uploads wait on the Review page before joining the library."
            : "New uploads are added to the library automatically."}
        </p>

        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!runningRef.current) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            "flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-7 text-center transition-colors",
            dragging
              ? "border-indigo-400 bg-indigo-500/10"
              : "border-line bg-surface-2/60 hover:border-zinc-600",
          )}
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-1 text-indigo-300">
            <Upload className="h-5 w-5" />
          </span>
          <div className="text-sm font-medium text-zinc-200">
            Drop video files here, or{" "}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={running}
              className="text-indigo-300 underline decoration-indigo-400/50 underline-offset-2 transition-colors hover:text-indigo-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              browse
            </button>
          </div>
          <div className="text-[11px] text-zinc-500">
            Multiple files supported · {VIDEO_EXTENSIONS.slice(0, 6).join(", ")} and more
          </div>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPT}
            onChange={onPick}
            className="hidden"
            disabled={running}
          />
        </div>

        {notice && <div className="text-xs text-amber-300">{notice}</div>}

        {items.length > 0 && (
          <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
            {items.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-line bg-surface-2/70 px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  <Film className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-zinc-200">
                    {item.result?.fileName ?? item.file.name}
                  </span>
                  <span className="shrink-0 font-mono text-[10.5px] text-zinc-500">
                    {formatBytes(item.file.size)}
                  </span>
                  {item.status === "uploading" && (
                    <Spinner className="h-3.5 w-3.5 text-indigo-300" />
                  )}
                  {item.status === "done" && (
                    <CheckCircle2
                      className={cn(
                        "h-3.5 w-3.5",
                        item.result
                          ? item.result.outcome === "duplicate"
                            ? "text-zinc-400"
                            : outcomeColor(item.result.outcome)
                          : "text-emerald-400",
                      )}
                    />
                  )}
                  {item.status === "error" && <CircleAlert className="h-3.5 w-3.5 text-red-400" />}
                  {item.status === "queued" && !running && (
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((row) => row.id !== item.id))}
                      className="rounded p-0.5 text-zinc-500 transition-colors hover:text-zinc-200"
                      aria-label={`Remove ${item.file.name}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                {item.status === "uploading" && (
                  <ProgressBar value={item.progress} className="mt-2 h-1" />
                )}
                {item.status === "uploading" && (
                  <div className="mt-1 font-mono text-[10px] text-indigo-300/80">
                    Uploading… {Math.round(item.progress * 100)}%
                  </div>
                )}
                {item.status === "done" && item.result && (
                  <div
                    className={cn(
                      "mt-1 text-[11px]",
                      item.result.outcome === "duplicate"
                        ? "text-zinc-400"
                        : outcomeColor(item.result.outcome),
                    )}
                  >
                    {outcomeLabel(item.result.outcome)}
                  </div>
                )}
                {item.status === "error" && (
                  <div className="mt-1 text-[11px] text-red-400">{item.error}</div>
                )}
                {item.status === "queued" && (
                  <div className="mt-1 text-[11px] text-zinc-500">Queued</div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            onClick={() => void startUploads()}
            disabled={running || queuedCount === 0}
          >
            {running ? <Spinner /> : <Upload className="h-4 w-4" />}
            {running ? "Uploading…" : `Upload${queuedCount > 0 ? ` ${queuedCount}` : ""}`}
          </Button>
          <Button variant="ghost" onClick={handleClose} disabled={running}>
            Close
          </Button>
          {hasPending && !running && (
            <Link
              to="/review"
              onClick={handleClose}
              className="ml-auto text-xs font-medium text-amber-300 underline decoration-amber-400/40 underline-offset-2 transition-colors hover:text-amber-200"
            >
              Go to Review
            </Link>
          )}
        </div>
      </div>
    </Modal>
  );
}
