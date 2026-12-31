import type { LibraryFolderDto, VideoFilter } from "@xmo/shared";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { tagColor } from "../lib/format";
import { useCollections, useCreators, useFolders, useTags } from "../lib/queries";
import { MultiPicker, type PickerOption } from "./Picker";
import { cn, Input, Select } from "./ui";

function Cell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="label">{title}</div>
      {children}
    </div>
  );
}

type SectionKey = "tags" | "people" | "rating" | "dates" | "status";

const SECTION_KEYS: SectionKey[] = ["tags", "people", "rating", "dates", "status"];
const SECTION_STORAGE_KEY = "xmo.filterSections";

function readSectionPrefs(): Partial<Record<SectionKey, boolean>> {
  try {
    const raw = localStorage.getItem(SECTION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Partial<Record<SectionKey, boolean>> = {};
    for (const key of SECTION_KEYS) {
      if (typeof parsed[key] === "boolean") out[key] = parsed[key] as boolean;
    }
    return out;
  } catch {
    return {};
  }
}

function saveSectionPrefs(value: Record<SectionKey, boolean>) {
  try {
    localStorage.setItem(SECTION_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // storage unavailable
  }
}

function sectionActiveCount(key: SectionKey, filter: VideoFilter): number {
  switch (key) {
    case "tags":
      return (
        (filter.tagsAll.length ? 1 : 0) +
        (filter.tagsAny.length ? 1 : 0) +
        (filter.tagsExclude.length ? 1 : 0)
      );
    case "people":
      return (filter.creators.length ? 1 : 0) + (filter.collections.length ? 1 : 0);
    case "rating":
      return (
        (filter.ratingMin !== undefined ? 1 : 0) +
        (filter.ratingMax !== undefined ? 1 : 0) +
        (filter.minDurationMs !== undefined ? 1 : 0) +
        (filter.maxDurationMs !== undefined ? 1 : 0) +
        (filter.minHeight !== undefined ? 1 : 0)
      );
    case "dates":
      return filter.recordedFrom || filter.recordedTo || filter.addedFrom || filter.addedTo ? 1 : 0;
    case "status":
      return (
        (filter.played !== undefined ? 1 : 0) +
        (filter.inProgress !== undefined ? 1 : 0) +
        (filter.favorite !== undefined ? 1 : 0) +
        (filter.rootId !== undefined ? 1 : 0) +
        (filter.folder !== undefined ? 1 : 0) +
        (filter.hasMarkers !== undefined ? 1 : 0)
      );
  }
}

function FilterSection({
  title,
  count,
  open,
  onToggle,
  children,
}: {
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-lg border border-line bg-surface-2/40">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-zinc-300 transition-colors hover:bg-surface-2 hover:text-zinc-100"
      >
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform",
            !open && "-rotate-90",
          )}
        />
        <span className="flex-1">{title}</span>
        {count > 0 && (
          <span className="rounded bg-amber-500/15 px-1.5 text-[11px] text-amber-200">{count}</span>
        )}
      </button>
      {open && <div className="border-t border-line-soft px-3 py-3">{children}</div>}
    </section>
  );
}

export function FilterPanel({
  filter,
  update,
}: {
  filter: VideoFilter;
  update: (patch: Partial<VideoFilter>) => void;
}) {
  const { data: tags = [] } = useTags();
  const { data: creators = [] } = useCreators();
  const { data: collections = [] } = useCollections();
  const { data: folders = [] } = useFolders();

  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>(() => {
    const stored = readSectionPrefs();
    const initial = {} as Record<SectionKey, boolean>;
    for (const key of SECTION_KEYS) {
      initial[key] = sectionActiveCount(key, filter) > 0 || stored[key] === true;
    }
    return initial;
  });

  const toggleSection = (key: SectionKey) => {
    setOpenSections((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveSectionPrefs(next);
      return next;
    });
  };

  const anyOpen = SECTION_KEYS.some((key) => openSections[key]);
  const setAllSections = (open: boolean) => {
    const next = {} as Record<SectionKey, boolean>;
    for (const key of SECTION_KEYS) next[key] = open;
    saveSectionPrefs(next);
    setOpenSections(next);
  };

  const folderOptions: { value: string; label: string }[] = [];
  const addFolderOptions = (rootId: number, node: LibraryFolderDto, depth: number) => {
    folderOptions.push({
      value: node.path ? `${rootId}|${node.path}` : String(rootId),
      label: `${"\u00A0\u00A0".repeat(depth)}${node.name}`,
    });
    for (const child of node.children) addFolderOptions(rootId, child, depth + 1);
  };
  for (const folder of folders) addFolderOptions(folder.rootId, folder, 0);

  const tagOptions: PickerOption[] = tags.map((tag) => ({
    id: tag.id,
    name: tag.name,
    color: tagColor(tag),
    sub: tag.videoCount !== undefined ? String(tag.videoCount) : undefined,
  }));
  const creatorOptions: PickerOption[] = creators.map((creator) => ({
    id: creator.id,
    name: creator.name,
    sub: creator.videoCount !== undefined ? String(creator.videoCount) : undefined,
  }));
  const collectionOptions: PickerOption[] = collections.map((collection) => ({
    id: collection.id,
    name: collection.name,
    sub: collection.videoCount !== undefined ? String(collection.videoCount) : undefined,
  }));

  const minutesValue = (ms: number | undefined) =>
    ms !== undefined ? String(Math.round(ms / 60000)) : "";
  const setMinutes = (key: "minDurationMs" | "maxDurationMs", value: string) => {
    if (value.trim() === "") {
      update({ [key]: undefined });
      return;
    }
    const n = Number(value);
    if (Number.isFinite(n) && n >= 0) update({ [key]: Math.round(n * 60000) });
  };

  return (
    <div className="border-b border-line bg-surface-1 px-6 py-3">
      <div className="mb-2 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setAllSections(!anyOpen)}
          className="rounded px-1.5 py-0.5 text-[11px] text-zinc-400 transition-colors hover:bg-surface-2 hover:text-zinc-200"
        >
          {anyOpen ? "Collapse all" : "Expand all"}
        </button>
      </div>
      <div className="space-y-2">
        <FilterSection
          title="Tags"
          count={sectionActiveCount("tags", filter)}
          open={openSections.tags}
          onToggle={() => toggleSection("tags")}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Cell title="Tagged with all">
              <MultiPicker
                options={tagOptions}
                selected={filter.tagsAll}
                onChange={(ids) => update({ tagsAll: ids })}
                placeholder="Any tags"
              />
            </Cell>
            <Cell title="Tagged with any">
              <MultiPicker
                options={tagOptions}
                selected={filter.tagsAny}
                onChange={(ids) => update({ tagsAny: ids })}
                placeholder="Any tags"
              />
            </Cell>
            <Cell title="Exclude tags">
              <MultiPicker
                options={tagOptions}
                selected={filter.tagsExclude}
                onChange={(ids) => update({ tagsExclude: ids })}
                placeholder="No exclusions"
              />
            </Cell>
          </div>
        </FilterSection>

        <FilterSection
          title="People & collections"
          count={sectionActiveCount("people", filter)}
          open={openSections.people}
          onToggle={() => toggleSection("people")}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Cell title="Creators">
              <MultiPicker
                options={creatorOptions}
                selected={filter.creators}
                onChange={(ids) => update({ creators: ids })}
                placeholder="Any creator"
              />
            </Cell>
            <Cell title="Collections">
              <MultiPicker
                options={collectionOptions}
                selected={filter.collections}
                onChange={(ids) => update({ collections: ids })}
                placeholder="Any collection"
              />
            </Cell>
          </div>
        </FilterSection>

        <FilterSection
          title="Rating & duration"
          count={sectionActiveCount("rating", filter)}
          open={openSections.rating}
          onToggle={() => toggleSection("rating")}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Cell title="Rating">
              <div className="grid grid-cols-2 gap-2">
                <Select
                  value={filter.ratingMin !== undefined ? String(filter.ratingMin) : ""}
                  onChange={(event) =>
                    update({
                      ratingMin: event.target.value === "" ? undefined : Number(event.target.value),
                    })
                  }
                  aria-label="Minimum rating"
                >
                  <option value="">Min</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}★
                    </option>
                  ))}
                </Select>
                <Select
                  value={filter.ratingMax !== undefined ? String(filter.ratingMax) : ""}
                  onChange={(event) =>
                    update({
                      ratingMax: event.target.value === "" ? undefined : Number(event.target.value),
                    })
                  }
                  aria-label="Maximum rating"
                >
                  <option value="">Max</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}★
                    </option>
                  ))}
                </Select>
              </div>
            </Cell>
            <Cell title="Duration (minutes)">
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="number"
                  min={0}
                  placeholder="Min"
                  value={minutesValue(filter.minDurationMs)}
                  onChange={(event) => setMinutes("minDurationMs", event.target.value)}
                  aria-label="Minimum duration in minutes"
                />
                <Input
                  type="number"
                  min={0}
                  placeholder="Max"
                  value={minutesValue(filter.maxDurationMs)}
                  onChange={(event) => setMinutes("maxDurationMs", event.target.value)}
                  aria-label="Maximum duration in minutes"
                />
              </div>
            </Cell>
            <Cell title="Minimum resolution">
              <Select
                value={filter.minHeight !== undefined ? String(filter.minHeight) : ""}
                onChange={(event) =>
                  update({
                    minHeight: event.target.value === "" ? undefined : Number(event.target.value),
                  })
                }
              >
                <option value="">Any resolution</option>
                <option value="480">480p and up</option>
                <option value="720">720p and up</option>
                <option value="1080">1080p and up</option>
                <option value="1440">1440p and up</option>
                <option value="2160">2160p and up</option>
              </Select>
            </Cell>
          </div>
        </FilterSection>

        <FilterSection
          title="Dates"
          count={sectionActiveCount("dates", filter)}
          open={openSections.dates}
          onToggle={() => toggleSection("dates")}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Cell title="Recorded between">
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="date"
                  value={filter.recordedFrom ?? ""}
                  onChange={(event) => update({ recordedFrom: event.target.value || undefined })}
                  aria-label="Recorded from"
                />
                <Input
                  type="date"
                  value={filter.recordedTo ?? ""}
                  onChange={(event) => update({ recordedTo: event.target.value || undefined })}
                  aria-label="Recorded to"
                />
              </div>
            </Cell>
          </div>
        </FilterSection>

        <FilterSection
          title="Status, folder & flags"
          count={sectionActiveCount("status", filter)}
          open={openSections.status}
          onToggle={() => toggleSection("status")}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Cell title="Watch state">
              <Select
                value={
                  filter.inProgress
                    ? "inProgress"
                    : filter.played === undefined
                      ? ""
                      : filter.played
                        ? "played"
                        : "unplayed"
                }
                onChange={(event) => {
                  const value = event.target.value;
                  update({
                    played: value === "played" ? true : value === "unplayed" ? false : undefined,
                    inProgress: value === "inProgress" ? true : undefined,
                  });
                }}
              >
                <option value="">Any</option>
                <option value="played">Played</option>
                <option value="unplayed">Unplayed</option>
                <option value="inProgress">In progress</option>
              </Select>
            </Cell>
            <Cell title="Folder">
              <Select
                value={
                  filter.rootId !== undefined
                    ? filter.folder
                      ? `${filter.rootId}|${filter.folder}`
                      : String(filter.rootId)
                    : ""
                }
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === "") {
                    update({ rootId: undefined, folder: undefined });
                    return;
                  }
                  const separator = value.indexOf("|");
                  if (separator === -1) {
                    update({ rootId: Number(value), folder: undefined });
                    return;
                  }
                  update({
                    rootId: Number(value.slice(0, separator)),
                    folder: value.slice(separator + 1),
                  });
                }}
                aria-label="Library folder"
              >
                <option value="">All folders</option>
                {folderOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Cell>
            <Cell title="Markers">
              <Select
                value={filter.hasMarkers === undefined ? "" : filter.hasMarkers ? "true" : "false"}
                onChange={(event) =>
                  update({
                    hasMarkers:
                      event.target.value === "" ? undefined : event.target.value === "true",
                  })
                }
              >
                <option value="">Any</option>
                <option value="true">Has markers</option>
                <option value="false">No markers</option>
              </Select>
            </Cell>
            <Cell title="Flags">
              <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-sm text-zinc-200">
                <input
                  type="checkbox"
                  checked={filter.favorite === true}
                  onChange={(event) =>
                    update({ favorite: event.target.checked ? true : undefined })
                  }
                />
                Favorites only
              </label>
            </Cell>
          </div>
        </FilterSection>
      </div>
    </div>
  );
}
