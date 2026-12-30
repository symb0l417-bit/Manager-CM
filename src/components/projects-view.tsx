import { useState } from "react";
import { LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/cn";
import { can } from "@/lib/access";
import { useSessionUser, useStudio, useVisibleProjects } from "@/lib/store";
import { Button, EmptyState } from "@/components/ui";
import { ProjectCard, ProjectRow } from "@/components/project-card";

export function ProjectsView() {
  const projects = useVisibleProjects();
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
        <div className="stagger grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      ) : (
        <div className="stagger grid gap-2">
          {projects.map((project) => (
            <ProjectRow key={project.id} project={project} />
          ))}
        </div>
      )}
    </div>
  );
}
