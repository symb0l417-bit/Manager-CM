import { useState } from "react";
import { LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatSmart, statusClass, statusLabel, typeLabel } from "@/lib/format";
import { can } from "@/lib/access";
import { useSessionUser, useStudio, useVisibleProjects } from "@/lib/store";
import { coverSrc } from "@/lib/remote";
import { AvatarStack, Button, EmptyState, Mountains } from "@/components/ui";
import { ProjectCard } from "@/components/project-card";

export function ProjectsView() {
  const projects = useVisibleProjects();
  const people = useStudio((state) => state.people);
  const types = useStudio((state) => state.types);
  const setDetail = useStudio((state) => state.setDetail);
  const clearFilters = useStudio((state) => state.clearFilters);
  const setModal = useStudio((state) => state.setModal);
  const user = useSessionUser();
  const roles = useStudio((state) => state.settings.roles);
  const [layout, setLayout] = useState<"grid" | "list">("list");

  return (
    <div className="pt-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Проекты</h1>
          <p className="text-sm text-muted tabular-nums">{projects.length} в выборке</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-full border border-line bg-surface p-1">
            <button
              type="button"
              aria-label="Список"
              aria-pressed={layout === "list"}
              onClick={() => setLayout("list")}
              className={cn(
                "grid size-9 place-items-center rounded-full",
                layout === "list" && "bg-sky-soft",
              )}
            >
              <List className="size-4" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              aria-label="Сетка"
              aria-pressed={layout === "grid"}
              onClick={() => setLayout("grid")}
              className={cn(
                "grid size-9 place-items-center rounded-full",
                layout === "grid" && "bg-sky-soft",
              )}
            >
              <LayoutGrid className="size-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </div>
      {projects.length === 0 ? (
        <EmptyState
          title="Проектов нет"
          text="Создайте первый из шаблона или ослабьте фильтры."
          action={
            <div className="flex justify-center gap-2">
              <Button variant="soft" onClick={clearFilters}>
                Сбросить
              </Button>
              {user && can(user, roles, "project.create") && <Button onClick={() => setModal({ kind: "create" })}>Новый проект</Button>}
            </div>
          }
        />
      ) : layout === "grid" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      ) : (
        <div className="grid gap-2">
          {projects.map((project) => {
            const type = types.find((item) => item.id === project.typeId);
            const assignees = project.assigneeIds
              .map((id) => people.find((person) => person.id === id))
              .filter((person) => person !== undefined);
            return (
              <button
                key={project.id}
                type="button"
                onClick={() => setDetail(project.id)}
                className="flex items-center gap-3 rounded-3xl border border-line bg-surface p-2 text-left"
              >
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
                </span>
                <span className={cn("hidden rounded-full px-2.5 py-1 text-xs font-semibold sm:inline", project.archived ? "bg-mint-soft" : statusClass(project.status))}>
                  {project.archived ? "Архив" : statusLabel(project.status)}
                </span>
                <AvatarStack people={assignees} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
