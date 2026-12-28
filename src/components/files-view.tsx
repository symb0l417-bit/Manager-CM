import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Folder, LayoutGrid, List, Rows3 } from "lucide-react";
import { filePath } from "@/lib/format";
import { listDir, openDefault, readImageFile, type DirEntry } from "@/lib/fs";
import { fileGlyph } from "@/lib/library";
import { useSessionUser, useStudio } from "@/lib/store";
import { cn } from "@/lib/cn";
import { SvgMark } from "@/components/ui";

const IMAGE_EXT = ["png", "jpg", "jpeg", "webp", "gif", "bmp"];
type Mode = "list" | "grid" | "details";

export function FilesView() {
  const user = useSessionUser();
  const projects = useStudio((state) => state.projects);
  const vaults = useStudio((state) => state.vaults);
  const types = useStudio((state) => state.types);
  const filesProjectId = useStudio((state) => state.filesProjectId);
  const setDetail = useStudio((state) => state.setDetail);
  const pushToast = useStudio((state) => state.pushToast);
  const settings = useStudio((state) => state.settings);
  const [vaultId, setVaultId] = useState("all");
  const [projectId, setProjectId] = useState("");
  const [query, setQuery] = useState("");
  const [fileQuery, setFileQuery] = useState("");
  const [fileKind, setFileKind] = useState<"all" | "dir" | "file">("all");
  const [mode, setMode] = useState<Mode>("grid");
  const [entries, setEntries] = useState<DirEntry[]>([]);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<string[][]>([[]]);
  const [cursor, setCursor] = useState(0);
  const [selected, setSelected] = useState<DirEntry | null>(null);
  const [preview, setPreview] = useState("");
  const [previewWidth, setPreviewWidth] = useState(360);
  const path = history[cursor] ?? [];

  const visibleVaults = vaults.filter((vault) => user && (user.role === "admin" || vault.memberIds.includes(user.id)) && !vault.disabled);
  const mine = useMemo(
    () =>
      projects.filter((project) => {
        const vault = vaults.find((item) => item.id === project.vaultId);
        if (!user || !vault || vault.disabled) return false;
        if (user.role !== "admin" && !vault.memberIds.includes(user.id)) return false;
        if (vaultId !== "all" && project.vaultId !== vaultId) return false;
        return true;
      }),
    [projects, vaults, user, vaultId],
  );
  const project = mine.find((item) => item.id === projectId) ?? mine[0];
  const vault = vaults.find((item) => item.id === project?.vaultId);
  const type = types.find((item) => item.id === project?.typeId);
  const filtered = mine.filter((item) => item.name.toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru")));
  const shown = entries.filter((entry) => {
    if (fileKind !== "all" && entry.kind !== fileKind) return false;
    const needle = fileQuery.trim().toLocaleLowerCase("ru");
    return !needle || entry.name.toLocaleLowerCase("ru").includes(needle);
  });

  useEffect(() => {
    if (!filesProjectId) return;
    setProjectId(filesProjectId);
    setVaultId("all");
    setQuery("");
    setHistory([[]]);
    setCursor(0);
  }, [filesProjectId]);

  useEffect(() => {
    if (!project || !vault) return;
    let alive = true;
    const folder = [project.folderName, ...path].join("\\");
    void listDir(vault.path, folder).then((result) => {
      if (!alive) return;
      if (!result.ok) {
        setError(result.error ?? "Не удалось прочитать папку");
        setEntries([]);
        return;
      }
      setError("");
      setEntries(result.entries ?? []);
    });
    return () => {
      alive = false;
    };
  }, [project, vault, path]);

  useEffect(() => {
    setSelected(null);
    setPreview("");
  }, [project?.id, path]);

  useEffect(() => {
    if (!selected || selected.kind !== "file" || !project || !vault) {
      setPreview("");
      return;
    }
    const ext = selected.name.split(".").pop()?.toLowerCase() ?? "";
    if (!IMAGE_EXT.includes(ext)) {
      setPreview("");
      return;
    }
    let alive = true;
    void readImageFile(filePath(vault, project, [...path, selected.name].join("\\"))).then((result) => {
      if (alive) setPreview(result.ok && result.dataUrl ? result.dataUrl : "");
    });
    return () => {
      alive = false;
    };
  }, [selected, project, vault, path]);

  if (!user) return null;

  function open(entry: DirEntry) {
    if (!project || !vault || !type) return;
    if (entry.kind === "dir") {
      const next = [...path, entry.name];
      const trimmed = history.slice(0, cursor + 1);
      const updated = [...trimmed, next];
      setHistory(updated);
      setCursor(updated.length - 1);
      setSelected(null);
      return;
    }
    const relative = [...path, entry.name].join("\\");
    void openDefault(filePath(vault, project, relative)).then((result) => {
      pushToast(result.ok ? "Открыто программой Windows" : result.error ?? "Не удалось открыть");
    });
  }

  const selectedGlyph = selected ? fileGlyph(selected.name, settings.fileIcons, settings.icons ?? []) : undefined;

  return (
    <div className="grid h-[calc(100dvh-7rem)] gap-4 pt-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col rounded-3xl border border-line bg-surface p-3">
        <div className="mb-2 flex gap-1 overflow-x-auto">
          <button type="button" onClick={() => setVaultId("all")} className={cn("shrink-0 rounded-full px-3 py-1 text-xs", vaultId === "all" ? "bg-ink text-bg" : "bg-surface-2")}>Все</button>
          {visibleVaults.map((item) => (
            <button key={item.id} type="button" onClick={() => setVaultId(item.id)} className={cn("shrink-0 rounded-full px-3 py-1 text-xs", vaultId === item.id ? "bg-ink text-bg" : "bg-surface-2")}>
              {item.name}
            </button>
          ))}
        </div>
        <input
          className="h-11 rounded-full border border-line bg-surface-2 px-3 text-sm"
          value={query}
          placeholder="Найти проект"
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setProjectId(item.id);
                setHistory([[]]);
                setCursor(0);
              }}
              className={cn(
                "mb-1 w-full rounded-2xl px-3 py-2 text-left",
                project?.id === item.id ? "bg-sky-soft text-ink" : "hover:bg-surface-2",
              )}
            >
              <span className="block truncate font-medium">{item.name}</span>
              <span className="block truncate text-xs text-muted">{item.folderName}</span>
            </button>
          ))}
        </div>
      </aside>

      <section className="flex min-h-0 flex-col rounded-3xl border border-line bg-surface p-4 lg:flex-row lg:gap-4">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <button type="button" aria-label="Назад" disabled={cursor === 0} onClick={() => setCursor((value) => Math.max(0, value - 1))} className="grid size-9 place-items-center rounded-full bg-surface-2 disabled:opacity-40">
              <ChevronLeft className="size-4" />
            </button>
            <button type="button" aria-label="Вперёд" disabled={cursor >= history.length - 1} onClick={() => setCursor((value) => Math.min(history.length - 1, value + 1))} className="grid size-9 place-items-center rounded-full bg-surface-2 disabled:opacity-40">
              <ChevronRight className="size-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold">{project?.name ?? "Нет проектов"}</h1>
              <p className="path text-muted">
                {vault?.path}\{project?.folderName}
                {path.length ? `\\${path.join("\\")}` : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {project && (
              <button type="button" className="rounded-full bg-surface-2 px-3 py-2 text-sm" onClick={() => setDetail(project.id)}>
                Карточка
              </button>
            )}
            {(["grid", "list", "details"] as Mode[]).map((item) => (
              <button
                key={item}
                type="button"
                aria-label={item}
                onClick={() => setMode(item)}
                className={cn("grid size-10 place-items-center rounded-full", mode === item ? "bg-ink text-bg" : "bg-surface-2")}
              >
                {item === "grid" ? <LayoutGrid className="size-4" /> : item === "list" ? <List className="size-4" /> : <Rows3 className="size-4" />}
              </button>
            ))}
          </div>
        </div>
        {error && <p className="mt-4 text-sm text-danger">{error}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <input
            className="h-10 min-w-48 flex-1 rounded-full border border-line bg-surface-2 px-3 text-sm"
            value={fileQuery}
            placeholder="Фильтр файлов"
            onChange={(event) => setFileQuery(event.target.value)}
          />
          <select
            aria-label="Тип файла"
            className="h-10 rounded-full border border-line bg-surface-2 px-3 text-sm"
            value={fileKind}
            onChange={(event) => setFileKind(event.target.value as "all" | "dir" | "file")}
          >
            <option value="all">Все</option>
            <option value="dir">Папки</option>
            <option value="file">Файлы</option>
          </select>
        </div>
        {!error && shown.length === 0 && <p className="mt-4 text-sm text-muted">Ничего не найдено.</p>}
        <div className={cn("mt-4 min-h-0 flex-1 overflow-y-auto", mode === "grid" && "grid auto-rows-min content-start grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4")}>
          {shown.map((entry) => (
            <button
              key={entry.relative}
              type="button"
              onClick={() => setSelected(entry)}
              onDoubleClick={() => open(entry)}
              className={cn(
                "text-left",
                mode === "grid" && "h-24 self-start rounded-2xl bg-surface-2 p-3",
                mode === "list" && "flex w-full items-center gap-2 rounded-xl px-2 py-2 hover:bg-surface-2",
                mode === "details" && "grid w-full grid-cols-[1fr_6rem] items-center gap-2 rounded-xl px-2 py-2 hover:bg-surface-2",
                selected?.relative === entry.relative && "ring-2 ring-sky",
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                {entry.kind === "dir" ? (
                  <Folder className="size-4 shrink-0" />
                ) : (
                  <FileMark name={entry.name} assigned={settings.fileIcons} custom={settings.icons ?? []} />
                )}
                <span className="truncate text-sm font-medium">{entry.name}</span>
              </span>
              {mode === "details" && (
                <span className="text-right text-xs text-muted">{entry.kind === "dir" ? "папка" : formatSize(entry.size)}</span>
              )}
            </button>
          ))}
        </div>
        </div>
        <aside
          className="relative mt-4 w-full shrink-0 border-t border-line pt-4 lg:mt-0 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0"
          style={{ width: previewWidth }}
        >
          <div
            className="absolute -left-1 top-0 hidden h-full w-2 cursor-col-resize lg:block"
            onPointerDown={(event) => {
              event.preventDefault();
              const startX = event.clientX;
              const startW = previewWidth;
              const move = (ev: PointerEvent) => {
                const next = Math.max(240, Math.min(800, startW - (ev.clientX - startX)));
                setPreviewWidth(next);
              };
              const up = () => {
                window.removeEventListener("pointermove", move);
                window.removeEventListener("pointerup", up);
              };
              window.addEventListener("pointermove", move);
              window.addEventListener("pointerup", up);
            }}
          />
            <h2 className="text-sm font-semibold">Предпросмотр</h2>
            {!selected && <p className="mt-3 text-sm text-muted">Выберите файл, как в проводнике. Тяните левый край, чтобы изменить ширину.</p>}
            {selected && preview && <img src={preview} alt="" className="mt-3 max-h-[70vh] w-full rounded-2xl object-contain" />}
            {selected && !preview && (
              <div className="mt-3 grid aspect-video place-items-center rounded-2xl bg-surface-2">
                {selected.kind === "dir" ? <Folder className="size-10" /> : selectedGlyph ? <SvgMark svg={selectedGlyph.svg} className="size-10" /> : <Folder className="size-10 opacity-40" />}
              </div>
            )}
            {selected && (
              <div className="mt-3">
                <p className="truncate font-medium">{selected.name}</p>
                <p className="text-sm text-muted">{selected.kind === "dir" ? "Папка" : formatSize(selected.size)}</p>
                <p className="mt-2 text-xs text-muted">Двойной щелчок открывает файл.</p>
              </div>
            )}
        </aside>
      </section>
    </div>
  );
}

function FileMark({
  name,
  assigned,
  custom,
}: {
  name: string;
  assigned?: Record<string, string>;
  custom: { id: string; name: string; svg: string }[];
}) {
  const glyph = fileGlyph(name, assigned, custom);
  if (!glyph) return <span className="inline-block size-4 shrink-0 rounded-sm bg-bg" />;
  return <SvgMark svg={glyph.svg} className="size-4 shrink-0" />;
}

function formatSize(size?: number) {
  if (!size) return "—";
  if (size < 1024) return `${size} Б`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} КБ`;
  return `${(size / 1024 / 1024).toFixed(1)} МБ`;
}
