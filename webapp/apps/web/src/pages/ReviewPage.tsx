import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { PendingFileDto } from "@xmo/shared";
import { AlertTriangle, Check, Inbox, RefreshCw, RotateCcw, Settings, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, ConfirmDialog, EmptyState, Field, Input, Spinner } from "../components/ui";
import { api } from "../lib/api";
import { errorMessage, formatBytes, formatRecorded, formatRelative } from "../lib/format";
import { useInvalidateLibrary, usePendingFiles } from "../lib/queries";

function parsePerformers(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of text.split(/\s*[,&]\s*/)) {
    const name = part.trim().replace(/\s+/g, " ");
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function PendingRow({ item, onChanged }: { item: PendingFileDto; onChanged: () => void }) {
  const [title, setTitle] = useState(item.title);
  const [code, setCode] = useState(item.code);
  const [performersText, setPerformersText] = useState(item.performers.join(", "));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    setTitle(item.title);
    setCode(item.code);
    setPerformersText(item.performers.join(", "));
  }, [item.id, item.updatedAt]);

  const persist = async (
    patch: { title?: string; code?: string; performers?: string[] },
    label: string,
  ) => {
    setBusy(label);
    setError(null);
    try {
      await api.patchPending(item.id, patch);
      setSaved("Saved");
      window.setTimeout(() => setSaved(null), 1500);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const saveTitle = () => {
    const trimmed = title.trim();
    if (!trimmed) {
      setTitle(item.title);
      return;
    }
    if (trimmed !== item.title) void persist({ title: trimmed }, "title");
  };

  const saveCode = () => {
    const trimmed = code.trim();
    if (trimmed !== item.code) void persist({ code: trimmed }, "code");
  };

  const savePerformers = () => {
    const names = parsePerformers(performersText);
    if (JSON.stringify(names) !== JSON.stringify(item.performers)) {
      void persist({ performers: names }, "performers");
    }
  };

  const accept = async () => {
    const trimmedTitle = title.trim() || item.title;
    setBusy("accept");
    setError(null);
    try {
      await api.acceptPending(item.id, {
        title: trimmedTitle,
        code: code.trim(),
        performers: parsePerformers(performersText),
      });
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  };

  const ignore = async () => {
    setBusy("ignore");
    setError(null);
    try {
      await api.ignorePending(item.id);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  };

  const restore = async () => {
    setBusy("restore");
    setError(null);
    try {
      await api.restorePending(item.id);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  };

  const groups = Object.entries(item.groups);

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] text-zinc-500">#{item.id}</span>
            <span className="min-w-0 truncate text-sm font-medium text-zinc-100">
              {item.fileName}
            </span>
            {item.matched ? (
              <Badge color="#63e6be">Matched · {item.ruleName ?? "rule"}</Badge>
            ) : (
              <Badge color="#fbbf24">No match</Badge>
            )}
            {item.edited && <Badge>Edited</Badge>}
            {item.ignored && <Badge color="#fbbf24">Ignored</Badge>}
            {saved && (
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-mint">
                {saved}
              </span>
            )}
          </div>
          <div className="mt-0.5 break-all font-mono text-[10.5px] text-zinc-500" title={item.path}>
            {item.path}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-zinc-500">
            <span>{item.rootName ?? "Library"}</span>
            <span>{formatBytes(item.sizeBytes)}</span>
            <span>found {formatRelative(item.createdAt)}</span>
            {item.recordedAt && <span>recorded {formatRecorded(item.recordedAt)}</span>}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {item.ignored ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void restore()}
              disabled={busy !== null}
            >
              {busy === "restore" ? <Spinner /> : <RotateCcw className="h-3.5 w-3.5" />}
              Restore
            </Button>
          ) : (
            <>
              <Button
                variant="primary"
                size="sm"
                onClick={() => void accept()}
                disabled={busy !== null}
              >
                {busy === "accept" ? <Spinner /> : <Check className="h-3.5 w-3.5" />}
                Accept
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void ignore()}
                disabled={busy !== null}
              >
                {busy === "ignore" ? <Spinner /> : <X className="h-3.5 w-3.5" />}
                Ignore
              </Button>
            </>
          )}
        </div>
      </div>

      {!item.ignored && (
        <>
          {item.error && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{item.error}</span>
            </div>
          )}
          {error && (
            <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.6fr)]">
            <Field label="Video title">
              <Input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                onBlur={saveTitle}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                maxLength={300}
              />
            </Field>
            <Field label="Studio code">
              <Input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                onBlur={saveCode}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                placeholder="—"
                maxLength={120}
              />
            </Field>
            <Field label="Performers (comma or & separated)">
              <Input
                value={performersText}
                onChange={(event) => setPerformersText(event.target.value)}
                onBlur={savePerformers}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                placeholder="None"
              />
            </Field>
          </div>
          {groups.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-600">
                Captures
              </span>
              {groups.map(([key, value]) => (
                <span
                  key={key}
                  className="inline-flex max-w-full items-center gap-1 rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[10.5px] text-zinc-400"
                >
                  <span className="text-indigo-300/80">{key}</span>
                  <span className="text-zinc-600">=</span>
                  <span className="truncate text-zinc-300">{value || "∅"}</span>
                </span>
              ))}
            </div>
          )}
        </>
      )}
      {item.ignored && error && (
        <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {error}
        </div>
      )}
    </div>
  );
}

export function ReviewPage() {
  const qc = useQueryClient();
  const invalidate = useInvalidateLibrary();
  const [includeIgnored, setIncludeIgnored] = useState(false);
  const { data: items = [], isLoading } = usePendingFiles(includeIgnored);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [ignoreAllOpen, setIgnoreAllOpen] = useState(false);

  const pending = items.filter((item) => !item.ignored);
  const ignored = items.filter((item) => item.ignored);
  const matched = pending.filter((item) => item.matched);
  const unmatched = pending.filter((item) => !item.matched);

  const refresh = () => {
    invalidate();
    void qc.invalidateQueries({ queryKey: ["pending"] });
  };

  const flash = (message: string) => {
    setNote(message);
    window.setTimeout(() => setNote(null), 2500);
  };

  const acceptAll = async (onlyMatched: boolean) => {
    setBusy(onlyMatched ? "accept-matched" : "accept-all");
    setError(null);
    try {
      const result = await api.acceptAllPending({ onlyMatched });
      refresh();
      if (result.accepted > 0) {
        flash(`Accepted ${result.accepted} file${result.accepted === 1 ? "" : "s"} — importing…`);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const ignoreAll = async () => {
    setBusy("ignore-all");
    setError(null);
    try {
      const result = await api.ignoreAllPending();
      setIgnoreAllOpen(false);
      refresh();
      flash(`Ignored ${result.ignored} file${result.ignored === 1 ? "" : "s"}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const reparse = async () => {
    setBusy("reparse");
    setError(null);
    try {
      const result = await api.reparsePending();
      refresh();
      flash(`Re-applied mapping to ${result.updated} file${result.updated === 1 ? "" : "s"}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-6 pb-20 pt-5">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="mr-1">
            <h1 className="font-display text-[26px] font-semibold leading-none tracking-[-0.025em] text-[#f4efe6]">
              New files
            </h1>
            <div className="text-xs text-zinc-500">
              {isLoading ? "Loading…" : `${pending.length} pending · ${matched.length} matched`}
            </div>
          </div>
          <span className="flex-1" />
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-zinc-400">
            <input
              type="checkbox"
              checked={includeIgnored}
              onChange={(event) => setIncludeIgnored(event.target.checked)}
            />
            Show ignored{ignored.length > 0 && includeIgnored ? ` (${ignored.length})` : ""}
          </label>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void reparse()}
            disabled={busy !== null || pending.length === 0}
            title="Re-run the filename mapping rules on unedited pending files"
          >
            {busy === "reparse" ? <Spinner /> : <RefreshCw className="h-3.5 w-3.5" />}
            Re-apply mapping
          </Button>
          {matched.length > 0 && unmatched.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void acceptAll(true)}
              disabled={busy !== null}
            >
              {busy === "accept-matched" ? <Spinner /> : <Check className="h-3.5 w-3.5" />}
              Accept {matched.length} matched
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            onClick={() => void acceptAll(false)}
            disabled={busy !== null || pending.length === 0}
          >
            {busy === "accept-all" ? <Spinner /> : <Check className="h-3.5 w-3.5" />}
            Accept all{pending.length ? ` (${pending.length})` : ""}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIgnoreAllOpen(true)}
            disabled={busy !== null || pending.length === 0}
          >
            Ignore all
          </Button>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {note && (
          <div className="mb-4 rounded-lg border border-indigo-500/25 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-200">
            {note}
          </div>
        )}

        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface-2/60 px-3 py-2 text-xs text-zinc-500">
          <span className="leading-relaxed">
            Newly discovered files wait here so you can check their filename mapping before they
            join the library. Every accept creates the video, studio code and performers (as
            creators).
          </span>
          <span className="flex-1" />
          <Link
            to="/settings"
            className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200"
          >
            <Settings className="h-3.5 w-3.5" /> Mapping rules
          </Link>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Spinner className="h-6 w-6" />
          </div>
        ) : (
          <div className="space-y-3">
            {pending.length === 0 && (
              <div className="card">
                <EmptyState
                  icon={<Inbox className="h-6 w-6" />}
                  title="Nothing to review"
                  description={
                    <>
                      Scan a folder in{" "}
                      <Link to="/settings" className="text-indigo-300 hover:text-indigo-200">
                        Settings
                      </Link>{" "}
                      to discover new files. Files that appear here keep their parsed title, studio
                      code and performers until you accept or ignore them.
                    </>
                  }
                />
              </div>
            )}
            {pending.map((item) => (
              <PendingRow key={item.id} item={item} onChanged={refresh} />
            ))}

            {includeIgnored && ignored.length > 0 && (
              <div className="pt-4">
                <div className="label">Ignored files</div>
                <div className="space-y-3">
                  {ignored.map((item) => (
                    <PendingRow key={item.id} item={item} onChanged={refresh} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={ignoreAllOpen}
        onClose={() => setIgnoreAllOpen(false)}
        title="Ignore all new files"
        message={
          <>
            Ignore all <strong className="text-zinc-200">{pending.length}</strong> pending file
            {pending.length === 1 ? "" : "s"}? They will stay out of the library until you restore
            them from “Show ignored”.
          </>
        }
        confirmLabel="Ignore all"
        danger
        busy={busy === "ignore-all"}
        onConfirm={() => void ignoreAll()}
      />
    </div>
  );
}
