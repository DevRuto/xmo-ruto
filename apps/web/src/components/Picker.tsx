import { Check, ChevronDown, Plus, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { cn, Popover } from "./ui";

export interface PickerOption {
  id: number;
  name: string;
  color?: string | null;
  sub?: string;
}

export function MultiPicker({
  options,
  selected,
  onChange,
  placeholder = "Select…",
  allowCreate,
  onCreate,
  className,
  align = "left",
  emptyText = "Nothing here yet",
}: {
  options: PickerOption[];
  selected: number[];
  onChange: (ids: number[]) => void;
  placeholder?: string;
  allowCreate?: boolean;
  onCreate?: (name: string) => Promise<PickerOption>;
  className?: string;
  align?: "left" | "right";
  emptyText?: string;
}) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? options.filter((o) => o.name.toLowerCase().includes(q)) : options;
    return [...list].sort((a, b) => {
      const aSelected = selectedSet.has(a.id) ? 1 : 0;
      const bSelected = selectedSet.has(b.id) ? 1 : 0;
      if (aSelected !== bSelected) return bSelected - aSelected;
      return a.name.localeCompare(b.name);
    });
  }, [options, query, selectedSet]);

  const trimmed = query.trim();
  const exact = trimmed
    ? options.some((o) => o.name.toLowerCase() === trimmed.toLowerCase())
    : false;
  const display =
    selected.length === 0
      ? placeholder
      : selected.length === 1
        ? (options.find((o) => o.id === selected[0])?.name ?? "1 selected")
        : `${selected.length} selected`;

  const toggle = (id: number) => {
    onChange(selectedSet.has(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  };

  const create = async () => {
    if (!onCreate || !trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const option = await onCreate(trimmed);
      onChange([...selected, option.id]);
      setQuery("");
    } catch (err: any) {
      setError(err?.message ?? "Could not create");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popover
      align={align}
      panelClassName="w-72"
      trigger={({ open, toggle: toggleOpen }) => (
        <button
          type="button"
          onClick={toggleOpen}
          className={cn(
            "input flex min-h-9 items-center justify-between gap-2 text-left",
            open && "border-indigo-500/70",
            className,
          )}
        >
          <span className={cn("truncate", selected.length === 0 && "text-zinc-500")}>
            {display}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {selected.length > 0 && (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Clear selection"
                onClick={(event) => {
                  event.stopPropagation();
                  onChange([]);
                }}
                className="rounded p-0.5 text-zinc-500 transition-colors hover:bg-surface-3 hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </span>
            )}
            <ChevronDown className="h-4 w-4 text-zinc-500" />
          </span>
        </button>
      )}
    >
      {() => (
        <div>
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && allowCreate && trimmed && !exact) {
                  event.preventDefault();
                  void create();
                }
              }}
              placeholder="Search…"
              className="input input-sm pl-8"
            />
          </div>
          <div className="max-h-64 space-y-0.5 overflow-y-auto pr-0.5">
            {filtered.length === 0 && !allowCreate && (
              <div className="px-2 py-3 text-center text-xs text-zinc-500">{emptyText}</div>
            )}
            {filtered.map((option) => {
              const active = selectedSet.has(option.id);
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => toggle(option.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-surface-3",
                    active ? "text-white" : "text-zinc-300",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                      active ? "border-indigo-400 bg-indigo-500 text-white" : "border-zinc-600",
                    )}
                  >
                    {active && <Check className="h-3 w-3" />}
                  </span>
                  {option.color !== undefined && (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: option.color || "#818cf8" }}
                    />
                  )}
                  <span className="min-w-0 flex-1 truncate">{option.name}</span>
                  {option.sub && (
                    <span className="shrink-0 text-[11px] tabular-nums text-zinc-500">
                      {option.sub}
                    </span>
                  )}
                </button>
              );
            })}
            {allowCreate && trimmed && !exact && (
              <button
                type="button"
                onClick={() => void create()}
                disabled={busy}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-indigo-300 transition-colors hover:bg-surface-3"
              >
                <Plus className="h-3.5 w-3.5" /> Create “{trimmed}”
              </button>
            )}
          </div>
          {error && <div className="mt-2 text-xs text-red-400">{error}</div>}
        </div>
      )}
    </Popover>
  );
}
