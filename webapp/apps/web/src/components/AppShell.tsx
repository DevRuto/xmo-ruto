import { Link, Outlet, useRouterState, useSearch } from "@tanstack/react-router";
import {
  decodeVideoFilter,
  type LibraryFolderDto,
  type LibraryRootFolderDto,
  normalizeSearch,
  type SavedFilterDto,
  type StatsDto,
} from "@xmo/shared";
import {
  Bookmark,
  ChevronDown,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  HardDrive,
  House,
  Inbox,
  ListVideo,
  LogOut,
  Menu,
  Play,
  Settings,
  Tag,
  Trash2,
  Tv,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { type ComponentType, type ReactNode, useEffect, useMemo, useState } from "react";
import { useAuth } from "../lib/auth";
import { useEventsState } from "../lib/events";
import { formatBytes, formatCount, formatHours } from "../lib/format";
import { usePrefs } from "../lib/prefs";
import { useFolders, useSavedFilters, useStats } from "../lib/queries";
import { cn, ProgressBar, Spinner } from "./ui";

const JOB_LABELS: Record<string, string> = {
  scan: "Scanning library",
  ingest: "Importing new videos",
  "thumbs-backfill": "Rebuilding thumbnails",
  "sprites-backfill": "Rebuilding scrub previews",
  clean: "Cleaning caches",
  "move-misaka": "Moving to Misaka",
  "trash-video": "Flagging video for deletion",
  "delete-video": "Deleting video",
  "empty-trash": "Emptying trash",
  "delete-creator": "Deleting creator",
};

const EASE = "ease-[cubic-bezier(0.22,1,0.36,1)]";

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

function savedFilterSearch(filterJson: string): Record<string, string> {
  try {
    return normalizeSearch(JSON.parse(filterJson));
  } catch {
    return {};
  }
}

/** Smoothly collapses a block's height and opacity (grid-rows trick). */
function Reveal({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "grid transition-all duration-300 ease-out",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

function RailLink({
  to,
  icon: Icon,
  label,
  count,
  collapsed,
  exact,
  onNavigate,
}: {
  to: string;
  icon: ComponentType<{ className?: string }>;
  label: string;
  count?: number;
  collapsed: boolean;
  exact?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      to={to}
      onClick={onNavigate}
      activeOptions={{ exact: exact ?? false }}
      title={collapsed ? label : undefined}
      className={cn(
        "relative flex items-center rounded-lg py-2 text-sm text-zinc-400 transition-colors hover:bg-surface-2 hover:text-zinc-100",
        collapsed ? "justify-center px-0" : "gap-2.5 px-2.5",
      )}
      activeProps={{
        className:
          "bg-gradient-to-r from-indigo-500/15 to-transparent font-semibold text-[#f4efe6] [&_svg]:text-indigo-400 before:absolute before:left-0 before:top-1/2 before:h-4 before:w-[2px] before:-translate-y-1/2 before:rounded-full before:bg-indigo-400",
      }}
    >
      <Icon className="h-4 w-4 shrink-0 text-zinc-500" />
      <span
        className={cn(
          "truncate transition-opacity duration-200",
          collapsed ? "pointer-events-none w-0 flex-none opacity-0" : "min-w-0 flex-1 opacity-100",
        )}
      >
        {label}
      </span>
      {count !== undefined && count > 0 && (
        <span
          className={cn(
            "font-mono text-[10.5px] tabular-nums text-zinc-500 transition-opacity duration-200",
            collapsed && "hidden",
          )}
        >
          {formatCount(count)}
        </span>
      )}
    </Link>
  );
}

function GroupLabel({ children, collapsed }: { children: ReactNode; collapsed: boolean }) {
  return (
    <Reveal open={!collapsed}>
      <div className="px-2.5 pb-1 pt-4 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-zinc-600">
        {children}
      </div>
    </Reveal>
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
      <Reveal open={open}>
        <div>{children}</div>
      </Reveal>
    </div>
  );
}

function FolderTreeLink({
  rootId,
  node,
  depth,
  collapsedPaths,
  onToggleCollapse,
  onNavigate,
  activeRootId,
  activePath,
}: {
  rootId: number;
  node: LibraryFolderDto;
  depth: number;
  collapsedPaths: Set<string>;
  onToggleCollapse: (key: string) => void;
  onNavigate?: () => void;
  activeRootId: number | null;
  activePath: string | null;
}) {
  const key = `${rootId}:${node.path}`;
  const hasChildren = node.children.length > 0;
  const open = !collapsedPaths.has(key);
  const active = activeRootId === rootId && (activePath ?? "") === node.path;
  const search: Record<string, string> = node.path
    ? { rootId: String(rootId), folder: node.path }
    : { rootId: String(rootId) };

  return (
    <>
      <div className="flex items-center" style={{ paddingLeft: depth * 14 }}>
        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggleCollapse(key)}
            aria-expanded={open}
            aria-label={`${open ? "Collapse" : "Expand"} ${node.name}`}
            className="flex h-6 w-5 shrink-0 items-center justify-center rounded text-zinc-600 transition-colors hover:bg-surface-2 hover:text-zinc-300"
          >
            <ChevronDown className={cn("h-3 w-3 transition-transform", !open && "-rotate-90")} />
          </button>
        ) : (
          <span className="h-6 w-5 shrink-0" />
        )}
        <Link
          to="/library"
          search={search}
          onClick={onNavigate}
          title={node.path ? `${node.name} — ${node.path}` : node.name}
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1.5 pr-2 text-[13px] transition-colors hover:bg-surface-2 hover:text-zinc-100",
            active
              ? "bg-gradient-to-r from-indigo-500/15 to-transparent font-semibold text-[#f4efe6]"
              : "text-zinc-400",
          )}
        >
          <FolderOpen
            className={cn(
              "h-3.5 w-3.5 shrink-0",
              depth === 0 ? "text-indigo-400/80" : "text-zinc-500",
            )}
          />
          <span className="min-w-0 flex-1 truncate">{node.name}</span>
          <span className="font-mono text-[10.5px] tabular-nums text-zinc-500">
            {formatCount(node.videos)}
          </span>
        </Link>
      </div>
      {hasChildren &&
        open &&
        node.children.map((child) => (
          <FolderTreeLink
            key={child.path}
            rootId={rootId}
            node={child}
            depth={depth + 1}
            collapsedPaths={collapsedPaths}
            onToggleCollapse={onToggleCollapse}
            onNavigate={onNavigate}
            activeRootId={activeRootId}
            activePath={activePath}
          />
        ))}
    </>
  );
}

function defaultCollapsedFolderPaths(folders: LibraryRootFolderDto[]): Set<string> {
  const collapsed = new Set<string>();
  const walk = (rootId: number, node: LibraryFolderDto, depth: number) => {
    if (depth >= 1 && node.children.length > 0) collapsed.add(`${rootId}:${node.path}`);
    for (const child of node.children) walk(rootId, child, depth + 1);
  };
  for (const folder of folders) walk(folder.rootId, folder, 0);
  return collapsed;
}

function RailContent({
  collapsed,
  onNavigate,
  stats,
  savedFilters,
  folders,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
  stats?: StatsDto;
  savedFilters: SavedFilterDto[];
  folders: LibraryRootFolderDto[];
}) {
  const { activeJob } = useEventsState();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const search = (useSearch({ strict: false }) ?? {}) as Record<string, string>;
  const activeFilter = useMemo(
    () => (pathname === "/library" ? decodeVideoFilter(search) : null),
    [pathname, search],
  );
  const [foldersOpen, setFoldersOpen] = useState(true);
  const [savedOpen, setSavedOpen] = useState(true);
  const [collapsedPaths, setCollapsedPaths] = useState<Set<string> | null>(null);
  const effectiveCollapsedPaths = useMemo(
    () => collapsedPaths ?? defaultCollapsedFolderPaths(folders),
    [collapsedPaths, folders],
  );

  const toggleCollapsedPath = (key: string) => {
    setCollapsedPaths(() => {
      const next = new Set(effectiveCollapsedPaths);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden px-2 pb-2 pt-2">
        <GroupLabel collapsed={collapsed}>Start</GroupLabel>
        <RailLink
          to="/"
          icon={House}
          label="Home"
          collapsed={collapsed}
          exact
          onNavigate={onNavigate}
        />
        <RailLink
          to="/library"
          icon={Film}
          label="Library"
          count={stats?.videos}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
        <RailLink
          to="/review"
          icon={Inbox}
          label="Review"
          count={stats?.pendingFiles}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />

        <GroupLabel collapsed={collapsed}>Library</GroupLabel>
        <RailLink
          to="/tags"
          icon={Tag}
          label="Tags"
          count={stats?.tags}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
        <RailLink
          to="/creators"
          icon={Users}
          label="Creators"
          count={stats?.creators}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
        <RailLink
          to="/collections"
          icon={ListVideo}
          label="Collections"
          count={stats?.collections}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
        <RailLink
          to="/shows"
          icon={Tv}
          label="Shows"
          collapsed={collapsed}
          onNavigate={onNavigate}
        />

        {folders.length > 0 && (
          <Reveal open={!collapsed}>
            <CollapsibleGroup
              label="Folders"
              open={foldersOpen}
              onToggle={() => setFoldersOpen((v) => !v)}
            >
              <div>
                {folders.map((folder) => (
                  <FolderTreeLink
                    key={folder.rootId}
                    rootId={folder.rootId}
                    node={folder}
                    depth={0}
                    collapsedPaths={effectiveCollapsedPaths}
                    onToggleCollapse={toggleCollapsedPath}
                    onNavigate={onNavigate}
                    activeRootId={activeFilter?.rootId ?? null}
                    activePath={activeFilter?.folder ?? null}
                  />
                ))}
              </div>
            </CollapsibleGroup>
          </Reveal>
        )}

        {savedFilters.length > 0 && (
          <Reveal open={!collapsed}>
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
                    onClick={onNavigate}
                    title={item.name}
                    className="flex items-center gap-2 rounded-lg py-1.5 pl-2.5 pr-2 text-[13px] text-zinc-400 transition-colors hover:bg-surface-2 hover:text-zinc-100"
                  >
                    <Bookmark className="h-3.5 w-3.5 shrink-0 text-indigo-400/70" />
                    <span className="min-w-0 flex-1 truncate">{item.name}</span>
                  </Link>
                ))}
              </div>
            </CollapsibleGroup>
          </Reveal>
        )}

        <GroupLabel collapsed={collapsed}>Manage</GroupLabel>
        <RailLink
          to="/misaka"
          icon={HardDrive}
          label="Misaka"
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
        <RailLink
          to="/trash"
          icon={Trash2}
          label="Trash"
          count={stats?.trash}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
        <RailLink
          to="/settings"
          icon={Settings}
          label="Settings"
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
      </nav>

      <div className="space-y-2 border-t border-line/70 px-3 py-3">
        {activeJob &&
          (collapsed ? (
            <Link
              to={activeJob.type === "move-misaka" ? "/misaka" : "/settings"}
              title={`${JOB_LABELS[activeJob.type] ?? activeJob.type} — ${activeJob.message}`}
              className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-500/25 bg-indigo-500/10"
            >
              <Spinner className="h-3.5 w-3.5 text-indigo-300" />
            </Link>
          ) : (
            <Link
              to={activeJob.type === "move-misaka" ? "/misaka" : "/settings"}
              onClick={onNavigate}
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
        <Reveal open={!collapsed && Boolean(stats)}>
          <div className={cn("px-1", collapsed && "px-0")}>
            {stats && (
              <div className="font-mono text-[10px] uppercase leading-relaxed tracking-[0.08em] text-zinc-500">
                <span className="font-semibold text-indigo-300">{formatHours(stats.hours)} h</span>{" "}
                recorded ·{" "}
                <span className="font-semibold text-indigo-300">{formatBytes(stats.bytes)}</span>
              </div>
            )}
          </div>
        </Reveal>
      </div>
    </div>
  );
}

export function AppShell() {
  const { activeJob, connected } = useEventsState();
  const { user, logout } = useAuth();
  const { railMode, toggleRail, blur, toggleBlur, muted, toggleMuted } = usePrefs();
  const { data: stats } = useStats();
  const { data: savedFilters = [] } = useSavedFilters();
  const { data: folders = [] } = useFolders();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const isMobile = useMediaQuery("(max-width: 1023px)");
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const collapsed = railMode === "mini";

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isMobile) setDrawerOpen(false);
  }, [isMobile]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggleNav = () => {
    if (isMobile) setDrawerOpen((open) => !open);
    else toggleRail();
  };

  const navLabel = isMobile
    ? drawerOpen
      ? "Close navigation"
      : "Open navigation"
    : collapsed
      ? "Expand menu"
      : "Collapse menu";

  const railWidth = collapsed ? "w-[60px]" : "w-[240px]";

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden text-zinc-200">
      {activeJob && (
        <div className="fixed inset-x-0 top-0 z-[60] h-[3px] bg-indigo-950/60">
          <div
            className="h-full bg-indigo-400 transition-[width] duration-200"
            style={{ width: `${Math.max(2, Math.round(activeJob.progress * 100))}%` }}
          />
        </div>
      )}

      <header className="relative z-30 flex h-[52px] shrink-0 items-center gap-2 border-b border-line/70 bg-surface-0/80 px-3 backdrop-blur-sm">
        <button
          type="button"
          onClick={toggleNav}
          aria-label={navLabel}
          title={navLabel}
          aria-expanded={isMobile ? drawerOpen : !collapsed}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-surface-2 hover:text-white"
        >
          <Menu className="h-[18px] w-[18px]" />
        </button>

        <Link
          to="/"
          onClick={() => setDrawerOpen(false)}
          title="xmo-ruto — home"
          className="flex items-center gap-2.5"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-[#ffb35c] to-[#ff8a3c] text-[#1a1208] shadow-[0_6px_18px_-8px_rgba(255,159,67,0.8)]">
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          </span>
          <span className="flex items-baseline gap-1.5">
            <span className="whitespace-nowrap font-display text-[19px] font-bold leading-none tracking-[-0.03em] text-[#f4efe6]">
              xmo-ruto
            </span>
            <span className="mb-2 inline-block h-1.5 w-1.5 rounded-full bg-indigo-400 shadow-[0_0_8px_rgba(255,159,67,0.9)]" />
          </span>
        </Link>

        <span className="flex-1" />

        {activeJob && (
          <Link
            to={activeJob.type === "move-misaka" ? "/misaka" : "/settings"}
            className="hidden items-center gap-2 rounded-lg border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-indigo-200 transition-colors hover:bg-indigo-500/15 sm:flex"
            title={`${JOB_LABELS[activeJob.type] ?? activeJob.type} — ${activeJob.message}`}
          >
            <Spinner className="h-3.5 w-3.5" />
            <span className="max-w-[180px] truncate">
              {JOB_LABELS[activeJob.type] ?? activeJob.type}
            </span>
            <span className="tabular-nums text-indigo-300/80">
              {Math.round(activeJob.progress * 100)}%
            </span>
          </Link>
        )}

        <button
          type="button"
          onClick={toggleBlur}
          aria-pressed={blur}
          title="Blur previews until hovered"
          aria-label="Blur previews until hovered"
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-lg border transition-colors",
            blur
              ? "border-indigo-400 bg-indigo-500 text-[#1a1208]"
              : "border-line text-zinc-400 hover:bg-surface-2 hover:text-white",
          )}
        >
          {blur ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={toggleMuted}
          aria-pressed={muted}
          title={muted ? "Unmute video audio" : "Mute video audio"}
          aria-label={muted ? "Unmute video audio" : "Mute video audio"}
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-lg border transition-colors",
            muted
              ? "border-indigo-400 bg-indigo-500 text-[#1a1208]"
              : "border-line text-zinc-400 hover:bg-surface-2 hover:text-white",
          )}
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={() => void logout()}
          title={`Signed in as ${user.username} — click to sign out`}
          aria-label="Sign out"
          className="flex h-9 items-center gap-1.5 rounded-lg border border-line px-2 text-zinc-400 transition-colors hover:bg-surface-2 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden max-w-[110px] truncate font-mono text-[10px] uppercase tracking-[0.08em] sm:inline">
            {user.username}
          </span>
        </button>

        <div
          className="hidden items-center gap-1.5 pr-1 font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500 sm:flex"
          title={connected ? "Live updates connected" : "Reconnecting…"}
        >
          {connected ? (
            <Wifi className="h-3.5 w-3.5 text-mint" />
          ) : (
            <WifiOff className="h-3.5 w-3.5 text-amber-400" />
          )}
          <span>{connected ? "Live" : "Offline"}</span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside
          className={cn(
            "hidden shrink-0 overflow-hidden border-r border-line bg-surface-1 transition-[width] duration-300 lg:flex lg:flex-col",
            EASE,
            railWidth,
          )}
        >
          <div
            className={cn(
              "flex h-full min-h-0 flex-col transition-[width] duration-300",
              EASE,
              railWidth,
            )}
          >
            <RailContent
              collapsed={collapsed}
              stats={stats}
              savedFilters={savedFilters}
              folders={folders}
            />
          </div>
        </aside>

        {/* Mobile drawer: always mounted so open/close animates smoothly. */}
        <div
          className={cn(
            "fixed inset-0 z-50 lg:hidden",
            drawerOpen ? "pointer-events-auto" : "pointer-events-none",
          )}
          aria-hidden={!drawerOpen}
        >
          <button
            type="button"
            aria-label="Close navigation"
            tabIndex={drawerOpen ? 0 : -1}
            onClick={() => setDrawerOpen(false)}
            className={cn(
              "absolute inset-0 cursor-default bg-black/60 backdrop-blur-sm transition-opacity duration-300",
              drawerOpen ? "opacity-100" : "opacity-0",
            )}
          />
          <aside
            data-drawer
            className={cn(
              "absolute inset-y-0 left-0 flex w-[272px] max-w-[86vw] flex-col border-r border-line bg-surface-1 shadow-2xl shadow-black/60 transition-transform duration-300",
              EASE,
              drawerOpen ? "translate-x-0" : "-translate-x-full",
            )}
          >
            <div className="flex items-center justify-between px-4 pb-1 pt-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
                Navigation
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Dismiss navigation"
                tabIndex={drawerOpen ? 0 : -1}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-zinc-400 transition-colors hover:bg-surface-3 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <RailContent
              collapsed={false}
              onNavigate={() => setDrawerOpen(false)}
              stats={stats}
              savedFilters={savedFilters}
              folders={folders}
            />
          </aside>
        </div>

        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
