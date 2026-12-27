import { useEffect, useState } from "react";
import { STORAGE_TYPE_ID, filePath, formatDay, latestProjectFile, statusLabel, toneBg, typeLabel } from "@/lib/format";
import { listDir, materializeProject, openDefault, openInApp, projectFiles, type DirEntry } from "@/lib/fs";
import { useSessionUser, useStudio } from "@/lib/store";
import type { Status } from "@/lib/types";
import { AppGlyph, Button, fieldClass } from "@/components/ui";

function FileManager({
  root,
  folder,
  onOpen,
}: {
  root: string;
  folder: string;
  onOpen: (relative: string) => void;
}) {
  const [entries, setEntries] = useState<DirEntry[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    void listDir(root, folder).then((result) => {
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
  }, [root, folder]);
  if (error) return <p className="mt-2 text-sm text-muted">{error}</p>;
  if (entries.length === 0) return <p className="mt-2 text-sm text-muted">Папка пустая или ещё не создана.</p>;
  return (
    <ul className="mt-2 grid gap-1">
      {entries.map((entry) => (
        <FileNode key={entry.relative} entry={entry} onOpen={onOpen} />
      ))}
    </ul>
  );
}

function FileNode({ entry, onOpen }: { entry: DirEntry; onOpen: (relative: string) => void }) {
  if (entry.kind === "dir") {
    return (
      <li>
        <p className="px-2 py-1 text-sm font-medium">{entry.name}</p>
        <ul className="ml-3 grid gap-1 border-l border-line pl-2">
          {(entry.children ?? []).map((child) => (
            <FileNode key={child.relative} entry={child} onOpen={onOpen} />
          ))}
        </ul>
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        className="path w-full rounded-xl px-2 py-1 text-left hover:bg-surface-2"
        onClick={() => onOpen(entry.relative)}
        onDoubleClick={() => onOpen(entry.relative)}
      >
        {entry.name}
      </button>
    </li>
  );
}

export function ProjectDrawer() {
  const detailId = useStudio((state) => state.detailId);
  const projects = useStudio((state) => state.projects);
  const project = projects.find((item) => item.id === detailId) ?? null;
  if (!project) return null;
  return <DrawerBody key={project.id} projectId={project.id} />;
}

function DrawerBody({ projectId }: { projectId: string }) {
  const project = useStudio((state) => state.projects.find((item) => item.id === projectId));
  const types = useStudio((state) => state.types);
  const vaults = useStudio((state) => state.vaults);
  const people = useStudio((state) => state.people);
  const settings = useStudio((state) => state.settings);
  const setDetail = useStudio((state) => state.setDetail);
  const openInFiles = useStudio((state) => state.openInFiles);
  const setModal = useStudio((state) => state.setModal);
  const updateProject = useStudio((state) => state.updateProject);
  const addVersion = useStudio((state) => state.addVersion);
  const deleteVersion = useStudio((state) => state.deleteVersion);
  const archiveProjects = useStudio((state) => state.archiveProjects);
  const restoreProjects = useStudio((state) => state.restoreProjects);
  const saveType = useStudio((state) => state.saveType);
  const pushToast = useStudio((state) => state.pushToast);
  const user = useSessionUser();
  const [note, setNote] = useState("");
  if (!project || !user) return null;
  const type = types.find((item) => item.id === project.typeId);
  const vault = vaults.find((item) => item.id === project.vaultId);
  if (!type || !vault) return null;
  const openFile = project.workingFile;
  const openPath = openFile ? filePath(vault, project, openFile) : "";

  async function copy(path: string) {
    try {
      await navigator.clipboard.writeText(path);
      pushToast("Путь скопирован");
    } catch {
      pushToast(path);
    }
  }

  return (
    <div className="z-drawer fixed inset-0 flex justify-end">
      <button type="button" className="scrim absolute inset-0" aria-label="Закрыть" onClick={() => setDetail(null)} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={project.name}
        className="anim-drawer relative flex h-full w-full max-w-lg flex-col overflow-y-auto bg-surface shadow-soft"
      >
        <div className="p-5">
          <div className="relative aspect-video overflow-hidden rounded-3xl bg-surface-2">
            {project.cover ? (
              <img src={project.cover} alt={project.name} className="h-full w-full object-cover" />
            ) : (
              <div className={`flex h-full items-end p-4 ${toneBg[type.tone]}`}>
                <AppGlyph id={type.appId} className="size-8" />
              </div>
            )}
          </div>
          <div className="mt-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-muted">{typeLabel(type)}</p>
              <h2 className="text-2xl font-semibold">{project.name}</h2>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setDetail(null)}>
              Закрыть
            </Button>
          </div>
          <p className="path mt-3 text-muted">{openPath || "Рабочий файл не выбран"}</p>
          <div className="mt-4 flex flex-col items-start gap-3">
            <button type="button" className="text-sm text-sky" onClick={() => void copy(openPath || filePath(vault, project, ""))}>
              Копировать путь
            </button>
            {openFile ? (
              <button
                type="button"
                className="text-sm font-semibold text-ink"
                onClick={() => {
                  void openInApp(settings.appPaths[type.appId], openPath).then((result) => {
                    pushToast(result.ok ? `Открыто в ${typeLabel(type)}` : result.error ?? "Не удалось открыть");
                  });
                }}
              >
                Открыть в {typeLabel(type)}
              </button>
            ) : null}
            <button
              type="button"
              className="text-sm font-semibold text-ink"
              onClick={() => setModal({ kind: "working", projectId: project.id })}
            >
              {openFile ? "Сменить рабочий файл" : "Выбрать рабочий файл"}
            </button>
            <button
              type="button"
              className="text-sm font-semibold text-ink"
              onClick={() => {
                void materializeProject({
                  root: vault.path,
                  folder: project.folderName,
                  files: projectFiles(project.name, project.files[0] ?? type.templateFile, type.versioning),
                }).then((result) => {
                  pushToast(
                    result.ok
                      ? result.mode === "download"
                        ? "Архив с папкой скачан"
                        : "Папка создана"
                      : result.error ?? "Не удалось создать",
                  );
                });
              }}
            >
              Создать папку на диске
            </button>
            <button type="button" className="text-sm font-semibold text-ink" onClick={() => openInFiles(project.id)}>
              Открыть в менеджере файлов
            </button>
          </div>

          <section className="mt-6">
            <h3 className="font-semibold">Файлы</h3>
            <ul className="mt-2 grid gap-1">
              {project.files.map((file) => (
                <li key={file}>
                  <button
                    type="button"
                    className="path w-full rounded-xl px-2 py-1 text-left hover:bg-surface-2"
                    onDoubleClick={() => {
                      void openDefault(filePath(vault, project, file)).then((result) => {
                        pushToast(result.ok ? "Открыто программой Windows" : result.error ?? "Не удалось открыть");
                      });
                    }}
                  >
                    {file}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Статус</span>
              <select
                className={fieldClass}
                value={project.status}
                onChange={(event) => updateProject(project.id, { status: event.target.value as Status })}
              >
                <option value="draft">{statusLabel("draft")}</option>
                <option value="progress">{statusLabel("progress")}</option>
                <option value="review">{statusLabel("review")}</option>
                <option value="done">{statusLabel("done")}</option>
              </select>
            </label>
            <div className="text-sm">
              <p className="font-medium">Даты</p>
              <p className="mt-2 text-muted">Создан {formatDay(project.createdAt)}</p>
              <p className="text-muted">Изменён {formatDay(project.updatedAt)}</p>
            </div>
          </div>

          <div className="mt-4">
            <p className="text-sm font-medium">Исполнители</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {people.map((person) => {
                const on = project.assigneeIds.includes(person.id);
                return (
                  <button
                    key={person.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      updateProject(project.id, {
                        assigneeIds: on
                          ? project.assigneeIds.filter((id) => id !== person.id)
                          : [...project.assigneeIds, person.id],
                      })
                    }
                    className={
                      on
                        ? "rounded-full bg-ink px-3 py-1.5 text-sm text-bg"
                        : "rounded-full bg-surface-2 px-3 py-1.5 text-sm"
                    }
                  >
                    {person.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <Button
              onClick={() => {
                if (!openFile) {
                  setModal({ kind: "working", projectId: project.id });
                  return;
                }
                void openInApp(settings.appPaths[type.appId], openPath).then((result) => {
                  pushToast(result.ok ? `Открыто в ${typeLabel(type)}` : result.error ?? "Не удалось открыть");
                });
              }}
            >
              {openFile && type.id !== STORAGE_TYPE_ID ? `Открыть в ${typeLabel(type)}` : "Выбрать рабочий файл"}
            </Button>
            <Button variant="soft" onClick={() => setModal({ kind: "preview", projectId: project.id })}>
              Обложка
            </Button>
            {project.archived ? (
              <Button variant="soft" onClick={() => restoreProjects([project.id])}>
                Вернуть
              </Button>
            ) : (
              <Button variant="soft" onClick={() => archiveProjects([project.id])}>
                В архив
              </Button>
            )}
            <Button variant="ghost" onClick={() => setModal({ kind: "move", ids: [project.id] })}>
              Переместить
            </Button>
            <Button variant="danger" onClick={() => setModal({ kind: "delete", ids: [project.id] })}>
              Удалить
            </Button>
          </div>

          <section className="mt-6">
            <h3 className="font-semibold">Версии</h3>
            {type.versioning ? (
              <form
                className="mt-3 flex flex-col gap-2 sm:flex-row"
                onSubmit={(event) => {
                  event.preventDefault();
                  addVersion(project.id, note);
                  setNote("");
                }}
              >
                <input
                  className={fieldClass}
                  value={note}
                  placeholder="Заметка к версии"
                  onChange={(event) => setNote(event.target.value)}
                />
                <Button type="submit" variant="soft">
                  Новая версия
                </Button>
              </form>
            ) : (
              <p className="mt-2 text-sm text-muted">
                Для «{type.name}» версии выключены.
                {user.role === "admin" && (
                  <button
                    type="button"
                    className="ml-2 font-semibold text-ink"
                    onClick={() =>
                      saveType({
                        id: type.id,
                        name: type.name,
                        appId: type.appId,
                        templateFile: type.templateFile,
                        tone: type.tone,
                        folderPattern: type.folderPattern,
                        versioning: true,
                        versionPattern: type.versionPattern || "v{nn}",
                      })
                    }
                  >
                    Включить
                  </button>
                )}
              </p>
            )}
            <ul className="mt-3 grid gap-2">
              {project.versions.length === 0 && <li className="text-sm text-muted">Версий пока нет.</li>}
              {project.versions.map((version) => (
                <li key={version.id} className="rounded-2xl bg-surface-2 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">{version.label}</p>
                    <button
                      type="button"
                      className="text-xs text-danger"
                      onClick={() => deleteVersion(project.id, version.id)}
                    >
                      Удалить
                    </button>
                  </div>
                  {version.note && <p className="mt-1 text-sm">{version.note}</p>}
                  {version.files.map((file) => (
                    <button
                      key={file}
                      type="button"
                      className="path mt-1 block text-muted"
                      onClick={() => {
                        void openInApp(settings.appPaths[type.appId], filePath(vault, project, file)).then((result) => {
                          pushToast(result.ok ? `Открыто в ${typeLabel(type)}` : result.error ?? "Не удалось открыть");
                        });
                      }}
                    >
                      {filePath(vault, project, file)}
                    </button>
                  ))}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </aside>
    </div>
  );
}
