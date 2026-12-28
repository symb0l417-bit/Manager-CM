import { Moon, Plus, Search, Sun } from "lucide-react";
import { canSeeVault, filtersActive, statusLabel } from "@/lib/format";
import { refreshFromServer, useSessionUser, useStudio, useVisibleProjects } from "@/lib/store";
import type { Status } from "@/lib/types";
import { Button, selectClass } from "@/components/ui";

const STATUSES: Array<Status | "all" | "archived"> = [
  "all",
  "draft",
  "progress",
  "review",
  "done",
  "archived",
];

export function Topbar() {
  const view = useStudio((state) => state.view);
  const filters = useStudio((state) => state.filters);
  const setFilter = useStudio((state) => state.setFilter);
  const clearFilters = useStudio((state) => state.clearFilters);
  const people = useStudio((state) => state.people);
  const types = useStudio((state) => state.types);
  const vaults = useStudio((state) => state.vaults);
  const selecting = useStudio((state) => state.selecting);
  const setSelecting = useStudio((state) => state.setSelecting);
  const selectMany = useStudio((state) => state.selectMany);
  const visibleProjects = useVisibleProjects();
  const setModal = useStudio((state) => state.setModal);
  const setView = useStudio((state) => state.setView);
  const theme = useStudio((state) => state.settings.theme);
  const toggleTheme = useStudio((state) => state.toggleTheme);
  const user = useSessionUser();
  const showFilters = view === "home" || view === "projects";
  const visibleVaults = user ? vaults.filter((vault) => canSeeVault(user, vault)) : [];

  return (
    <header className="min-w-0 border-b border-line px-4 py-3 md:px-6">
      <div className="flex items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Поиск</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
            strokeWidth={1.75}
          />
          <input
            id="desk-search"
            value={filters.query}
            onChange={(event) => setFilter("query", event.target.value)}
            placeholder="Название, исполнитель, дата"
            className="h-11 w-full rounded-full border border-line bg-surface pr-3 pl-10 text-sm text-ink outline-none placeholder:text-muted"
          />
        </label>
        <Button
          variant="soft"
          onClick={() => setView("projects")}
        >
          Найти
        </Button>
        <Button variant="soft" onClick={() => void refreshFromServer()}>
          Обновить
        </Button>
        <button
          type="button"
          aria-label={theme === "dark" ? "Светлая тема" : "Тёмная тема"}
          onClick={toggleTheme}
          className="grid size-11 place-items-center rounded-full border border-line bg-surface"
        >
          {theme === "dark" ? (
            <Sun className="size-4" strokeWidth={1.75} />
          ) : (
            <Moon className="size-4" strokeWidth={1.75} />
          )}
        </button>
        <Button onClick={() => setModal({ kind: "create" })}>
          <Plus className="size-4" strokeWidth={1.75} />
          <span className="hidden sm:inline">Новый проект</span>
          <span className="sm:hidden">Новый</span>
        </Button>
      </div>
      {showFilters && (
        <div className="mt-2 flex flex-nowrap gap-2 overflow-x-auto pb-1">
          <select
            aria-label="Статус"
            className={selectClass}
            value={filters.status}
            onChange={(event) =>
              setFilter("status", event.target.value as Status | "all" | "archived")
            }
          >
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {status === "all" ? "Все статусы" : statusLabel(status)}
              </option>
            ))}
          </select>
          <select
            aria-label="Дата"
            className={selectClass}
            value={filters.date}
            onChange={(event) => setFilter("date", event.target.value as "all" | "week" | "month")}
          >
            <option value="all">Все даты</option>
            <option value="week">За неделю</option>
            <option value="month">За месяц</option>
          </select>
          <select
            aria-label="Исполнитель"
            className={selectClass}
            value={filters.assigneeId}
            onChange={(event) => setFilter("assigneeId", event.target.value)}
          >
            <option value="all">Все исполнители</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Тип проекта"
            className={selectClass}
            value={filters.typeId}
            onChange={(event) => setFilter("typeId", event.target.value)}
          >
            <option value="all">Все типы</option>
            {types.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Хранилище"
            className={selectClass}
            value={filters.vaultId}
            onChange={(event) => setFilter("vaultId", event.target.value)}
          >
            <option value="all">Все хранилища</option>
            {visibleVaults.map((vault) => (
              <option key={vault.id} value={vault.id}>
                {vault.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Сортировка"
            className={selectClass}
            value={filters.sort}
            onChange={(event) =>
              setFilter("sort", event.target.value as "updated" | "updatedAsc" | "created" | "name")
            }
          >
            <option value="updated">Сначала новые</option>
            <option value="updatedAsc">Сначала старые</option>
            <option value="created">По созданию</option>
            <option value="name">По имени</option>
          </select>
          <button
            type="button"
            onClick={() => setSelecting(!selecting)}
            className={
              selecting
                ? "h-10 shrink-0 rounded-full bg-ink px-3 text-sm font-semibold text-bg"
                : "h-10 shrink-0 rounded-full border border-line bg-surface px-3 text-sm"
            }
          >
            {selecting ? "Готово" : "Выбрать"}
          </button>
          {selecting && (
            <button
              type="button"
              onClick={() => selectMany(visibleProjects.map((project) => project.id))}
              className="h-10 shrink-0 rounded-full border border-line bg-surface px-3 text-sm"
            >
              Выбрать все
            </button>
          )}
          {filtersActive(filters) && (
            <button
              type="button"
              onClick={clearFilters}
              className="h-10 shrink-0 rounded-full px-3 text-sm text-muted"
            >
              Сбросить
            </button>
          )}
        </div>
      )}
    </header>
  );
}
