import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { normalizeSearch, type SavedFilterDto, type StatsDto } from "@xmo/shared";
import {
  Bookmark,
  ChevronDown,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  House,
  ListVideo,
  Menu,
  Play,
  Settings,
  Tag,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { type ComponentType, type ReactNode, useEffect, useState } from "react";
import { useEventsState } from "../lib/events";
import { formatBytes, formatCount, formatHours } from "../lib/format";
import { usePrefs } from "../lib/prefs";
import { useSavedFilters, useStats } from "../lib/queries";
import { cn, ProgressBar, Spinner } from "./ui";

const JOB_LABELS: Record<string, string> = {
  scan: "Scanning library",
  "thumbs-backfill": "Rebuilding thumbnails",
  "sprites-backfill": "Rebuilding scrub previews",
  clean: "Cleaning caches",
};

function savedFilterSearch(filterJson: string): Record<string, string> {
  try {
    return normalizeSearch(JSON.parse(filterJson));
  } catch {
    return {};
  }
}

function RailLink({
  to,
  icon: Icon,
  label,
  count,
  collapsed,
  exact,
}: {
  to: string;
  icon: ComponentType<{ className?: string }>;
  label: string;
  count?: number;
  collapsed: boolean;
  exact?: boolean;
}) {
  return (
    <Link
      to={to}
      activeOptions={{ exact: exact ?? false }}
      title={collapsed ? label : undefined}
      className={cn(
        "relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-zinc-400 transition-colors hover:bg-surface-2 hover:text-zinc-100",
        collapsed && "justify-center px-0 py-2.5",
      )}
      activeProps={{
        className:
          "bg-gradient-to-r from-indigo-500/15 to-transparent font-semibold text-[#f4efe6] [&_svg]:text-indigo-400 before:absolute before:left-0 before:top-1/2 before:h-4 before:w-[2px] before:-translate-y-1/2 before:rounded-full before:bg-indigo-400",
      }}
    >
      <Icon className="h-4 w-4 shrink-0 text-zinc-500" />
      {!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
      {!collapsed && count !== undefined && count > 0 && (
        <span className="font-mono text-[10.5px] tabular-nums text-zinc-500">
          {formatCount(count)}
        </span>
      )}
    </Link>
  );
}

function GroupLabel({ children, collapsed }: { children: ReactNode; collapsed: boolean }) {
  if (collapsed) return <div className="mx-2 my-2 border-t border-line/60" />;
  return (
    <div className="px-2.5 pb-1 pt-4 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-zinc-600">
      {children}
    </div>
  );
}

function CollapsibleGroup({
  label,
  open,
  onToggle,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-2.5 pb-1 pt-4 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-zinc-600 transition-colors hover:text-zinc-400"
      >
        {label}
        <ChevronDown className={cn("h-3 w-3 transition-transform", !open && "-rotate-90")} />
      </button>
      {open && children}
    </div>
  );
}

function RailContent({
  collapsed,
  onCycleRail,
  stats,
  savedFilters,
}: {
  collapsed: boolean;
  onCycleRail: () => void;
  stats?: StatsDto;
  savedFilters: SavedFilterDto[];
}) {
  const { activeJob, connected } = useEventsState();
  const { blur, toggleBlur } = usePrefs();
  const [foldersOpen, setFoldersOpen] = useState(true);
  const [savedOpen, setSavedOpen] = useState(true);
  const roots = stats?.roots ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className={cn(
          "flex items-start justify-between gap-2 px-3 pb-2 pt-4",
          collapsed && "flex-col items-center px-2",
        )}
      >
        <Link
          to="/"
          title="xmo-ruto — home"
          className={cn("flex items-center gap-2.5", collapsed && "justify-center")}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-[#ffb35c] to-[#ff8a3c] text-[#1a1208] shadow-[0_6px_18px_-8px_rgba(255,159,67,0.8)]">
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          </span>
          {!collapsed && (
            <span className="flex items-baseline gap-1.5">
              <span className="whitespace-nowrap font-display text-[19px] font-bold leading-none tracking-[-0.03em] text-[#f4efe6]">
                xmo-ruto
              </span>
              <span className="mb-2 inline-block h-1.5 w-1.5 rounded-full bg-indigo-400 shadow-[0_0_8px_rgba(255,159,67,0.9)]" />
            </span>
          )}
        </Link>
        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          <button
            type="button"
            onClick={onCycleRail}
            title="Menu: full, icons only, hidden"
            aria-label="Menu: full, icons only, hidden"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-zinc-400 transition-colors hover:bg-surface-3 hover:text-white"
          >
            <Menu className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={toggleBlur}
            aria-pressed={blur}
            title="Blur previews until hovered"
            aria-label="Blur previews until hovered"
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-lg border transition-colors",
              blur
                ? "border-indigo-400 bg-indigo-500 text-[#07101f]"
                : "border-line text-zinc-400 hover:bg-surface-3 hover:text-white",
            )}
          >
            {blur ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2.5 pb-2">
        <GroupLabel collapsed={collapsed}>Start</GroupLabel>
        <RailLink to="/" icon={House} label="Home" collapsed={collapsed} exact />
        <RailLink
          to="/library"
          icon={Film}
          label="Library"
          count={stats?.videos}
          collapsed={collapsed}
        />

        <GroupLabel collapsed={collapsed}>Library</GroupLabel>
        <RailLink to="/tags" icon={Tag} label="Tags" count={stats?.tags} collapsed={collapsed} />
        <RailLink
          to="/creators"
          icon={Users}
          label="Creators"
          count={stats?.creators}
          collapsed={collapsed}
        />
        <RailLink
          to="/collections"
          icon={ListVideo}
          label="Collections"
          count={stats?.collections}
          collapsed={collapsed}
        />

        {!collapsed && roots.length > 0 && (
          <CollapsibleGroup
            label="Folders"
            open={foldersOpen}
            onToggle={() => setFoldersOpen((v) => !v)}
          >
            <div>
              {roots.map((root) => (
                <Link
                  key={root.id}
                  to="/library"
                  search={{ rootId: String(root.id) }}
                  title={root.path}
                  className="flex items-center gap-2 rounded-lg py-1.5 pl-2.5 pr-2 text-[13px] text-zinc-400 transition-colors hover:bg-surface-2 hover:text-zinc-100"
                >
                  <FolderOpen className="h-3.5 w-3.5 shrink-0 text-indigo-400/80" />
                  <span className="min-w-0 flex-1 truncate">{root.name}</span>
                  <span className="font-mono text-[10.5px] tabular-nums text-zinc-500">
                    {formatCount(root.videos)}
                  </span>
                </Link>
              ))}
            </div>
          </CollapsibleGroup>
        )}

        {!collapsed && savedFilters.length > 0 && (
          <CollapsibleGroup
            label="Saved filters"
            open={savedOpen}
            onToggle={() => setSavedOpen((v) => !v)}
          >
            <div>
              {savedFilters.map((item) => (
                <Link
                  key={item.id}
                  to="/library"
                  search={savedFilterSearch(item.filterJson)}
                  title={item.name}
                  className="flex items-center gap-2 rounded-lg py-1.5 pl-2.5 pr-2 text-[13px] text-zinc-400 transition-colors hover:bg-surface-2 hover:text-zinc-100"
                >
                  <Bookmark className="h-3.5 w-3.5 shrink-0 text-indigo-400/70" />
                  <span className="min-w-0 flex-1 truncate">{item.name}</span>
                </Link>
              ))}
            </div>
          </CollapsibleGroup>
        )}

        <GroupLabel collapsed={collapsed}>Manage</GroupLabel>
        <RailLink to="/settings" icon={Settings} label="Settings" collapsed={collapsed} />
      </nav>

      <div className="space-y-2 border-t border-line/70 px-3 py-3">
        {activeJob &&
          (collapsed ? (
            <Link
              to="/settings"
              title={`${JOB_LABELS[activeJob.type] ?? activeJob.type} — ${activeJob.message}`}
              className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-500/25 bg-indigo-500/10"
            >
              <Spinner className="h-3.5 w-3.5 text-indigo-300" />
            </Link>
          ) : (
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
          ))}
        {!collapsed && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 px-1 font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
              {connected ? (
                <Wifi className="h-3 w-3 text-mint" />
              ) : (
                <WifiOff className="h-3 w-3 text-amber-400" />
              )}
              <span>{connected ? "Live updates" : "Reconnecting…"}</span>
            </div>
            {stats && (
              <div className="px-1 font-mono text-[10px] uppercase leading-relaxed tracking-[0.08em] text-zinc-500">
                <span className="font-semibold text-indigo-300">{formatHours(stats.hours)} h</span>{" "}
                recorded ·{" "}
                <span className="font-semibold text-indigo-300">{formatBytes(stats.bytes)}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function AppShell() {
  const { activeJob } = useEventsState();
  const { railMode, cycleRail, setRailMode } = usePrefs();
  const { data: stats } = useStats();
  const { data: savedFilters = [] } = useSavedFilters();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const collapsed = railMode === "mini";

  return (
    <div className="relative flex h-screen w-screen overflow-hidden text-zinc-200">
      {activeJob && (
        <div className="fixed inset-x-0 top-0 z-[60] h-[3px] bg-indigo-950/60">
          <div
            className="h-full bg-indigo-400 transition-[width] duration-200"
            style={{ width: `${Math.max(2, Math.round(activeJob.progress * 100))}%` }}
          />
        </div>
      )}

      {railMode !== "hidden" && (
        <aside
          className={cn(
            "hidden shrink-0 border-r border-line bg-surface-1 lg:flex lg:flex-col",
            collapsed ? "w-[68px]" : "w-[240px]",
          )}
        >
          <RailContent
            collapsed={collapsed}
            onCycleRail={cycleRail}
            stats={stats}
            savedFilters={savedFilters}
          />
        </aside>
      )}

      {!drawerOpen && (
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open navigation"
          title="Open navigation"
          className={cn(
            "fixed left-3 top-3 z-40 flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface-1/90 text-zinc-300 shadow-lg shadow-black/40 backdrop-blur transition-colors hover:bg-surface-3 hover:text-white",
            railMode === "hidden" ? "flex" : "flex lg:hidden",
          )}
        >
          <Menu className="h-4 w-4" />
        </button>
      )}

      {drawerOpen && (
        <div className="fixed inset-0 z-50">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-sm"
          />
          <aside className="absolute inset-y-0 left-0 flex w-[270px] max-w-[86vw] flex-col border-r border-line bg-surface-1 shadow-2xl shadow-black/60">
            <RailContent
              collapsed={false}
              onCycleRail={() => {
                setRailMode("full");
                setDrawerOpen(false);
              }}
              stats={stats}
              savedFilters={savedFilters}
            />
          </aside>
        </div>
      )}

      <main className="relative z-10 flex min-w-0 flex-1 flex-col overflow-hidden">
        <Outlet />
      </main>
    </div>
  );
}
