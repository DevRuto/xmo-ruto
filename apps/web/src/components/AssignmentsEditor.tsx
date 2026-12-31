import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { api } from "../lib/api";
import { tagColor } from "../lib/format";
import { useCreators, useTags } from "../lib/queries";
import { MultiPicker, type PickerOption } from "./Picker";

interface AssignItem {
  id: number;
  name: string;
  color?: string | null;
}

export function AssignmentEditor({
  label,
  kind,
  items,
  onChange,
  placeholder,
}: {
  label: string;
  kind: "tags" | "creators";
  items: AssignItem[];
  onChange: (ids: number[]) => unknown;
  placeholder?: string;
}) {
  const qc = useQueryClient();
  const { data: tags = [] } = useTags();
  const { data: creators = [] } = useCreators();

  const options: PickerOption[] =
    kind === "tags"
      ? tags.map((tag) => ({
          id: tag.id,
          name: tag.name,
          color: tagColor(tag),
          sub: tag.videoCount !== undefined ? String(tag.videoCount) : undefined,
        }))
      : creators.map((creator) => ({
          id: creator.id,
          name: creator.name,
          sub: creator.videoCount !== undefined ? String(creator.videoCount) : undefined,
        }));

  const create = async (name: string): Promise<PickerOption> => {
    if (kind === "tags") {
      const tag = await api.createTag({ name });
      void qc.invalidateQueries({ queryKey: ["tags"] });
      return { id: tag.id, name: tag.name, color: tagColor(tag) };
    }
    const creator = await api.createCreator({ name });
    void qc.invalidateQueries({ queryKey: ["creators"] });
    return { id: creator.id, name: creator.name };
  };

  const remove = (id: number) => {
    void onChange(items.filter((item) => item.id !== id).map((item) => item.id));
  };

  return (
    <div>
      <div className="label">{label}</div>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {items.length === 0 && <span className="text-xs text-zinc-500">None</span>}
        {items.map((item) => {
          const color = kind === "tags" ? tagColor(item) : null;
          return (
            <span
              key={item.id}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium"
              style={
                color
                  ? { backgroundColor: `${color}1f`, color }
                  : { backgroundColor: "#ffffff12", color: "#d4d4d8" }
              }
            >
              {item.name}
              <button
                type="button"
                onClick={() => remove(item.id)}
                className="opacity-70 transition-opacity hover:opacity-100"
                aria-label={`Remove ${item.name}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          );
        })}
      </div>
      <MultiPicker
        options={options}
        selected={items.map((item) => item.id)}
        onChange={(ids) => {
          void onChange(ids);
        }}
        allowCreate
        onCreate={create}
        placeholder={placeholder ?? (kind === "tags" ? "Add tags…" : "Add creators…")}
        emptyText={
          kind === "tags"
            ? "No tags yet — type to create one"
            : "No creators yet — type to create one"
        }
      />
    </div>
  );
}
