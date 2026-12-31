import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { JobDto, MisakaMoveDto, MisakaMoveStatus, MisakaRecoveryReportDto } from "@xmo/shared";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button, cn, ProgressBar, Spinner } from "../components/ui";
import { api } from "../lib/api";
import { errorMessage, formatBytes, formatRelative } from "../lib/format";
import { useInvalidateLibrary, useMisakaOverview } from "../lib/queries";

const JOB_STATUS_STYLES: Record<string, string> = {
  queued: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  running: "border-indigo-500/30 bg-indigo-500/10 text-indigo-200",
  done: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  error: "border-red-500/30 bg-red-500/10 text-red-300",
  cancelled: "border-line bg-surface-2 text-zinc-400",
};

const MOVE_STATUS_STYLES: Record<MisakaMoveStatus, string> = {
  pending: "border-line bg-surface-2 text-zinc-400",
  copying: "border-indigo-500/30 bg-indigo-500/10 text-indigo-200",
  copied: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  relocated: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  done: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  failed: "border-red-500/30 bg-red-500/10 text-red-300",
  cancelled: "border-line bg-surface-2 text-zinc-400",
};

const ACTIVE_MOVE_STATUSES = new Set<MisakaMoveStatus>([
  "pending",
  "copying",
  "copied",
  "relocated",
]);

function StatusBadge({ status, style }: { status: string; style: Record<string, string> }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em]",
        style[status] ?? "border-line bg-surface-2 text-zinc-400",
      )}
    >
      {status}
    </span>
  );
}

function MoveRow({ move }: { move: MisakaMoveDto }) {
  return (
    <tr className="border-b border-line-soft last:border-b-0 align-top">
      <td className="px-3 py-2">
        <Link
          to="/videos/$id"
          params={{ id: String(move.videoId) }}
          className="font-medium text-zinc-200 hover:text-indigo-300"
        >
          {move.title || `Video #${move.videoId}`}
        </Link>
        <div className="text-[10.5px] text-zinc-600">
          file #{move.fileId} · {formatBytes(move.sizeBytes)}
        </div>
      </td>
      <td className="max-w-[320px] px-3 py-2">
        <div className="truncate font-mono text-[10.5px] text-zinc-400" title={move.sourcePath}>
          {move.sourcePath}
        </div>
        <div
          className="mt-0.5 flex items-center gap-1 truncate font-mono text-[10.5px] text-zinc-500"
          title={move.destinationPath ?? undefined}
        >
          <ArrowRight className="h-3 w-3 shrink-0" />
          <span className="truncate">
            {move.destinationPath ?? (move.status === "pending" ? "waiting for destination" : "—")}
          </span>
        </div>
        {move.error && (
          <div
            className={cn(
              "mt-1 break-words text-[11px]",
              move.status === "done" ? "text-amber-300" : "text-red-300",
            )}
          >
            {move.status === "done" ? `Warning: ${move.error}` : move.error}
          </div>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2">
        <StatusBadge status={move.status} style={MOVE_STATUS_STYLES} />
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-right text-[10.5px] text-zinc-500">
        {move.finishedAt
          ? formatRelative(move.finishedAt)
          : move.startedAt
            ? formatRelative(move.startedAt)
            : "—"}
      </td>
    </tr>
  );
}

function MoveJobCard({
  job,
  moves,
  onCancel,
  cancelling,
}: {
  job: JobDto;
  moves: MisakaMoveDto[];
  onCancel: () => void;
  cancelling: boolean;
}) {
  const active = job.status === "queued" || job.status === "running";
  const done = moves.filter((move) => move.status === "done").length;
  const failed = moves.filter((move) => move.status === "failed").length;
  const cancelled = moves.filter((move) => move.status === "cancelled").length;
  const inFlight = moves.filter((move) => ACTIVE_MOVE_STATUSES.has(move.status)).length;
  const bytesTotal = moves.reduce((sum, move) => sum + move.sizeBytes, 0);
  const bytesDone = moves
    .filter((move) => move.status === "done")
    .reduce((sum, move) => sum + move.sizeBytes, 0);
  const hasProblems = failed > 0 || cancelled > 0 || (job.status === "error" && moves.length > 0);

  return (
    <div className={cn("card p-4", active && "border-indigo-500/30")}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] text-zinc-500">#{job.id}</span>
            <StatusBadge status={job.status} style={JOB_STATUS_STYLES} />
            {active && <Spinner className="h-3.5 w-3.5 text-indigo-300" />}
            {job.status === "done" && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
            {job.status === "error" && <XCircle className="h-4 w-4 text-red-400" />}
            <span className="text-xs text-zinc-500">
              started {formatRelative(job.startedAt ?? job.createdAt)}
              {job.finishedAt ? ` · finished ${formatRelative(job.finishedAt)}` : ""}
            </span>
          </div>
          <div className="mt-1 text-sm text-zinc-200">{job.message || job.status}</div>
          {job.status === "error" && job.error && (
            <div className="mt-1 break-words rounded-md border border-red-500/25 bg-red-500/10 px-2 py-1 text-xs text-red-300">
              {job.error}
            </div>
          )}
          {moves.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-zinc-400">
              <span>
                {done}/{moves.length} files done
              </span>
              {inFlight > 0 && <span className="text-indigo-300">{inFlight} in progress</span>}
              {failed > 0 && <span className="text-red-300">{failed} failed</span>}
              {cancelled > 0 && <span className="text-zinc-500">{cancelled} cancelled</span>}
              <span>
                {formatBytes(bytesDone)} / {formatBytes(bytesTotal)}
              </span>
            </div>
          )}
        </div>
        {active && (
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={cancelling}>
            {cancelling ? <Spinner /> : null}
            Cancel
          </Button>
        )}
      </div>

      <ProgressBar value={job.status === "done" ? 1 : job.progress} className="mt-3" />

      {job.files.length > 0 && (
        <div className="mt-2 break-all rounded-md border border-line-soft bg-surface-2/50 px-2 py-1.5 font-mono text-[10.5px] text-zinc-400">
          {job.files.map((file) => (
            <div key={file}>{file}</div>
          ))}
        </div>
      )}

      {moves.length > 0 && (
        <details className="mt-3" open={active || hasProblems}>
          <summary className="cursor-pointer select-none font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500 hover:text-zinc-300">
            Files ({moves.length}) — done {done}
            {failed > 0 ? ` · failed ${failed}` : ""}
            {cancelled > 0 ? ` · cancelled ${cancelled}` : ""}
          </summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="table-head">
                <tr>
                  <th>Video</th>
                  <th>Source → Misaka</th>
                  <th>Status</th>
                  <th className="text-right">Time</th>
                </tr>
              </thead>
              <tbody>
                {moves.map((move) => (
                  <MoveRow key={move.id} move={move} />
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

function RecoveryCard({
  report,
  checking,
  onCheck,
}: {
  report: MisakaRecoveryReportDto | null;
  checking: boolean;
  onCheck: () => void;
}) {
  const stats = report
    ? [
        ["Temp files removed", report.tempFilesRemoved],
        ["Moves completed", report.movesCompleted],
        ["Stray copies removed", report.strayCopiesRemoved],
        ["Leftover sources removed", report.leftoverSourcesRemoved],
        ["Hashes checked", report.hashChecked],
        ["Hash failures", report.hashFailures],
      ]
    : [];

  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <ShieldCheck
          className={cn(
            "h-4 w-4",
            !report ? "text-zinc-500" : report.ok ? "text-mint" : "text-amber-400",
          )}
        />
        <h2 className="text-sm font-semibold text-zinc-100">Safety checks</h2>
        {report && (
          <span
            className={cn(
              "inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em]",
              report.ok
                ? "border-mint/30 bg-mint/10 text-mint"
                : "border-amber-500/30 bg-amber-500/10 text-amber-300",
            )}
          >
            {report.ok
              ? "healthy"
              : `${report.issues.length} issue${report.issues.length === 1 ? "" : "s"}`}
          </span>
        )}
        <span className="flex-1" />
        <Button variant="secondary" size="sm" onClick={onCheck} disabled={checking}>
          {checking ? <Spinner /> : <RefreshCw className="h-3.5 w-3.5" />}
          Run checks
        </Button>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">
        Runs automatically on server startup and on demand. It removes partial temp files, verifies
        copied files against the stored quick hash, completes or rolls back interrupted moves, and
        deletes leftover source (B2) copies only after verification.
      </p>
      {report ? (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {stats.map(([label, value]) => (
              <div
                key={String(label)}
                className="rounded-lg border border-line-soft bg-surface-2/50 px-2.5 py-2"
              >
                <div className="font-mono text-[16px] font-semibold tabular-nums text-zinc-100">
                  {String(value)}
                </div>
                <div className="text-[10px] uppercase tracking-[0.06em] text-zinc-500">{label}</div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-500">
            <Clock className="h-3 w-3" />
            Last run {formatRelative(report.ranAt)} ({report.reason})
          </div>
          {report.issues.length > 0 && (
            <div className="mt-3 rounded-lg border border-red-500/25 bg-red-500/10 p-2.5">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-red-300">
                <AlertTriangle className="h-3.5 w-3.5" /> Issues
              </div>
              <ul className="space-y-1 text-[11px] leading-relaxed text-red-200/90">
                {report.issues.map((issue, index) => (
                  <li key={index} className="break-words">
                    {issue}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {report.actions.length > 0 && (
            <details className="mt-3" open={report.actions.length <= 4}>
              <summary className="cursor-pointer select-none font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500 hover:text-zinc-300">
                Recovery actions ({report.actions.length})
              </summary>
              <ul className="mt-1.5 space-y-1 text-[11px] leading-relaxed text-zinc-400">
                {report.actions.map((action, index) => (
                  <li key={index} className="break-words">
                    {action}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      ) : (
        <div className="mt-3 text-xs text-zinc-500">No checks recorded yet.</div>
      )}
    </section>
  );
}

export function MisakaPage() {
  const qc = useQueryClient();
  const invalidate = useInvalidateLibrary();
  const overviewQuery = useMisakaOverview();
  const overview = overviewQuery.data;
  const [checking, setChecking] = useState(false);
  const [cancelling, setCancelling] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const movesByJob = useMemo(() => {
    const map = new Map<number, MisakaMoveDto[]>();
    for (const move of overview?.moves ?? []) {
      const list = map.get(move.jobId) ?? [];
      list.push(move);
      map.set(move.jobId, list);
    }
    return map;
  }, [overview?.moves]);

  const jobs = overview?.jobs ?? [];
  const activeJobs = jobs.filter((job) => job.status === "queued" || job.status === "running");
  const historyJobs = jobs.filter((job) => job.status !== "queued" && job.status !== "running");

  const runChecks = async () => {
    setChecking(true);
    setActionError(null);
    try {
      await api.runMisakaCheck();
      invalidate();
      void qc.invalidateQueries({ queryKey: ["misakaStatus"] });
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setChecking(false);
    }
  };

  const cancelJob = async (job: JobDto) => {
    setCancelling(job.id);
    setActionError(null);
    try {
      await api.cancelJob(job.id);
      invalidate();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setCancelling(null);
    }
  };

  const queryError = overviewQuery.error ? errorMessage(overviewQuery.error) : null;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-6 pb-20 pt-5">
        <div className="mb-4">
          <h1 className="font-display text-[26px] font-semibold leading-none tracking-[-0.025em] text-[#f4efe6]">
            Misaka
          </h1>
          <div className="text-xs text-zinc-500">
            Local keeper storage on the server — move progress, recovery checks and recent moves.
          </div>
        </div>

        {(actionError || queryError) && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{actionError ?? queryError}</span>
          </div>
        )}

        {overviewQuery.isLoading && !overview ? (
          <div className="flex justify-center py-16">
            <Spinner className="h-6 w-6" />
          </div>
        ) : !overview ? null : (
          <div className="space-y-4">
            {!overview.status.configured ? (
              <div className="card p-5">
                <div className="flex items-start gap-3">
                  <HardDrive className="mt-0.5 h-5 w-5 shrink-0 text-zinc-500" />
                  <div>
                    <div className="text-sm font-medium text-zinc-100">
                      Misaka storage is not configured
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                      Set <code className="font-mono text-zinc-300">XMO_MISAKA_DIR</code> to a
                      writable local folder (prod mounts{" "}
                      <code className="font-mono text-zinc-300">/home/apps/media/private</code> at{" "}
                      <code className="font-mono text-zinc-300">/media/misaka</code>) to enable Move
                      to Misaka and its progress page.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <HardDrive className="h-4 w-4 text-mint" />
                  <span className="text-sm font-semibold text-zinc-100">Misaka folder</span>
                  <span className="inline-flex items-center rounded-md border border-mint/30 bg-mint/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-mint">
                    configured
                  </span>
                </div>
                <div className="mt-1 break-all font-mono text-[11px] text-zinc-500">
                  {overview.status.path}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div className="rounded-lg border border-line-soft bg-surface-2/50 px-3 py-2">
                    <div className="font-mono text-[18px] font-semibold tabular-nums text-zinc-100">
                      {overview.totals.videos}
                    </div>
                    <div className="text-[10px] uppercase tracking-[0.06em] text-zinc-500">
                      videos on Misaka
                    </div>
                  </div>
                  <div className="rounded-lg border border-line-soft bg-surface-2/50 px-3 py-2">
                    <div className="font-mono text-[18px] font-semibold tabular-nums text-zinc-100">
                      {overview.totals.files}
                    </div>
                    <div className="text-[10px] uppercase tracking-[0.06em] text-zinc-500">
                      files on Misaka
                    </div>
                  </div>
                  <div className="rounded-lg border border-line-soft bg-surface-2/50 px-3 py-2">
                    <div className="font-mono text-[18px] font-semibold tabular-nums text-zinc-100">
                      {formatBytes(overview.totals.bytes)}
                    </div>
                    <div className="text-[10px] uppercase tracking-[0.06em] text-zinc-500">
                      stored locally
                    </div>
                  </div>
                </div>
              </div>
            )}

            {overview.status.configured && (
              <RecoveryCard
                report={overview.recovery}
                checking={checking}
                onCheck={() => void runChecks()}
              />
            )}

            {activeJobs.length > 0 && (
              <section>
                <div className="mb-2 flex items-center gap-2">
                  <Activity className="h-4 w-4 text-indigo-300" />
                  <h2 className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
                    In progress
                  </h2>
                </div>
                <div className="space-y-3">
                  {activeJobs.map((job) => (
                    <MoveJobCard
                      key={job.id}
                      job={job}
                      moves={movesByJob.get(job.id) ?? []}
                      cancelling={cancelling === job.id}
                      onCancel={() => void cancelJob(job)}
                    />
                  ))}
                </div>
              </section>
            )}

            <section>
              <div className="mb-2 flex items-center gap-2">
                <Clock className="h-4 w-4 text-zinc-500" />
                <h2 className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
                  Recent moves
                </h2>
              </div>
              {historyJobs.length === 0 && activeJobs.length === 0 ? (
                <div className="card px-4 py-8 text-center text-xs text-zinc-500">
                  No Misaka moves yet. Use “Move to Misaka” on a video or creator to start one.
                </div>
              ) : historyJobs.length === 0 ? (
                <div className="text-xs text-zinc-500">
                  Completed and failed moves will appear here.
                </div>
              ) : (
                <div className="space-y-3">
                  {historyJobs.map((job) => (
                    <MoveJobCard
                      key={job.id}
                      job={job}
                      moves={movesByJob.get(job.id) ?? []}
                      cancelling={false}
                      onCancel={() => {}}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
