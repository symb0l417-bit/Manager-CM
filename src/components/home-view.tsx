import { useState } from "react";
import { ChevronLeft, ChevronRight, LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/cn";
import { canSeeVault, hello, KIND_LABEL, projectsCount, todayLabel, toneFill } from "@/lib/format";
import { can } from "@/lib/access";
import { useSessionUser, useStudio, useVisibleProjects } from "@/lib/store";
import type { BoardItem, Project } from "@/lib/types";
import { Button, EmptyState, FolderShape, fieldClass, selectClass } from "@/components/ui";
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
  const local = useStudio((state) => state.boardLocal);
  const team = useStudio((state) => state.notes);
  const people = useStudio((state) => state.people);
  const sessionId = useStudio((state) => state.sessionUserId);
  const me = useSessionUser();
  const addBoardItem = useStudio((state) => state.addBoardItem);
  const toggleBoardItem = useStudio((state) => state.toggleBoardItem);
  const removeBoardItem = useStudio((state) => state.removeBoardItem);
  const [cursor, setCursor] = useState(() => new Date());
  const [selected, setSelected] = useState("");
  const [text, setText] = useState("");
  const [kind, setKind] = useState<BoardItem["kind"]>("task");
  const [scope, setScope] = useState<BoardItem["scope"]>("local");
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const today = dayKey(new Date());
  const first = new Date(year, month, 1);
  const pad = (first.getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const cells: Array<number | null> = [...Array(pad).fill(null), ...Array.from({ length: count }, (_, index) => index + 1)];
  while (cells.length % 7) cells.push(null);
  const title = cursor.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
  const items = [...local, ...team].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const picked = items.filter((item) => item.day === selected);
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold capitalize">{title}</h2>
        <div className="flex gap-1">
          <button type="button" aria-label="Предыдущий месяц" className="ui-press grid size-9 place-items-center rounded-full bg-surface" onClick={() => setCursor(new Date(year, month - 1, 1))}>
            <ChevronLeft className="size-4" />
          </button>
          <button type="button" aria-label="Следующий месяц" className="ui-press grid size-9 place-items-center rounded-full bg-surface" onClick={() => setCursor(new Date(year, month + 1, 1))}>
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
          const marks = items.filter((item) => item.day === key);
          const shown = [
            ...due.map((project) => ({ id: project.id, label: project.name, late: key < today && project.status !== "done", kind: "project" as const })),
            ...marks.map((item) => ({ id: item.id, label: item.text, late: false, kind: item.kind })),
          ];
          return (
            <div key={key} className={cn("cal-day min-h-24 rounded-2xl bg-surface p-1.5 text-left", key === today && "ring-1 ring-sky", selected === key && "ring-2 ring-ink")}>
              <button type="button" className="text-xs font-semibold" onClick={() => setSelected(key)}>
                {day}
              </button>
              {shown.slice(0, 2).map((entry) =>
                entry.kind === "project" ? (
                  <button
                    key={entry.id}
                    type="button"
                    title={entry.label}
                    className={cn("mt-1 block w-full truncate rounded-lg px-1 text-left text-[11px]", entry.late ? "bg-peach-soft text-danger" : "bg-surface-2")}
                    onClick={() => setDetail(entry.id)}
                  >
                    {entry.label}
                  </button>
                ) : (
                  <button
                    key={entry.id}
                    type="button"
                    title={entry.label}
                    className={cn("mt-1 block w-full truncate rounded-lg px-1 text-left text-[11px]", entry.kind === "note" ? "bg-lilac-soft" : "bg-sky-soft")}
                    onClick={() => setSelected(key)}
                  >
                    {entry.label}
                  </button>
                ),
              )}
              {shown.length > 2 && <div className="mt-1 px-1 text-[11px] text-muted">+{shown.length - 2}</div>}
            </div>
          );
        })}
      </div>
      {selected && (
        <form
          className="anim-rise mt-3 rounded-3xl bg-surface p-3"
          onSubmit={(event) => {
            event.preventDefault();
            addBoardItem(selected, kind, scope, text);
            setText("");
          }}
        >
          <p className="text-sm font-medium">{selected}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <input className={`${fieldClass} min-w-48 flex-1`} value={text} placeholder="Задача или заметка" onChange={(event) => setText(event.target.value)} />
            <select className={selectClass} value={kind} onChange={(event) => setKind(event.target.value as BoardItem["kind"])}>
              <option value="task">Задача</option>
              <option value="note">Заметка</option>
            </select>
            <select className={selectClass} value={scope} onChange={(event) => setScope(event.target.value as BoardItem["scope"])}>
              <option value="local">Только здесь</option>
              <option value="team">Команда</option>
            </select>
            <Button type="submit" disabled={!text.trim()}>Добавить</Button>
          </div>
          <ul className="mt-3 grid gap-1">
            {picked.map((item) => {
              const mine = item.userId === sessionId;
              const author = people.find((person) => person.id === item.userId)?.name ?? "";
              return (
                <li key={item.id} className="flex items-center gap-2 rounded-2xl px-1 py-1 text-sm">
                  {item.kind === "task" ? (
                    <button type="button" aria-label={item.done ? "Снять" : "Готово"} className="grid size-5 place-items-center rounded-full border border-line" onClick={() => toggleBoardItem(item.id)}>
                      {item.done ? "✓" : ""}
                    </button>
                  ) : (
                    <span className="size-2 rounded-full bg-lilac" />
                  )}
                  <span className={cn("min-w-0 flex-1 truncate", item.done && "text-muted line-through")}>{item.text}</span>
                  <span className="shrink-0 text-xs text-muted">{item.scope === "team" ? author || "Команда" : "Здесь"}</span>
                  {(item.scope === "local" || mine || me?.role === "admin") && (
                    <button type="button" className="text-xs text-danger" onClick={() => removeBoardItem(item.id)}>Удалить</button>
                  )}
                </li>
              );
            })}
          </ul>
        </form>
      )}
    </section>
  );
}
