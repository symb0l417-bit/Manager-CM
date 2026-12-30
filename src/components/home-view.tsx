import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/cn";
import { canSeeByGroups, canSeeVault, hello, KIND_LABEL, projectsCount, todayLabel, toneFill } from "@/lib/format";
import { can } from "@/lib/access";
import { useSessionUser, useStudio, useVisibleProjects } from "@/lib/store";
import type { BoardItem, Person, Project, TeamGroup } from "@/lib/types";
import { Button, EmptyState, FolderShape, ModalFrame, fieldClass, selectClass } from "@/components/ui";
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
  const groups = useStudio((state) => state.settings.groups);
  const visible = useVisibleProjects();
  const [layout, setLayout] = useState<"list" | "grid">("list");
  if (!user) return null;

  const mine = vaults.filter((vault) => canSeeVault(user, vault, roles));
  const active = projects.filter(
    (project) => !project.archived && mine.some((vault) => vault.id === project.vaultId) && canSeeByGroups(user, project.groupIds, groups),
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

      <DueCalendar projects={active} />
      <TodayFeed projects={active} />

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
  const [page, setPage] = useState(0);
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
    .sort((a, b) => b.at.localeCompare(a.at));
  const pages = Math.max(1, Math.ceil(items.length / 10));
  const safePage = Math.min(page, pages - 1);
  const shown = items.slice(safePage * 10, safePage * 10 + 10);
  if (!items.length) return null;
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">Сегодня</h2>
      <div className="mt-3 flex items-stretch gap-2">
        <ul className="grid min-w-0 flex-1 gap-1">
          {shown.map((item) => (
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
        {pages > 1 && (
          <div className="flex w-8 shrink-0 flex-col items-center justify-center gap-1.5">
            <button type="button" aria-label="Выше" disabled={safePage === 0} className="ui-press grid size-7 place-items-center rounded-full bg-surface disabled:opacity-30" onClick={() => setPage(safePage - 1)}>
              <ChevronUp className="size-4" />
            </button>
            {Array.from({ length: pages }, (_, index) => (
              <button
                key={index}
                type="button"
                aria-label={`Страница ${index + 1}`}
                className={cn("size-1.5 rounded-full", index === safePage ? "bg-ink" : "bg-line")}
                onClick={() => setPage(index)}
              />
            ))}
            <button type="button" aria-label="Ниже" disabled={safePage >= pages - 1} className="ui-press grid size-7 place-items-center rounded-full bg-surface disabled:opacity-30" onClick={() => setPage(safePage + 1)}>
              <ChevronDown className="size-4" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function DueCalendar({ projects }: { projects: Project[] }) {
  const setDetail = useStudio((state) => state.setDetail);
  const local = useStudio((state) => state.boardLocal);
  const team = useStudio((state) => state.notes);
  const people = useStudio((state) => state.people);
  const groups = useStudio((state) => state.settings.groups) ?? [];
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
  const [pickedGroups, setPickedGroups] = useState<string[]>([]);
  const [repeatUnit, setRepeatUnit] = useState<BoardItem["repeat"]>("");
  const [every, setEvery] = useState(1);
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [monthMode, setMonthMode] = useState<"date" | "weekday">("date");
  const [endMode, setEndMode] = useState<"never" | "date" | "count">("never");
  const [until, setUntil] = useState("");
  const [times, setTimes] = useState(10);
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const today = dayKey(new Date());
  const first = new Date(year, month, 1);
  const pad = (first.getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const cells: Array<number | null> = [...Array(pad).fill(null), ...Array.from({ length: count }, (_, index) => index + 1)];
  while (cells.length % 7) cells.push(null);
  const title = cursor.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
  const visibleTeam = team.filter((item) => canSeeByGroups(me, item.groupIds, groups));
  const items = [...local, ...visibleTeam].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const picked = items.filter((item) => occursOn(item, selected));
  const assignable = me?.role === "admin" ? groups : groups.filter((group) => group.memberIds.includes(me?.id || ""));
  return (
    <section className="mt-8 overflow-hidden rounded-[28px] border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <button type="button" aria-label="Предыдущий месяц" className="ui-press grid size-9 place-items-center rounded-full hover:bg-surface-2" onClick={() => setCursor(new Date(year, month - 1, 1))}>
          <ChevronLeft className="size-4" />
        </button>
        <h2 className="text-base font-semibold capitalize">{title}</h2>
        <button type="button" aria-label="Следующий месяц" className="ui-press grid size-9 place-items-center rounded-full hover:bg-surface-2" onClick={() => setCursor(new Date(year, month + 1, 1))}>
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 border-b border-line text-center text-[11px] font-medium tracking-wide text-muted">
        {["пн", "вт", "ср", "чт", "пт", "сб", "вс"].map((day) => (
          <div key={day} className="py-2">{day}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((day, index) => {
          const edge = index % 7 === 6;
          if (!day) return <div key={`empty-${index}`} className={cn("min-h-28 border-b border-line/70 bg-bg/40", !edge && "border-r")} />;
          const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const due = projects.filter((project) => (project.dueAt || "").slice(0, 10) === key);
          const marks = items.filter((item) => occursOn(item, key));
          const shown = [
            ...due.map((project) => ({ id: project.id, label: project.name, late: key < today && project.status !== "done", kind: "project" as const, done: false })),
            ...marks.map((item) => ({ id: item.id, label: item.text, late: false, kind: item.kind, done: taskDone(item, key) })),
          ];
          return (
            <div
              key={key}
              className={cn(
                "cal-day min-h-28 cursor-pointer border-b border-line/70 p-1.5 text-left",
                !edge && "border-r",
                selected === key && "bg-sky-soft/70",
              )}
              onClick={() => setSelected(key)}
            >
              <button
                type="button"
                className={cn(
                  "grid size-6 place-items-center rounded-full text-xs font-semibold",
                  key === today && "bg-sky text-bg",
                )}
                onClick={() => setSelected(key)}
              >
                {day}
              </button>
              {shown.slice(0, 3).map((entry) =>
                entry.kind === "project" ? (
                  <button
                    key={entry.id}
                    type="button"
                    title={entry.label}
                    className={cn("mt-1 block w-full truncate rounded-md px-1 text-left text-[11px]", entry.late ? "bg-peach-soft text-danger" : "bg-bg")}
                    onClick={(event) => {
                      event.stopPropagation();
                      setDetail(entry.id);
                    }}
                  >
                    {entry.label}
                  </button>
                ) : (
                  <button
                    key={entry.id}
                    type="button"
                    title={entry.label}
                    className="mt-1 flex w-full items-center gap-1 truncate text-left text-[11px]"
                    onClick={() => setSelected(key)}
                  >
                    <span className={cn("size-1.5 shrink-0 rounded-full", entry.kind === "note" ? "bg-lilac" : "bg-sky")} />
                    <span className={cn("truncate", entry.done && "text-muted line-through")}>{entry.label}</span>
                  </button>
                ),
              )}
              {shown.length > 3 && <div className="mt-1 px-1 text-[11px] text-muted">+{shown.length - 3}</div>}
            </div>
          );
        })}
      </div>
      {selected && (
        <ModalFrame
          wide
          title={new Date(`${selected}T12:00:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "long", weekday: "long" })}
          onClose={() => setSelected("")}
        >
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              addBoardItem(selected, kind, scope, text, scope === "team" ? pickedGroups : [], kind === "task" && repeatUnit
                ? {
                    unit: repeatUnit,
                    every,
                    weekdays: repeatUnit === "week" ? (weekdays.length ? weekdays : [parseDay(selected).getDay()]) : [],
                    monthMode,
                    until: endMode === "date" ? until : "",
                    count: endMode === "count" ? times : 0,
                  }
                : undefined);
              setText("");
            }}
          >
            <input className={fieldClass} value={text} placeholder="Задача или заметка" onChange={(event) => setText(event.target.value)} />
            <div className="flex flex-wrap gap-2">
              <select className={selectClass} value={kind} onChange={(event) => setKind(event.target.value as BoardItem["kind"])}>
                <option value="task">Задача</option>
                <option value="note">Заметка</option>
              </select>
              <select className={selectClass} value={scope} onChange={(event) => setScope(event.target.value as BoardItem["scope"])}>
                <option value="local">Лично</option>
                <option value="team">Команда</option>
              </select>
              {kind === "task" && (
                <select className={selectClass} value={repeatUnit || ""} onChange={(event) => setRepeatUnit(event.target.value as BoardItem["repeat"])}>
                  <option value="">Без повтора</option>
                  <option value="day">Дни</option>
                  <option value="week">Недели</option>
                  <option value="month">Месяцы</option>
                  <option value="year">Годы</option>
                </select>
              )}
              <Button type="submit" disabled={!text.trim()}>Добавить</Button>
            </div>
            {kind === "task" && repeatUnit && (
              <div className="grid gap-2 rounded-2xl bg-surface-2 p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted">Каждые</span>
                  <input
                    className="h-10 w-16 rounded-full border border-line bg-surface px-3 text-sm"
                    type="number"
                    min={1}
                    max={99}
                    value={every}
                    onChange={(event) => setEvery(Math.min(99, Math.max(1, Number(event.target.value) || 1)))}
                  />
                  <span className="text-xs text-muted">{repeatNoun(repeatUnit, every)}</span>
                </div>
                {repeatUnit === "week" && (
                  <div className="flex flex-wrap gap-1">
                    {WEEKDAYS.map((entry) => {
                      const active = (weekdays.length ? weekdays : [parseDay(selected).getDay()]).includes(entry.id);
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          aria-pressed={active}
                          className={active ? "rounded-full bg-ink px-2.5 py-1 text-xs text-bg" : "rounded-full bg-surface px-2.5 py-1 text-xs"}
                          onClick={() => {
                            const base = weekdays.length ? weekdays : [parseDay(selected).getDay()];
                            setWeekdays(active ? (base.length > 1 ? base.filter((id) => id !== entry.id) : base) : [...base, entry.id]);
                          }}
                        >
                          {entry.label}
                        </button>
                      );
                    })}
                  </div>
                )}
                {repeatUnit === "month" && (
                  <div className="flex flex-wrap gap-1">
                    <button type="button" className={monthMode === "date" ? "rounded-full bg-ink px-3 py-1 text-xs text-bg" : "rounded-full bg-surface px-3 py-1 text-xs"} onClick={() => setMonthMode("date")}>Это число</button>
                    <button type="button" className={monthMode === "weekday" ? "rounded-full bg-ink px-3 py-1 text-xs text-bg" : "rounded-full bg-surface px-3 py-1 text-xs"} onClick={() => setMonthMode("weekday")}>Этот день недели</button>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <select className={selectClass} value={endMode} onChange={(event) => setEndMode(event.target.value as "never" | "date" | "count")}>
                    <option value="never">Без конца</option>
                    <option value="date">До даты</option>
                    <option value="count">Сколько раз</option>
                  </select>
                  {endMode === "date" && (
                    <input className={selectClass} type="date" value={until} min={selected} onChange={(event) => setUntil(event.target.value)} />
                  )}
                  {endMode === "count" && (
                    <input
                      className="h-10 w-16 rounded-full border border-line bg-surface px-3 text-sm"
                      type="number"
                      min={1}
                      max={999}
                      value={times}
                      onChange={(event) => setTimes(Math.min(999, Math.max(1, Number(event.target.value) || 1)))}
                    />
                  )}
                </div>
              </div>
            )}
            {scope === "team" && assignable.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {assignable.map((group) => {
                  const on = pickedGroups.includes(group.id);
                  return (
                    <button
                      key={group.id}
                      type="button"
                      aria-pressed={on}
                      className={on ? "rounded-full bg-ink px-3 py-1 text-xs text-bg" : "rounded-full bg-surface-2 px-3 py-1 text-xs"}
                      onClick={() => setPickedGroups((current) => (on ? current.filter((id) => id !== group.id) : [...current, group.id]))}
                    >
                      {group.name}
                    </button>
                  );
                })}
              </div>
            )}
          </form>
          <DayList title="Проекты" empty="Нет проектов">
            {projects
              .filter((project) => (project.dueAt || "").slice(0, 10) === selected)
              .map((project) => (
                <li key={project.id} className="flex items-center gap-2 py-1 text-sm">
                  <button type="button" className="min-w-0 flex-1 truncate text-left font-medium" onClick={() => setDetail(project.id)}>
                    {project.name}
                  </button>
                </li>
              ))}
          </DayList>
          <DayList title="Задачи" empty="Нет задач">
            {picked.filter((item) => item.kind === "task").map((item) => (
              <DayRow key={item.id} item={item} day={selected} people={people} groups={groups} sessionId={sessionId} admin={me?.role === "admin"} onToggle={toggleBoardItem} onRemove={removeBoardItem} />
            ))}
          </DayList>
          <DayList title="Заметки" empty="Нет заметок">
            {picked.filter((item) => item.kind === "note").map((item) => (
              <DayRow key={item.id} item={item} day={selected} people={people} groups={groups} sessionId={sessionId} admin={me?.role === "admin"} onToggle={toggleBoardItem} onRemove={removeBoardItem} />
            ))}
          </DayList>
        </ModalFrame>
      )}
    </section>
  );
}

function DayList({ title, empty, children }: { title: string; empty: string; children: ReactNode }) {
  const list = Array.isArray(children) ? children.filter(Boolean) : children ? [children] : [];
  return (
    <section className="mt-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      {list.length === 0 ? <p className="mt-1 text-sm text-muted">{empty}</p> : <ul className="mt-1">{children}</ul>}
    </section>
  );
}

function DayRow({
  item,
  day,
  people,
  groups,
  sessionId,
  admin,
  onToggle,
  onRemove,
}: {
  item: BoardItem;
  day: string;
  people: Person[];
  groups: TeamGroup[];
  sessionId: string | null;
  admin: boolean;
  onToggle: (id: string, day?: string) => void;
  onRemove: (id: string) => void;
}) {
  const done = taskDone(item, day);
  const mine = item.userId === sessionId;
  const author = people.find((person) => person.id === item.userId)?.name ?? "";
  const names = (item.groupIds ?? []).map((id) => groups.find((group) => group.id === id)?.name).filter(Boolean);
  const repeatLabel = describeRepeat(item);
  return (
    <li className="flex items-center gap-2 py-1 text-sm">
      {item.kind === "task" ? (
        <button type="button" aria-label={done ? "Снять" : "Готово"} className="grid size-5 place-items-center rounded-full border border-line" onClick={() => onToggle(item.id, day)}>
          {done ? "✓" : ""}
        </button>
      ) : (
        <span className="size-2 rounded-full bg-lilac" />
      )}
      <span className={cn("min-w-0 flex-1 truncate", done && "text-muted line-through")}>{item.text}</span>
      <span className="shrink-0 text-xs text-muted">
        {item.scope === "team" ? author || "Команда" : "Лично"}
        {repeatLabel ? ` · ${repeatLabel}` : ""}
        {names.length ? ` · ${names.join(", ")}` : ""}
      </span>
      {(item.scope === "local" || mine || admin) && (
        <button type="button" className="text-xs text-danger" onClick={() => onRemove(item.id)}>Удалить</button>
      )}
    </li>
  );
}

const WEEKDAYS = [
  { id: 1, label: "пн" },
  { id: 2, label: "вт" },
  { id: 3, label: "ср" },
  { id: 4, label: "чт" },
  { id: 5, label: "пт" },
  { id: 6, label: "сб" },
  { id: 0, label: "вс" },
];

function plural(value: number, one: string, few: string, many: string) {
  const mod10 = value % 10;
  const mod100 = value % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function repeatNoun(unit: BoardItem["repeat"], every: number) {
  if (unit === "week") return plural(every, "неделю", "недели", "недель");
  if (unit === "month") return plural(every, "месяц", "месяца", "месяцев");
  if (unit === "year") return plural(every, "год", "года", "лет");
  return plural(every, "день", "дня", "дней");
}

function describeRepeat(item: BoardItem) {
  if (!item.repeat) return "";
  const every = Math.max(1, item.every || 1);
  const once: Record<string, string> = { day: "каждый день", week: "каждую неделю", month: "каждый месяц", year: "каждый год" };
  const base = every === 1 ? once[item.repeat] : `каждые ${every} ${repeatNoun(item.repeat, every)}`;
  const days = item.repeat === "week" && item.weekdays?.length
    ? ` (${item.weekdays.map((id) => WEEKDAYS.find((entry) => entry.id === id)?.label).filter(Boolean).join(" ")})`
    : "";
  const mode = item.repeat === "month" && item.monthMode === "weekday" ? ", день недели" : "";
  const end = item.count ? `, ${item.count} раз` : item.until && item.until !== autoUntil(item.day) ? `, до ${item.until}` : "";
  return `${base}${days}${mode}${end}`;
}

function parseDay(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

function occursOn(item: BoardItem, key: string) {
  if (!hits(item, key)) return false;
  const count = item.count || 0;
  if (!count) return true;
  let seen = 0;
  const cursor = parseDay(item.day);
  const target = parseDay(key).getTime();
  for (let step = 0; step < 20000 && cursor.getTime() <= target; step += 1) {
    const stamp = dayKey(cursor);
    if (hits(item, stamp)) {
      seen += 1;
      if (stamp === key) return seen <= count;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return false;
}

function autoUntil(day: string) {
  const date = parseDay(day);
  date.setDate(date.getDate() + 90);
  return dayKey(date);
}

function hits(item: BoardItem, key: string) {
  if (!key || key < item.day || !item.repeat) return Boolean(key) && item.day === key;
  const until = item.until && item.until !== autoUntil(item.day) ? item.until : "";
  if (until && key > until) return false;
  const every = Math.max(1, item.every || 1);
  const diff = dayDiff(item.day, key);
  if (diff < 0) return false;
  if (item.repeat === "day") return diff % every === 0;
  if (item.repeat === "week") {
    const wanted = item.weekdays?.length ? item.weekdays : [parseDay(item.day).getDay()];
    if (!wanted.includes(parseDay(key).getDay())) return false;
    return weekIndex(item.day, key) % every === 0;
  }
  if (item.repeat === "year") {
    const from = parseDay(item.day);
    const to = parseDay(key);
    const years = to.getFullYear() - from.getFullYear();
    if (years < 0 || years % every !== 0) return false;
    const last = new Date(to.getFullYear(), from.getMonth() + 1, 0).getDate();
    return to.getMonth() === from.getMonth() && to.getDate() === Math.min(from.getDate(), last);
  }
  const from = parseDay(item.day);
  const to = parseDay(key);
  const months = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  if (months < 0 || months % every !== 0) return false;
  if (item.monthMode === "weekday") {
    return to.getDay() === from.getDay() && Math.floor((to.getDate() - 1) / 7) === Math.floor((from.getDate() - 1) / 7);
  }
  const last = new Date(to.getFullYear(), to.getMonth() + 1, 0).getDate();
  return to.getDate() === Math.min(from.getDate(), last);
}

function dayDiff(from: string, to: string) {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86400000);
}

function weekIndex(from: string, to: string) {
  const monday = (date: Date) => {
    const copy = new Date(date);
    copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
    copy.setHours(0, 0, 0, 0);
    return copy;
  };
  return Math.round((monday(parseDay(to)).getTime() - monday(parseDay(from)).getTime()) / (7 * 86400000));
}

function taskDone(item: BoardItem, key: string) {
  if (item.kind !== "task") return false;
  if (item.repeat) return (item.doneDays ?? []).includes(key);
  return Boolean(item.done);
}
