import { useQueryClient } from "@tanstack/react-query";
import {
  applyFilenameMapping,
  DEFAULT_PERFORMERS_SPLIT,
  type FilenameMappingRule,
  type JobDto,
  type LibraryRootDto,
  type SettingsDto,
  validateFilenameRule,
} from "@xmo/shared";
import {
  Activity,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  FileText,
  FolderOpen,
  FolderPlus,
  Plus,
  RefreshCw,
  Server,
  Trash2,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AccountPanel } from "../components/AccountPanel";
import {
  Badge,
  Button,
  ConfirmDialog,
  Field,
  Input,
  ProgressBar,
  Spinner,
  Textarea,
} from "../components/ui";
import { api } from "../lib/api";
import { useEventsState } from "../lib/events";
import { errorMessage, formatBytes, formatRelative } from "../lib/format";
import { useHealth, useJobs, useRoots, useSettings } from "../lib/queries";

const JOB_LABELS: Record<string, string> = {
  scan: "Library scan",
  ingest: "Importing new videos",
  "thumbs-backfill": "Rebuild thumbnails",
  "sprites-backfill": "Rebuild scrub previews",
  clean: "Clean caches",
  "move-misaka": "Move to Misaka",
  "trash-video": "Flag video for deletion",
  "delete-video": "Delete video",
  "empty-trash": "Empty trash",
  "delete-creator": "Delete creator",
};

const JOB_STATUS_STYLES: Record<string, string> = {
  done: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  running: "border-indigo-500/30 bg-indigo-500/10 text-indigo-300",
  queued: "border-zinc-500/30 bg-zinc-500/10 text-zinc-300",
  error: "border-red-500/30 bg-red-500/10 text-red-300",
  cancelled: "border-zinc-500/30 bg-zinc-500/10 text-zinc-400",
};

function StatusDot({ ok }: { ok: boolean }) {
  return ok ? (
    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
  ) : (
    <XCircle className="h-4 w-4 text-red-400" />
  );
}

function JobFileList({ files }: { files: string[] }) {
  if (files.length === 0) return null;
  return (
    <details className="group rounded-lg border border-line bg-surface-2/60">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-200">
        <ChevronRight className="h-3 w-3 shrink-0 transition-transform group-open:rotate-90" />
        Processing {files.length} file{files.length === 1 ? "" : "s"}
      </summary>
      <ul className="max-h-40 space-y-0.5 overflow-y-auto border-t border-line-soft px-2.5 py-1.5 font-mono text-[10.5px] text-zinc-400">
        {files.map((file, index) => (
          <li key={`${file}-${index}`} className="truncate" title={file}>
            {file}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function SettingsPage() {
  const qc = useQueryClient();
  const { activeJobs } = useEventsState();
  const { data: health } = useHealth();
  const { data: roots = [] } = useRoots();
  const { data: settings } = useSettings();
  const { data: jobs = [] } = useJobs(30);

  const [newPath, setNewPath] = useState("");
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [scanBusy, setScanBusy] = useState<number | "all" | null>(null);
  const [removing, setRemoving] = useState<LibraryRootDto | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [maintenanceBusy, setMaintenanceBusy] = useState<string | null>(null);
  const [budget, setBudget] = useState("");
  const [budgetNote, setBudgetNote] = useState<string | null>(null);
  const [ignoreText, setIgnoreText] = useState("");
  const [ignoreNote, setIgnoreNote] = useState<string | null>(null);
  const ignoreJoined = (settings?.ignorePatterns ?? []).join("\n");
  const [rules, setRules] = useState<FilenameMappingRule[]>([]);
  const [rulesNote, setRulesNote] = useState<string | null>(null);
  const [rulesError, setRulesError] = useState<string | null>(null);
  const [rulesSaving, setRulesSaving] = useState(false);
  const [sampleName, setSampleName] = useState("Jane Doe & John Smith - Beach Day - Acme.mp4");
  const rulesJson = JSON.stringify(settings?.filenameRules ?? []);

  useEffect(() => {
    if (settings) setBudget(String(settings.cacheBudgetMb));
  }, [settings?.cacheBudgetMb]);

  useEffect(() => {
    if (settings) setIgnoreText(ignoreJoined);
  }, [ignoreJoined]);

  useEffect(() => {
    if (settings) setRules(settings.filenameRules.map((rule) => ({ ...rule })));
  }, [rulesJson]);

  const refreshJobs = () => {
    void qc.invalidateQueries({ queryKey: ["jobs"] });
  };

  const addRoot = async () => {
    const trimmedPath = newPath.trim();
    if (!trimmedPath || adding) return;
    setAdding(true);
    setAddError(null);
    try {
      await api.addRoot({ path: trimmedPath, name: newName.trim() || undefined });
      setNewPath("");
      setNewName("");
      void qc.invalidateQueries({ queryKey: ["roots"] });
      refreshJobs();
    } catch (err) {
      setAddError(errorMessage(err));
    } finally {
      setAdding(false);
    }
  };

  const startScan = async (rootId?: number) => {
    setActionError(null);
    setScanBusy(rootId ?? "all");
    try {
      await api.scan(rootId !== undefined ? { rootId } : undefined);
      refreshJobs();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setScanBusy(null);
    }
  };

  const confirmRemoveRoot = async () => {
    if (!removing) return;
    setRemoveBusy(true);
    setActionError(null);
    try {
      await api.deleteRoot(removing.id);
      setRemoving(null);
      void qc.invalidateQueries({ queryKey: ["roots"] });
      void qc.invalidateQueries({ queryKey: ["videos"] });
      void qc.invalidateQueries({ queryKey: ["video"] });
      refreshJobs();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setRemoveBusy(false);
    }
  };

  const runMaintenance = async (task: "thumbs" | "sprites" | "clean") => {
    setActionError(null);
    setMaintenanceBusy(task);
    try {
      await api.maintenance(task);
      refreshJobs();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setMaintenanceBusy(null);
    }
  };

  const patchSettings = async (patch: Partial<SettingsDto>) => {
    setActionError(null);
    try {
      await api.updateSettings(patch);
      void qc.invalidateQueries({ queryKey: ["settings"] });
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const updateRule = (id: string, patch: Partial<FilenameMappingRule>) => {
    setRules((prev) => prev.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)));
  };

  const addRule = () => {
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `rule-${Date.now()}`;
    setRules((prev) => [
      ...prev,
      {
        id,
        name: "New rule",
        enabled: true,
        regex: "",
        titleTemplate: "$<title>",
        codeTemplate: "",
        performersTemplate: "",
        performersSplit: DEFAULT_PERFORMERS_SPLIT,
      },
    ]);
  };

  const removeRule = (id: string) => {
    setRules((prev) => prev.filter((rule) => rule.id !== id));
  };

  const saveRules = async () => {
    setRulesError(null);
    const normalized: FilenameMappingRule[] = [];
    for (let index = 0; index < rules.length; index++) {
      const rule = rules[index]!;
      const name = rule.name.trim();
      if (!name) {
        setRulesError(`Rule ${index + 1}: name is required`);
        return;
      }
      const error = validateFilenameRule(rule);
      if (error) {
        setRulesError(`${name}: ${error}`);
        return;
      }
      normalized.push({ ...rule, name });
    }
    if (JSON.stringify(normalized) === JSON.stringify(settings?.filenameRules ?? [])) {
      setRulesNote(null);
      return;
    }
    setRulesSaving(true);
    try {
      await api.updateSettings({ filenameRules: normalized });
      void qc.invalidateQueries({ queryKey: ["settings"] });
      void qc.invalidateQueries({ queryKey: ["pending"] });
      setRulesNote("Saved");
      window.setTimeout(() => setRulesNote(null), 2000);
    } catch (err) {
      setRulesError(errorMessage(err));
    } finally {
      setRulesSaving(false);
    }
  };

  const mappingPreview = applyFilenameMapping(sampleName.trim() || "untitled.mp4", rules);

  const saveBudget = async () => {
    const value = Number(budget);
    if (!Number.isFinite(value) || value < 128 || value > 65536) {
      setBudgetNote("Enter a number between 128 and 65536 MB");
      return;
    }
    if (settings && Math.round(value) === settings.cacheBudgetMb) {
      setBudgetNote(null);
      return;
    }
    await patchSettings({ cacheBudgetMb: Math.round(value) });
    setBudgetNote("Saved");
    window.setTimeout(() => setBudgetNote(null), 2000);
  };

  const saveIgnorePatterns = async () => {
    const lines = [
      ...new Set(
        ignoreText
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
      ),
    ];
    const current = settings?.ignorePatterns ?? [];
    if (JSON.stringify(lines) === JSON.stringify(current)) {
      setIgnoreNote(null);
      return;
    }
    await patchSettings({ ignorePatterns: lines });
    setIgnoreNote("Saved");
    window.setTimeout(() => setIgnoreNote(null), 2000);
  };

  const cancelJob = async (job: JobDto) => {
    try {
      await api.cancelJob(job.id);
      refreshJobs();
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-6 px-6 pb-20 pt-5">
        <div>
          <h1 className="font-display text-[26px] font-semibold leading-none tracking-[-0.025em] text-[#f4efe6]">
            Settings
          </h1>
          <div className="text-xs text-zinc-500">
            Account, API keys, library folders, background jobs, playback caches and server status.
          </div>
        </div>

        {actionError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{actionError}</span>
            <button type="button" onClick={() => setActionError(null)} aria-label="Dismiss">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {activeJobs.map((job) => (
          <div key={job.id} className="card space-y-2 p-4">
            <div className="flex items-center gap-2 text-sm">
              <Spinner className="h-4 w-4 text-indigo-300" />
              <span className="font-medium text-zinc-100">{JOB_LABELS[job.type] ?? job.type}</span>
              <span className="text-xs text-zinc-500">{Math.round(job.progress * 100)}%</span>
              <span className="flex-1" />
              <Button variant="ghost" size="sm" onClick={() => void cancelJob(job)}>
                Cancel
              </Button>
            </div>
            <ProgressBar value={job.progress} />
            <div className="text-xs text-zinc-400">{job.message}</div>
            <JobFileList files={job.files} />
          </div>
        ))}

        {/* Server status */}
        <section className="card p-4">
          <div className="mb-3 flex items-center gap-2">
            <Server className="h-4 w-4 text-indigo-300" />
            <h2 className="text-sm font-semibold text-zinc-100">Server</h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-line bg-surface-2 p-3">
              <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <StatusDot ok={Boolean(health?.ffmpeg.available)} /> FFmpeg
              </div>
              <div className="truncate text-xs text-zinc-300" title={health?.ffmpeg.version ?? ""}>
                {health?.ffmpeg.available ? (health.ffmpeg.version ?? "available") : "not found"}
              </div>
            </div>
            <div className="rounded-lg border border-line bg-surface-2 p-3">
              <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <StatusDot ok={Boolean(health?.ffprobe.available)} /> FFprobe
              </div>
              <div className="truncate text-xs text-zinc-300" title={health?.ffprobe.version ?? ""}>
                {health?.ffprobe.available ? (health.ffprobe.version ?? "available") : "not found"}
              </div>
            </div>
            <div className="rounded-lg border border-line bg-surface-2 p-3">
              <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <Activity className="h-3.5 w-3.5 text-indigo-300" /> Database
              </div>
              <div className="text-xs text-zinc-300">
                SQLite · schema v{health?.dbVersion ?? "?"}
              </div>
            </div>
            <div className="rounded-lg border border-line bg-surface-2 p-3">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                xmo-ruto
              </div>
              <div className="text-xs text-zinc-300">version {health?.version ?? "0.1.0"}</div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-lg border border-line bg-surface-2 p-3">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Library size
              </div>
              <div className="text-xs text-zinc-300">
                {formatBytes(health?.storage.totalBytes)} total
              </div>
            </div>
            <div className="rounded-lg border border-line bg-surface-2 p-3">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                B2
              </div>
              <div className="text-xs text-zinc-300">{formatBytes(health?.storage.b2Bytes)}</div>
            </div>
            <div className="rounded-lg border border-line bg-surface-2 p-3">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Misaka
              </div>
              <div className="text-xs text-zinc-300">
                {formatBytes(health?.storage.misakaBytes)}
              </div>
            </div>
            <div className="rounded-lg border border-line bg-surface-2 p-3">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Hentai
              </div>
              <div className="text-xs text-zinc-300">
                {formatBytes(health?.storage.hentaiBytes)}
              </div>
            </div>
            <div className="rounded-lg border border-line bg-surface-2 p-3">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                JAV
              </div>
              <div className="text-xs text-zinc-300">{formatBytes(health?.storage.javBytes)}</div>
            </div>
          </div>
          {health && (!health.ffmpeg.available || !health.ffprobe.available) && (
            <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
              FFmpeg/FFprobe could not be started. Install FFmpeg and make sure it is on PATH, or
              set <code className="rounded bg-black/30 px-1">XMO_FFMPEG_PATH</code> and{" "}
              <code className="rounded bg-black/30 px-1">XMO_FFPROBE_PATH</code> when launching the
              server.
            </div>
          )}
        </section>

        {/* Account, API keys and Android releases */}
        <AccountPanel />

        {/* Library folders */}
        <section className="card p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <FolderOpen className="h-4 w-4 text-indigo-300" />
            <h2 className="text-sm font-semibold text-zinc-100">Library folders</h2>
            <span className="text-xs text-zinc-500">
              {roots.length} folder{roots.length === 1 ? "" : "s"}
            </span>
            <span className="flex-1" />
            <Button
              variant="primary"
              size="sm"
              onClick={() => void startScan()}
              disabled={scanBusy !== null || roots.length === 0}
            >
              {scanBusy === "all" ? <Spinner /> : <RefreshCw className="h-3.5 w-3.5" />}
              Scan all
            </Button>
          </div>

          <div className="mb-3 flex flex-wrap items-end gap-2">
            <div className="min-w-[220px] flex-1">
              <span className="label">Folder path</span>
              <Input
                value={newPath}
                onChange={(event) => setNewPath(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void addRoot();
                }}
                placeholder={"E:\\Videos  or  /media/videos"}
                spellCheck={false}
              />
            </div>
            <div className="w-44">
              <span className="label">Name (optional)</span>
              <Input
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void addRoot();
                }}
                placeholder="My videos"
              />
            </div>
            <Button
              variant="primary"
              onClick={() => void addRoot()}
              disabled={!newPath.trim() || adding}
            >
              {adding ? <Spinner /> : <FolderPlus className="h-4 w-4" />}
              Add folder
            </Button>
          </div>
          {addError && <div className="mb-3 text-sm text-red-400">{addError}</div>}

          {roots.length === 0 ? (
            <div className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-xs leading-relaxed text-zinc-500">
              Add folders that contain videos. Folders are scanned recursively and never modified —
              thumbnails, scrub previews and playback caches live in the data directory. Files can
              be excluded with a <code className="rounded bg-surface-3 px-1">.xmoignore</code> file
              at the folder root.
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-line">
              {roots.map((root) => (
                <div
                  key={root.id}
                  className="flex flex-wrap items-center gap-3 border-b border-line-soft px-3 py-2.5 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-zinc-100">
                        {root.name}
                      </span>
                      {root.kind === "misaka" && <Badge color="#63e6be">Misaka</Badge>}
                      {root.videoCount ? (
                        <Badge>
                          {root.videoCount} file{root.videoCount === 1 ? "" : "s"}
                        </Badge>
                      ) : null}
                      {root.missingCount ? (
                        <Badge color="#fbbf24">{root.missingCount} missing</Badge>
                      ) : null}
                    </div>
                    <div className="mt-0.5 break-all font-mono text-[11px] text-zinc-500">
                      {root.path}
                      {root.kind === "misaka" && " · managed destination for Move to Misaka"}
                    </div>
                  </div>
                  {root.kind !== "misaka" && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void startScan(root.id)}
                        disabled={scanBusy !== null}
                        title="Scan this folder"
                      >
                        {scanBusy === root.id ? <Spinner /> : <RefreshCw className="h-3.5 w-3.5" />}
                        Scan
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setRemoving(root)}
                        title="Remove folder"
                        aria-label={`Remove ${root.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-zinc-500 hover:text-red-400" />
                      </Button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Maintenance */}
        <section className="card p-4">
          <div className="mb-3 flex items-center gap-2">
            <Wrench className="h-4 w-4 text-indigo-300" />
            <h2 className="text-sm font-semibold text-zinc-100">Maintenance</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void runMaintenance("thumbs")}
              disabled={maintenanceBusy !== null}
            >
              {maintenanceBusy === "thumbs" && <Spinner />}
              Rebuild thumbnails
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void runMaintenance("sprites")}
              disabled={maintenanceBusy !== null}
            >
              {maintenanceBusy === "sprites" && <Spinner />}
              Rebuild scrub previews
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void runMaintenance("clean")}
              disabled={maintenanceBusy !== null}
            >
              {maintenanceBusy === "clean" && <Spinner />}
              Clean caches
            </Button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-zinc-500">
            Rebuild jobs only process videos whose thumbnail or scrub preview is missing or failed.
            Cache cleanup removes unreferenced thumbnails/sprites and enforces the playback cache
            budget below.
          </p>
        </section>

        {/* Filename mapping */}
        <section className="card p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <FileText className="h-4 w-4 text-indigo-300" />
            <h2 className="text-sm font-semibold text-zinc-100">Filename mapping</h2>
            <span className="text-xs text-zinc-500">
              {rules.length} rule{rules.length === 1 ? "" : "s"}
            </span>
            <span className="flex-1" />
            {rulesNote && (
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-indigo-300">
                {rulesNote}
              </span>
            )}
            <Button variant="secondary" size="sm" onClick={addRule}>
              <Plus className="h-3.5 w-3.5" /> Add rule
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void saveRules()}
              disabled={rulesSaving}
            >
              {rulesSaving ? <Spinner /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              Save rules
            </Button>
          </div>

          <div className="space-y-3">
            {rules.length === 0 && (
              <div className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-xs text-zinc-500">
                No mapping rules yet — newly discovered files use the built-in title/date parser.
              </div>
            )}
            {rules.map((rule, index) => (
              <div key={rule.id} className="rounded-lg border border-line bg-surface-2 p-3">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(event) => updateRule(rule.id, { enabled: event.target.checked })}
                    aria-label={`Enable ${rule.name || `rule ${index + 1}`}`}
                  />
                  <Input
                    value={rule.name}
                    onChange={(event) => updateRule(rule.id, { name: event.target.value })}
                    className="h-8 max-w-xs flex-1"
                    placeholder={`Rule ${index + 1} name`}
                    maxLength={120}
                  />
                  <span className="flex-1" />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => removeRule(rule.id)}
                    title="Remove rule"
                    aria-label={`Remove ${rule.name || `rule ${index + 1}`}`}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-zinc-500 hover:text-red-400" />
                  </Button>
                </div>
                <div className="grid gap-3 lg:grid-cols-2">
                  <Field label="Filename regex">
                    <Textarea
                      rows={2}
                      value={rule.regex}
                      onChange={(event) => updateRule(rule.id, { regex: event.target.value })}
                      spellCheck={false}
                      className="font-mono text-xs"
                      placeholder={"^(?<performers>.+?)\\s+-\\s+(?<title>.+?)$"}
                    />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Video title">
                      <Input
                        value={rule.titleTemplate}
                        onChange={(event) =>
                          updateRule(rule.id, { titleTemplate: event.target.value })
                        }
                        className="font-mono text-xs"
                        placeholder="$<performers> - $<title>"
                      />
                    </Field>
                    <Field label="Studio code">
                      <Input
                        value={rule.codeTemplate}
                        onChange={(event) =>
                          updateRule(rule.id, { codeTemplate: event.target.value })
                        }
                        className="font-mono text-xs"
                        placeholder="$<studio>"
                      />
                    </Field>
                    <Field label="Performers">
                      <Input
                        value={rule.performersTemplate}
                        onChange={(event) =>
                          updateRule(rule.id, { performersTemplate: event.target.value })
                        }
                        className="font-mono text-xs"
                        placeholder="$<performers>"
                      />
                    </Field>
                    <Field label="Split performers by">
                      <Input
                        value={rule.performersSplit}
                        onChange={(event) =>
                          updateRule(rule.id, { performersSplit: event.target.value })
                        }
                        className="font-mono text-xs"
                        placeholder={DEFAULT_PERFORMERS_SPLIT}
                      />
                    </Field>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {rulesError && <div className="mt-3 text-sm text-red-400">{rulesError}</div>}
          <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
            The regex runs against the filename without its extension. Templates reference named
            capture groups as <code className="font-mono">$&lt;name&gt;</code>; performers are split
            by the pattern (default <code className="font-mono">\s*[,&amp;]\s*</code>) into
            creators, and the studio code is stored on the video. Rules are tried in order and the
            first enabled match wins; unmatched files fall back to the built-in parser.
          </p>

          <div className="mt-4 rounded-lg border border-line bg-surface-2 p-3">
            <div className="label">Test a filename</div>
            <Input
              value={sampleName}
              onChange={(event) => setSampleName(event.target.value)}
              className="font-mono text-xs"
              spellCheck={false}
              placeholder="Performers - Title - Studio.mp4"
            />
            <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                  Matching rule
                </div>
                <div className={mappingPreview.matched ? "text-mint" : "text-amber-300"}>
                  {mappingPreview.matched
                    ? (mappingPreview.ruleName ?? "Matched")
                    : "No match (fallback)"}
                </div>
              </div>
              <div className="min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                  Title
                </div>
                <div className="truncate text-zinc-200" title={mappingPreview.title}>
                  {mappingPreview.title}
                </div>
              </div>
              <div className="min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                  Studio code
                </div>
                <div className="truncate text-zinc-200">{mappingPreview.code || "—"}</div>
              </div>
              <div className="min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                  Performers
                </div>
                <div className="flex flex-wrap gap-1">
                  {mappingPreview.performers.length === 0
                    ? "None"
                    : mappingPreview.performers.map((name) => (
                        <span key={name} className="chip">
                          {name}
                        </span>
                      ))}
                </div>
              </div>
            </div>
            {mappingPreview.error && (
              <div className="mt-2 text-xs text-amber-300">{mappingPreview.error}</div>
            )}
          </div>
        </section>

        {/* Preferences */}
        <section className="card p-4">
          <div className="mb-3 flex items-center gap-2">
            <Server className="h-4 w-4 text-indigo-300" />
            <h2 className="text-sm font-semibold text-zinc-100">Preferences</h2>
          </div>
          <div className="space-y-3">
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-surface-2 p-3">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={settings?.reviewNewFiles ?? true}
                onChange={(event) => void patchSettings({ reviewNewFiles: event.target.checked })}
              />
              <span>
                <span className="block text-sm font-medium text-zinc-100">
                  Review new files before adding them
                </span>
                <span className="block text-xs text-zinc-500">
                  Newly discovered files wait on the Review page with their mapped title, studio
                  code and performers. Turn this off to import them automatically with the filename
                  rules above.
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-surface-2 p-3">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={settings?.watchEnabled ?? false}
                onChange={(event) => void patchSettings({ watchEnabled: event.target.checked })}
              />
              <span>
                <span className="block text-sm font-medium text-zinc-100">
                  Watch folders for changes
                </span>
                <span className="block text-xs text-zinc-500">
                  Automatically rescan a few seconds after files are added, changed or removed.
                  Manual scans always work.
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-surface-2 p-3">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={settings?.autoplay ?? false}
                onChange={(event) => void patchSettings({ autoplay: event.target.checked })}
              />
              <span>
                <span className="block text-sm font-medium text-zinc-100">Autoplay videos</span>
                <span className="block text-xs text-zinc-500">
                  Start playback automatically when opening a video page (browsers may still block
                  unmuted autoplay).
                </span>
              </span>
            </label>
            <div className="flex flex-wrap items-end gap-2 rounded-lg border border-line bg-surface-2 p-3">
              <div>
                <span className="label">Playback cache budget (MB)</span>
                <Input
                  type="number"
                  min={128}
                  max={65536}
                  value={budget}
                  onChange={(event) => setBudget(event.target.value)}
                  onBlur={() => void saveBudget()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                  }}
                  className="w-44"
                />
              </div>
              {budgetNote && <span className="pb-2 text-xs text-zinc-400">{budgetNote}</span>}
              <span className="flex-1" />
              <span className="max-w-md pb-1 text-[11px] leading-relaxed text-zinc-500">
                Oldest HLS remux/transcode caches are evicted first once this limit is exceeded.
              </span>
            </div>
            <div className="rounded-lg border border-line bg-surface-2 p-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="label mb-0">Extra ignore patterns</span>
                {ignoreNote && (
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-indigo-300">
                    {ignoreNote}
                  </span>
                )}
              </div>
              <Textarea
                value={ignoreText}
                onChange={(event) => setIgnoreText(event.target.value)}
                onBlur={() => void saveIgnorePatterns()}
                rows={3}
                spellCheck={false}
                placeholder={"*.recording.mkv\nincoming/\n*_preview.mp4"}
                className="mt-2 font-mono text-xs"
              />
              <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
                One glob per line, matched against file and folder names or paths relative to a
                library folder (same syntax as <code className="font-mono">.xmoignore</code>). The
                scanner and folder watcher always skip partial files such as{" "}
                <code className="font-mono">*.part</code>,{" "}
                <code className="font-mono">*.part.*</code>,{" "}
                <code className="font-mono">*.tmp*</code>,{" "}
                <code className="font-mono">*.partial*</code>,{" "}
                <code className="font-mono">*.crdownload</code>,{" "}
                <code className="font-mono">*.filepart</code>,{" "}
                <code className="font-mono">*.aria2</code>, <code className="font-mono">*.!qB</code>
                , <code className="font-mono">*.bc!</code> and{" "}
                <code className="font-mono">*.xltd</code>.
              </p>
            </div>
          </div>
        </section>

        {/* Jobs */}
        <section className="card p-4">
          <div className="mb-3 flex items-center gap-2">
            <Activity className="h-4 w-4 text-indigo-300" />
            <h2 className="text-sm font-semibold text-zinc-100">Recent jobs</h2>
          </div>
          {jobs.length === 0 ? (
            <div className="py-4 text-center text-xs text-zinc-500">No jobs yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="table-head">
                  <tr>
                    <th>Job</th>
                    <th>Status</th>
                    <th>Details</th>
                    <th>Started</th>
                    <th className="w-16" />
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((job) => (
                    <tr key={job.id} className="border-b border-line-soft last:border-b-0">
                      <td className="whitespace-nowrap px-3 py-2">
                        <span className="font-medium text-zinc-200">
                          {JOB_LABELS[job.type] ?? job.type}
                        </span>
                        <span className="ml-1.5 text-zinc-600">#{job.id}</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span
                          className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${
                            JOB_STATUS_STYLES[job.status] ?? JOB_STATUS_STYLES.queued
                          }`}
                        >
                          {job.status}
                        </span>
                      </td>
                      <td className="min-w-[200px] px-3 py-2">
                        <div className="text-zinc-300">
                          {job.status === "error" ? job.error || job.message : job.message}
                        </div>
                        {job.status === "running" && (
                          <ProgressBar value={job.progress} className="mt-1.5 max-w-xs" />
                        )}
                        {job.status === "running" && job.files.length > 0 && (
                          <div className="mt-1.5 max-w-md">
                            <JobFileList files={job.files} />
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-zinc-500">
                        {job.startedAt
                          ? formatRelative(job.startedAt)
                          : formatRelative(job.createdAt)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {(job.status === "running" || job.status === "queued") && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void cancelJob(job)}
                            title="Cancel job"
                          >
                            Cancel
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title="Remove library folder"
        message={
          <>
            Stop scanning <strong className="text-zinc-200">{removing?.name}</strong>? Videos from
            this folder stay in the catalog but are marked as missing, and none of your files are
            deleted. Re-add the folder later and rescan to restore them.
          </>
        }
        confirmLabel="Remove folder"
        danger
        busy={removeBusy}
        onConfirm={() => void confirmRemoveRoot()}
      />
    </div>
  );
}
