import { useState } from "react";
import { ChevronLeft, ChevronRight, LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/cn";
import { canSeeVault, hello, KIND_LABEL, projectsCount, todayLabel, toneFill } from "@/lib/format";
import { can } from "@/lib/access";
import { useSessionUser, useStudio, useVisibleProjects } from "@/lib/store";
import type { Project } from "@/lib/types";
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

      <TodayFeed projects={active} />
      <DueCalendar projects={active} />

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
          <div className="stagger grid gap-2">
            {visible.map((project) => (
              <ProjectRow key={project.id} project={project} />
            ))}
          </div>
        ) : (
          <div className="stagger grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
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

function dayKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function TodayFeed({ projects }: { projects: Project[] }) {
  const people = useStudio((state) => state.people);
  const setDetail = useStudio((state) => state.setDetail);
  const today = dayKey(new Date());
  const items = projects
    .flatMap((project) => {
      const events = (project.history ?? [])
        .filter((event) => event.at.slice(0, 10) === today)
        .map((event) => ({
          id: event.id,
          at: event.at,
          projectId: project.id,
          projectName: project.name,
          userName: people.find((person) => person.id === event.userId)?.name ?? "",
          text: event.text,
        }));
      const opened = project.openedBy;
      if (opened && opened.at.slice(0, 10) === today) {
        events.push({
          id: `open-${project.id}`,
          at: opened.at,
          projectId: project.id,
          projectName: project.name,
          userName: people.find((person) => person.id === opened.userId)?.name ?? "",
          text: "Открыл файл",
        });
      }
      return events;
    })
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 20);
  if (!items.length) return null;
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">Сегодня</h2>
      <ul className="mt-3 grid gap-1">
        {items.map((item) => (
          <li key={item.id}>
            <button type="button" className="flex w-full items-baseline gap-3 rounded-2xl px-2 py-1.5 text-left hover:bg-surface" onClick={() => setDetail(item.projectId)}>
              <span className="w-12 shrink-0 text-xs text-muted">{new Date(item.at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}</span>
              <span className="min-w-0 flex-1 truncate text-sm">
                <span className="text-muted">{item.userName} </span>
                {item.text}
                <span className="text-muted"> · {item.projectName}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DueCalendar({ projects }: { projects: Project[] }) {
  const setDetail = useStudio((state) => state.setDetail);
  const [cursor, setCursor] = useState(() => new Date());
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const today = dayKey(new Date());
  const first = new Date(year, month, 1);
  const pad = (first.getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const cells: Array<number | null> = [...Array(pad).fill(null), ...Array.from({ length: count }, (_, index) => index + 1)];
  while (cells.length % 7) cells.push(null);
  const title = cursor.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold capitalize">{title}</h2>
        <div className="flex gap-1">
          <button type="button" aria-label="Предыдущий месяц" className="grid size-9 place-items-center rounded-full bg-surface" onClick={() => setCursor(new Date(year, month - 1, 1))}>
            <ChevronLeft className="size-4" />
          </button>
          <button type="button" aria-label="Следующий месяц" className="grid size-9 place-items-center rounded-full bg-surface" onClick={() => setCursor(new Date(year, month + 1, 1))}>
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted">
        {["пн", "вт", "ср", "чт", "пт", "сб", "вс"].map((day) => (
          <div key={day} className="py-1">{day}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((day, index) => {
          if (!day) return <div key={`empty-${index}`} />;
          const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const due = projects.filter((project) => (project.dueAt || "").slice(0, 10) === key);
          return (
            <div key={key} className={cn("cal-day min-h-20 rounded-2xl bg-surface p-1.5 text-left", key === today && "ring-1 ring-sky")}>
              <div className="text-xs font-semibold">{day}</div>
              {due.slice(0, 2).map((project) => {
                const late = key < today && project.status !== "done";
                return (
                  <button
                    key={project.id}
                    type="button"
                    title={project.name}
                    className={cn("mt-1 block w-full truncate rounded-lg px-1 text-left text-[11px]", late ? "bg-peach-soft text-danger" : "bg-surface-2")}
                    onClick={() => setDetail(project.id)}
                  >
                    {project.name}
                  </button>
                );
              })}
              {due.length > 2 && <div className="mt-1 px-1 text-[11px] text-muted">+{due.length - 2}</div>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
