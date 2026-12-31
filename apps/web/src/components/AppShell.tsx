import { Link, Outlet } from "@tanstack/react-router";
import { Film, ListVideo, Play, Settings, Tag, Users, Wifi, WifiOff } from "lucide-react";
import { useEventsState } from "../lib/events";
import { ProgressBar } from "./ui";

const NAV = [
  { to: "/", label: "Library", icon: Film, exact: true },
  { to: "/tags", label: "Tags", icon: Tag, exact: false },
  { to: "/creators", label: "Creators", icon: Users, exact: false },
  { to: "/collections", label: "Collections", icon: ListVideo, exact: false },
  { to: "/settings", label: "Settings", icon: Settings, exact: false },
] as const;

const JOB_LABELS: Record<string, string> = {
  scan: "Scanning library",
  "thumbs-backfill": "Rebuilding thumbnails",
  "sprites-backfill": "Rebuilding scrub previews",
  clean: "Cleaning caches",
};

export function AppShell() {
  const { activeJob, connected } = useEventsState();
  return (
    <div className="flex h-screen w-screen overflow-hidden bg-surface-0 text-zinc-200">
      <aside className="flex w-56 shrink-0 flex-col border-r border-line bg-surface-1">
        <Link to="/" className="flex items-center gap-2.5 px-4 pb-4 pt-5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-400 to-fuchsia-400 text-surface-0 shadow-lg shadow-indigo-500/20">
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-white">xmo-ruto</span>
        </Link>

        <nav className="flex-1 space-y-0.5 px-2.5">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                activeOptions={{ exact: item.exact }}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-zinc-400 transition-colors hover:bg-surface-3 hover:text-zinc-100"
                activeProps={{
                  className:
                    "bg-indigo-500/12 text-indigo-200 hover:bg-indigo-500/15 hover:text-indigo-100",
                }}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-line p-3">
          {activeJob ? (
            <Link
              to="/settings"
              className="block rounded-lg border border-indigo-500/25 bg-indigo-500/10 p-2.5 transition-colors hover:bg-indigo-500/15"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-indigo-200">
                <span className="truncate">{JOB_LABELS[activeJob.type] ?? activeJob.type}</span>
                <span className="tabular-nums text-indigo-300/80">
                  {Math.round(activeJob.progress * 100)}%
                </span>
              </div>
              <ProgressBar value={activeJob.progress} className="mt-1.5 bg-indigo-950/60" />
              <div className="mt-1 line-clamp-1 text-[10.5px] text-indigo-300/70">
                {activeJob.message}
              </div>
            </Link>
          ) : null}
          <div className="flex items-center gap-2 px-1 text-[11px] text-zinc-500">
            {connected ? (
              <Wifi className="h-3 w-3 text-emerald-400" />
            ) : (
              <WifiOff className="h-3 w-3 text-amber-400" />
            )}
            <span>{connected ? "Live updates connected" : "Reconnecting…"}</span>
          </div>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Outlet />
      </main>
    </div>
  );
}
