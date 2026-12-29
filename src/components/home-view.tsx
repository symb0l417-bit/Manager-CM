import { useState } from "react";
import { LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/cn";
import { canSeeVault, hello, KIND_LABEL, projectsCount, todayLabel, toneFill } from "@/lib/format";
import { can } from "@/lib/access";
import { useSessionUser, useStudio, useVisibleProjects } from "@/lib/store";
import { Button, EmptyState, FolderShape } from "@/components/ui";
import { ProjectCard, ProjectRow } from "@/components/project-card";

export function HomeView() {
  const user = useSessionUser();
  const vaults = useStudio((state) => state.vaults);
  const projects = useStudio((state) => state.projects);
  const filters = useStudio((state) => state.filters);
  const openVault = useStudio((state) => state.openVault);
  const clearFilters = useStudio((state) => state.clearFilters);
  const setModal = useStudio((state) => state.setModal);
  const roles = useStudio((state) => state.settings.roles);
  const visible = useVisibleProjects();
  const [layout, setLayout] = useState<"list" | "grid">("list");
  if (!user) return null;

  const mine = vaults.filter((vault) => canSeeVault(user, vault, roles));
  const active = projects.filter(
    (project) => !project.archived && mine.some((vault) => vault.id === project.vaultId),
  );

  return (
    <div className="pt-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{todayLabel()}</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">{hello(user.name)}</h1>
        </div>
        <div className="flex gap-6 text-sm">
          <Stat value={active.filter((item) => item.status === "progress").length} label="в работе" />
          <Stat value={active.filter((item) => item.status === "review").length} label="на проверке" />
          <Stat value={visible.length} label="в выборке" />
        </div>
      </div>

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Хранилища</h2>
          {can(user, roles, "vault.edit") && (
            <Button variant="ghost" size="sm" onClick={() => setModal({ kind: "vault" })}>
              Подключить
            </Button>
          )}
        </div>
        <div className="flex gap-4 overflow-x-auto pb-3 pt-2">
          {mine.map((vault, index) => {
            const count = projects.filter((project) => project.vaultId === vault.id).length;
            const activeVault = filters.vaultId === vault.id;
            return (
              <button
                key={vault.id}
                type="button"
                onClick={() => openVault(vault.id)}
                className={cn("vault-folder anim-rise relative mt-1 h-40 w-52 shrink-0 text-left", activeVault && "is-active")}
                style={{ animationDelay: `${index * 70}ms` }}
              >
                <FolderShape tone={vault.tone} className="h-36">
                  <span className="flex h-full flex-col px-4 pb-3 pt-4">
                    <span className="flex items-center gap-2 text-xs font-medium text-muted">
                      <span className={cn("size-2.5 rounded-full", toneFill[vault.tone])} />
                      {KIND_LABEL[vault.kind]}
                    </span>
                    <span className="mt-1 block truncate font-semibold">{vault.name}</span>
                    <span className="mt-auto block text-sm text-muted">{projectsCount(count)}</span>
                  </span>
                </FolderShape>
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Проекты</h2>
          <div className="flex rounded-full border border-line bg-surface p-1">
            <button
              type="button"
              aria-label="Список"
              aria-pressed={layout === "list"}
              onClick={() => setLayout("list")}
              className={cn("grid size-9 place-items-center rounded-full", layout === "list" && "bg-sky-soft")}
            >
              <List className="size-4" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              aria-label="Сетка"
              aria-pressed={layout === "grid"}
              onClick={() => setLayout("grid")}
              className={cn("grid size-9 place-items-center rounded-full", layout === "grid" && "bg-sky-soft")}
            >
              <LayoutGrid className="size-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
        {visible.length === 0 ? (
          <EmptyState
            title="В этой выборке пусто"
            text="Смените фильтры или соберите новый проект из шаблона."
            action={
              <Button variant="soft" onClick={clearFilters}>
                Сбросить фильтры
              </Button>
            }
          />
        ) : layout === "list" ? (
          <div className="grid gap-2">
            {visible.map((project) => (
              <ProjectRow key={project.id} project={project} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visible.map((project, index) => (
              <div key={project.id} className="anim-rise" style={{ animationDelay: `${index * 40}ms` }}>
                <ProjectCard project={project} />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="text-right">
      <div className="text-xl font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  );
}
