import { useState } from "react";
import { ArrowUpRight, Check, PackageOpen } from "lucide-react";
import { cn } from "@/lib/cn";
import { detectWorkingFile, dueState, formatDue, formatSmart, freshOpen, statusClass, statusLabel, toneBg, typeLabel, workExtensions, workingCandidates } from "@/lib/format";
import { coverSrc } from "@/lib/remote";
import { useStudio } from "@/lib/store";
import type { Project } from "@/lib/types";
import { AppGlyph, AvatarStack, Mountains } from "@/components/ui";

export function ProjectCard({ project }: { project: Project }) {
  const people = useStudio((state) => state.people);
  const types = useStudio((state) => state.types);
  const vaults = useStudio((state) => state.vaults);
  const selecting = useStudio((state) => state.selecting);
  const selected = useStudio((state) => state.selectedIds.includes(project.id));
  const toggleSelected = useStudio((state) => state.toggleSelected);
  const setDetail = useStudio((state) => state.setDetail);
  const setModal = useStudio((state) => state.setModal);
  const pushToast = useStudio((state) => state.pushToast);
  const [hot, setHot] = useState(false);
  const type = types.find((item) => item.id === project.typeId);
  const vault = vaults.find((item) => item.id === project.vaultId);
  const assignees = project.assigneeIds
    .map((id) => people.find((person) => person.id === id))
    .filter((person) => person !== undefined);
  const latest = project.versions[0];
  const extensions = workExtensions(useStudio((state) => state.settings));
  const candidates = workingCandidates(project.files, extensions);
  const working = project.workingFile ?? detectWorkingFile(project.files, extensions);

  async function take(file?: File) {
    if (!file) return;
    try {
      const data = await file.arrayBuffer();
      if (data.byteLength > 12_000_000) throw new Error("Файл больше 12 МБ");
      const src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
        reader.readAsDataURL(file);
      });
      setModal({ kind: "crop", projectId: project.id, src });
    } catch (error) {
      pushToast(error instanceof Error ? error.message : "Не удалось загрузить");
    }
  }

  return (
    <article
      className={cn(
        "card-lift relative overflow-hidden rounded-[1.6rem] border border-line bg-surface shadow-soft",
        selected && "ring-2 ring-inset ring-sky",
        hot && "ring-2 ring-inset ring-peach",
      )}
      onDragOver={(event) => {
        if (![...event.dataTransfer.types].includes("Files")) return;
        event.preventDefault();
        setHot(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHot(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setHot(false);
        void take(event.dataTransfer.files?.[0]);
      }}
    >
      <button
        type="button"
        onClick={() => (selecting ? toggleSelected(project.id) : setDetail(project.id))}
        className="block w-full text-left"
      >
        <div className="cover-zoom relative aspect-[16/9] overflow-hidden bg-surface-2">
          {project.cover ? (
            <img src={coverSrc(project.cover)} alt={project.name} className="h-full w-full object-cover" draggable={false} />
          ) : (
            <Mountains />
          )}
          <span className={cn("absolute top-3 left-3 rounded-full px-2.5 py-1 text-xs font-semibold", project.archived ? "chip-photo" : statusClass(project.status))}>
            {project.archived ? "Архив" : statusLabel(project.status)}
          </span>
          {selecting && (
            <span className={cn("absolute right-3 bottom-3 grid size-7 place-items-center rounded-full", selected ? "bg-ink text-bg" : "border border-paper bg-ink-fixed text-paper")}>
              {selected && <Check className="size-4" strokeWidth={2} />}
            </span>
          )}
        </div>
        <div className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="truncate text-lg font-semibold leading-tight">{project.name}</h3>
              <p className="mt-1 text-sm text-muted">{vault?.name ?? "Хранилище"}</p>
            </div>
            {type && (
              <span className={cn("grid size-10 shrink-0 place-items-center rounded-2xl", toneBg[type.tone])}>
                <AppGlyph id={type.appId} className="size-4" />
              </span>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-muted">
            <span>{type ? typeLabel(type) : "Проект"}</span>
            <span>{latest ? latest.label : "без версий"}</span>
            <span>{formatSmart(project.updatedAt)}</span>
          </div>
          {(project.tags ?? []).length > 0 && (
            <p className="truncate text-xs text-muted">{(project.tags ?? []).map((tag) => `#${tag}`).join(" ")}</p>
          )}
          <ProjectFacts project={project} />
          <AvatarStack people={assignees} />
        </div>
      </button>
      <button
        type="button"
        title={working ? working : "Выберите рабочий файл"}
        onClick={() => setModal({ kind: "working", projectId: project.id })}
        className="absolute top-3 right-3 grid size-9 place-items-center rounded-full bg-surface text-ink shadow-soft"
      >
        {candidates.length === 0 ? (
          <PackageOpen className="size-4 text-muted" />
        ) : working ? (
          <AppGlyph id={type?.appId ?? "photoshop"} className="size-4" />
        ) : (
          <span className="text-sm font-bold text-danger">!</span>
        )}
      </button>
      {selecting && (
        <button
          type="button"
          aria-label={`Открыть ${project.name}`}
          onClick={() => setDetail(project.id)}
          className="absolute top-5 right-3 grid size-9 place-items-center rounded-full chip-photo"
        >
          <ArrowUpRight className="size-4" />
        </button>
      )}
      {hot && (
        <div className="scrim absolute inset-0 grid place-items-center text-sm font-semibold text-paper">
          Отпустите изображение
        </div>
      )}
    </article>
  );
}

function ProjectFacts({ project }: { project: Project }) {
  const people = useStudio((state) => state.people);
  const open = freshOpen(project);
  const who = open ? people.find((person) => person.id === open.userId) : undefined;
  const due = dueState(project.dueAt, project.status, project.archived);
  if (!who && !due) return null;
  return (
    <span className="mt-0.5 block truncate text-xs">
      {who && <span className="text-peach">Открыто у {who.name}</span>}
      {who && due && <span className="text-muted"> · </span>}
      {due && <span className={due.late ? "font-semibold text-danger" : "text-muted"}>{due.late ? "Просрочен" : "до"} {formatDue(due.day)}</span>}
    </span>
  );
}

export function ProjectRow({ project }: { project: Project }) {
  const people = useStudio((state) => state.people);
  const types = useStudio((state) => state.types);
  const selecting = useStudio((state) => state.selecting);
  const selected = useStudio((state) => state.selectedIds.includes(project.id));
  const toggleSelected = useStudio((state) => state.toggleSelected);
  const setDetail = useStudio((state) => state.setDetail);
  const type = types.find((item) => item.id === project.typeId);
  const assignees = project.assigneeIds
    .map((id) => people.find((person) => person.id === id))
    .filter((person) => person !== undefined);

  return (
    <button
      type="button"
      onClick={() => (selecting ? toggleSelected(project.id) : setDetail(project.id))}
      className={cn(
        "row-hover flex w-full items-center gap-3 rounded-3xl border border-line bg-surface p-2 text-left",
        selected && "bg-sky-soft ring-2 ring-inset ring-sky",
      )}
    >
      {selecting && (
        <span
          className={cn(
            "grid size-6 shrink-0 place-items-center rounded-full border",
            selected ? "border-sky bg-sky text-paper" : "border-line bg-surface",
          )}
        >
          {selected && <Check className="size-3.5" strokeWidth={2.5} />}
        </span>
      )}
      <div className="relative size-16 shrink-0 overflow-hidden rounded-2xl bg-surface-2">
        {project.cover ? (
          <img src={coverSrc(project.cover)} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <Mountains className="absolute inset-0" />
        )}
      </div>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{project.name}</span>
        <span className="block text-sm text-muted">
          {type ? typeLabel(type) : "Проект"} · {formatSmart(project.updatedAt)}
        </span>
        {(project.tags ?? []).length > 0 && (
          <span className="mt-0.5 block truncate text-xs text-muted">
            {(project.tags ?? []).map((tag) => `#${tag}`).join(" ")}
          </span>
        )}
        <ProjectFacts project={project} />
      </span>
      <span className={cn("hidden rounded-full px-2.5 py-1 text-xs font-semibold sm:inline", project.archived ? "bg-mint-soft" : statusClass(project.status))}>
        {project.archived ? "Архив" : statusLabel(project.status)}
      </span>
      <AvatarStack people={assignees} />
    </button>
  );
}
