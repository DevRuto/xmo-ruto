import { useQueryClient } from "@tanstack/react-query";
import type { MarkerDto, VideoDetail } from "@xmo/shared";
import { Flag, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import { errorMessage, formatDuration } from "../lib/format";
import { useTags } from "../lib/queries";
import { Button, Select, Spinner } from "./ui";

export function MarkersEditor({
  video,
  getCurrentTimeMs,
  onSeek,
}: {
  video: VideoDetail;
  getCurrentTimeMs: () => number;
  onSeek: (ms: number) => void;
}) {
  const qc = useQueryClient();
  const { data: tags = [] } = useTags();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["video", video.id] });
    void qc.invalidateQueries({ queryKey: ["videos"] });
  };

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      const startMs = Math.max(0, Math.round(getCurrentTimeMs()));
      await api.createMarker(video.id, { startMs, title: "" });
      refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const patch = async (
    marker: MarkerDto,
    body: { title?: string; tagId?: number | null; startMs?: number },
  ) => {
    setError(null);
    try {
      await api.patchMarker(marker.id, body);
      refresh();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const remove = async (marker: MarkerDto) => {
    setError(null);
    try {
      await api.deleteMarker(marker.id);
      refresh();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">
            Markers{" "}
            {video.markers.length > 0 && (
              <span className="ml-0.5 text-xs font-normal text-zinc-500">
                {video.markers.length}
              </span>
            )}
          </h2>
          <p className="text-xs text-zinc-500">Timestamped highlights shown on the timeline.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void add()} disabled={busy}>
          {busy ? <Spinner /> : <Plus className="h-3.5 w-3.5" />}
          Add marker at current time
        </Button>
      </div>

      {error && <div className="mt-2 text-xs text-red-400">{error}</div>}

      {video.markers.length === 0 ? (
        <div className="mt-3 rounded-lg border border-dashed border-line px-3 py-4 text-center text-xs text-zinc-500">
          No markers yet. Play the video, pause at a highlight, then add a marker.
        </div>
      ) : (
        <div className="mt-3 space-y-1.5">
          {video.markers.map((marker) => (
            <div
              key={marker.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface-2 px-2 py-1.5"
            >
              <button
                type="button"
                onClick={() => onSeek(marker.startMs)}
                className="inline-flex items-center gap-1.5 rounded-md bg-amber-400/10 px-2 py-1 text-xs font-medium tabular-nums text-amber-300 transition-colors hover:bg-amber-400/20"
                title="Jump to marker"
              >
                <Flag className="h-3 w-3" />
                {formatDuration(marker.startMs)}
              </button>
              <input
                key={`${marker.id}:${marker.title}`}
                defaultValue={marker.title}
                placeholder="Marker title"
                maxLength={200}
                onBlur={(event) => {
                  const value = event.target.value.trim();
                  if (value !== marker.title) void patch(marker, { title: value });
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                className="input input-sm min-w-0 flex-1"
              />
              <Select
                value={marker.tagId !== null ? String(marker.tagId) : ""}
                onChange={(event) =>
                  void patch(marker, {
                    tagId: event.target.value === "" ? null : Number(event.target.value),
                  })
                }
                className="input-sm w-32"
                aria-label="Marker tag"
              >
                <option value="">No tag</option>
                {tags.map((tag) => (
                  <option key={tag.id} value={tag.id}>
                    {tag.name}
                  </option>
                ))}
              </Select>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => void remove(marker)}
                aria-label="Delete marker"
                title="Delete marker"
              >
                <Trash2 className="h-3.5 w-3.5 text-zinc-500 hover:text-red-400" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
