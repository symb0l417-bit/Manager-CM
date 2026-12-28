import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { Plus, X } from "lucide-react";
import { cleanTag, collectTags, suggestTags } from "@/lib/format";
import { useStudio } from "@/lib/store";
import type { Project } from "@/lib/types";

export function ProjectTags({ project }: { project: Project }) {
  const projects = useStudio((state) => state.projects);
  const catalog = useStudio((state) => state.settings.tagCatalog ?? []);
  const updateProject = useStudio((state) => state.updateProject);
  const rememberTag = useStudio((state) => state.rememberTag);
  const setFilter = useStudio((state) => state.setFilter);
  const setDetail = useStudio((state) => state.setDetail);
  const view = useStudio((state) => state.view);
  const setView = useStudio((state) => state.setView);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [anchor, setAnchor] = useState<{ top: number; left: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const plusRef = useRef<HTMLButtonElement>(null);
  const tags = project.tags ?? [];
  const known = collectTags(projects, catalog);
  const suggestions = suggestTags(draft, known, tags);
  const clean = cleanTag(draft);
  const exact = clean
    ? known.find((tag) => tag.toLocaleLowerCase("ru") === clean.toLocaleLowerCase("ru"))
    : undefined;
  const canCreate = Boolean(clean) && !exact && !tags.some((tag) => tag.toLocaleLowerCase("ru") === clean.toLocaleLowerCase("ru"));

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: globalThis.MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function add(raw: string) {
    const next = cleanTag(raw);
    if (!next) return;
    const canonical = known.find((tag) => tag.toLocaleLowerCase("ru") === next.toLocaleLowerCase("ru")) ?? next;
    if (tags.some((tag) => tag.toLocaleLowerCase("ru") === canonical.toLocaleLowerCase("ru"))) {
      setDraft("");
      return;
    }
    updateProject(project.id, { tags: [...tags, canonical] });
    rememberTag(canonical);
    setDraft("");
  }

  function search(tag: string) {
    setFilter("query", `#${tag}`);
    setDetail(null);
    if (view !== "home" && view !== "projects") setView("projects");
  }

  function toggle(event: ReactMouseEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const width = 224;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const top = window.innerHeight - rect.bottom < 220 ? Math.max(8, rect.top - 212) : rect.bottom + 6;
    setAnchor({ top, left });
    setOpen((value) => !value);
    setDraft("");
  }

  return (
    <div ref={rootRef} className="flex flex-wrap items-center gap-1.5">
      {tags.map((tag) => (
        <span key={tag} className="inline-flex items-center rounded-md bg-surface-2 text-xs font-medium">
          <button type="button" className="px-2 py-1" onClick={() => search(tag)}>
            #{tag}
          </button>
          <button
            type="button"
            aria-label={`Убрать ${tag}`}
            className="grid size-5 place-items-center rounded-md text-muted hover:text-ink"
            onClick={() => updateProject(project.id, { tags: tags.filter((item) => item !== tag) })}
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      {open && (
        <div className="relative">
          <input
            autoFocus
            value={draft}
            placeholder="Тег"
            className="h-7 w-32 rounded-md border border-line bg-surface-2 px-2 text-sm outline-none"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") { setOpen(false); return; }
              if (event.key !== "Enter" || !clean) return;
              event.preventDefault();
              const typed = clean.toLocaleLowerCase("ru");
              const preferred =
                suggestions.find((tag) => tag.toLocaleLowerCase("ru").startsWith(typed)) ?? draft;
              add(preferred);
            }}
          />
          {(suggestions.length > 0 || canCreate) && (
            <div className="absolute left-0 top-full z-modal mt-1 w-48 rounded-xl border border-line bg-surface p-1 shadow-soft">
              <ul className="max-h-40 overflow-y-auto">
                {suggestions.map((tag) => (
                  <li key={tag}>
                    <button
                      type="button"
                      className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-surface-2"
                      onClick={() => add(tag)}
                    >
                      #{tag}
                    </button>
                  </li>
                ))}
              </ul>
              {canCreate && (
                <button
                  type="button"
                  className="w-full rounded-lg px-2 py-1.5 text-left text-sm font-medium hover:bg-surface-2"
                  onClick={() => add(clean)}
                >
                  Добавить «{clean}»
                </button>
              )}
            </div>
          )}
        </div>
      )}
      <button
        ref={plusRef}
        type="button"
        aria-label="Добавить тег"
        title="Добавить тег"
        onClick={toggle}
        className="grid size-6 place-items-center rounded-md bg-surface-2 text-ink"
      >
        <Plus className="size-3.5" strokeWidth={2} />
      </button>
    </div>
  );
}
