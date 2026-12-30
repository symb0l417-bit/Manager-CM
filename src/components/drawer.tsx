import { useEffect, useState } from "react";
import { Archive, ArchiveRestore, CopyPlus, ExternalLink, FileSymlink, FolderInput, FolderOpen, Play, Send, Trash2, X } from "lucide-react";
import { dueState, filePath, formatDay, formatDue, formatSmart, freshOpen, programForFile, sharedFilesPath, statusLabel, typeLabel, canSeeByGroups } from "@/lib/format";
import { can, type AccessKey } from "@/lib/access";
import { listDir, openDefault, openFolder, openInApp, readImageFile, type DirEntry } from "@/lib/fs";
import { fileGlyph } from "@/lib/library";
import { coverSrc } from "@/lib/remote";
import { useSessionUser, useStudio } from "@/lib/store";
import type { Project, Status, Vault } from "@/lib/types";
import { Button, IconButton, Mountains, SvgMark, fieldClass } from "@/components/ui";
import { ProjectTags } from "@/components/project-tags";

const IMAGE_EXT = ["png", "jpg", "jpeg", "webp", "gif", "bmp"];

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
  const setWorkingFile = useStudio((state) => state.setWorkingFile);
  const markOpen = useStudio((state) => state.markOpen);
  const releaseOpen = useStudio((state) => state.releaseOpen);
  const duplicateProject = useStudio((state) => state.duplicateProject);
  const addVersion = useStudio((state) => state.addVersion);
  const deleteVersion = useStudio((state) => state.deleteVersion);
  const archiveProjects = useStudio((state) => state.archiveProjects);
  const restoreProjects = useStudio((state) => state.restoreProjects);
  const addComment = useStudio((state) => state.addComment);
  const deleteComment = useStudio((state) => state.deleteComment);
  const sendMessage = useStudio((state) => state.sendMessage);
  const saveType = useStudio((state) => state.saveType);
  const pushToast = useStudio((state) => state.pushToast);
  const user = useSessionUser();
  const allow = (key: AccessKey) => Boolean(user && can(user, settings.roles, key));
  const [note, setNote] = useState("");
  const [comment, setComment] = useState("");
  const [share, setShare] = useState(false);
  const [contactId, setContactId] = useState("");
  const [contactQuery, setContactQuery] = useState("");
  const [contactOpen, setContactOpen] = useState(false);
  const [shareText, setShareText] = useState("");
  if (!project || !user) return null;
  if (!canSeeByGroups(user, project.groupIds, settings.groups)) return null;
  const type = types.find((item) => item.id === project.typeId);
  const vault = vaults.find((item) => item.id === project.vaultId);
  if (!type || !vault) return null;
  const openFile = project.workingFile;
  const openPath = openFile ? filePath(vault, project, openFile) : "";
  const program = openFile ? programForFile(openFile, settings) : null;
  const comments = project.comments ?? [];

  function openWith(file: string) {
    const matched = programForFile(file, settings);
    const target = filePath(vault!, project!, file);
    const holder = freshOpen(project!);
    if (holder && holder.userId !== user!.id) {
      const name = people.find((person) => person.id === holder.userId)?.name ?? "коллега";
      pushToast(`Файл открыт у ${name}`);
    }
    if (!matched) {
      void openDefault(target).then((result) => {
        if (result.ok) markOpen(project!.id);
        pushToast(result.ok ? "Открыто программой Windows" : result.error ?? "Не удалось открыть");
      });
      return;
    }
    const programPath = settings.appPaths[matched.id];
    if (!programPath) {
      pushToast(`Укажите путь к ${matched.label} в настройках`);
      return;
    }
    void openInApp(programPath, target).then((result) => {
      if (result.ok) markOpen(project!.id);
      pushToast(result.ok ? `Открыто в ${matched.label}` : result.error ?? "Не удалось открыть");
    });
  }

  function openApp() {
    if (!openFile) {
      setModal({ kind: "working", projectId: project!.id });
      return;
    }
    openWith(openFile);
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
          <button
            type="button"
            className="relative block aspect-video w-full overflow-hidden rounded-3xl bg-surface-2"
            title="Сменить обложку"
            onClick={() => setModal({ kind: "preview", projectId: project.id })}
          >
            {project.cover ? (
              <img src={coverSrc(project.cover)} alt={project.name} className="h-full w-full object-cover" />
            ) : (
              <Mountains />
            )}
          </button>
          <div className="mt-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-muted">{typeLabel(type)}</p>
              <h2 className="truncate text-2xl font-semibold">{project.name}</h2>
              <div className="mt-2">
                <ProjectTags project={project} />
              </div>
            </div>
            <IconButton label="Закрыть" onClick={() => setDetail(null)}>
              <X className="size-5" />
            </IconButton>
          </div>
          <p className="path mt-3 text-muted">{openPath || "Рабочий файл не выбран"}</p>
          {openFile && allow("project.edit") && (
            <button type="button" className="mt-1 text-sm text-danger" onClick={() => setWorkingFile(project.id, null)}>
              Убрать рабочий файл
            </button>
          )}
          {freshOpen(project) && (
            <p className="mt-1 text-sm text-peach">
              Открыто у {people.find((person) => person.id === freshOpen(project)?.userId)?.name ?? "коллеги"}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-1">
            <IconButton label={openFile && program ? `Открыть в ${program.label}` : "Выбрать рабочий файл"} onClick={openApp}>
              <Play className="size-5" />
            </IconButton>
            {openFile && (
              <IconButton label="Сменить рабочий файл" onClick={() => setModal({ kind: "working", projectId: project.id })}>
                <FileSymlink className="size-5" />
              </IconButton>
            )}
            <IconButton
              label="Открыть в проводнике"
              onClick={() => {
                const folder = filePath(vault, project, "").replace(/\\$/, "");
                void openFolder(folder).then((result) => {
                  if (!result.ok) pushToast(result.error ?? "Не удалось открыть проводник");
                });
              }}
            >
              <ExternalLink className="size-5" />
            </IconButton>
            <IconButton label="Открыть в менеджере файлов" onClick={() => openInFiles(project.id)}>
              <FolderOpen className="size-5" />
            </IconButton>
            {allow("project.create") && (
              <IconButton label="Дублировать" onClick={() => duplicateProject(project.id)}>
                <CopyPlus className="size-5" />
              </IconButton>
            )}
            {freshOpen(project)?.userId === user.id && (
              <IconButton label="Закрыл файл" onClick={() => releaseOpen(project.id)}>
                <X className="size-5" />
              </IconButton>
            )}
            {project.archived ? (
              allow("project.archive") && (
              <IconButton label="Вернуть из архива" onClick={() => restoreProjects([project.id])}>
                <ArchiveRestore className="size-5" />
              </IconButton>
              )
            ) : (
              allow("project.archive") && (
              <IconButton label="В архив" onClick={() => archiveProjects([project.id])}>
                <Archive className="size-5" />
              </IconButton>
              )
            )}
            {allow("project.move") && (
            <IconButton label="Переместить" onClick={() => setModal({ kind: "move", ids: [project.id] })}>
              <FolderInput className="size-5" />
            </IconButton>
            )}
            {allow("chat.send") && (
            <IconButton
              label="Отправить в чат"
              onClick={() => {
                if (!sharedFilesPath(settings)) {
                  pushToast("Папка чата не задана");
                  return;
                }
                setShare(true);
              }}
            >
              <Send className="size-5" />
            </IconButton>
            )}
            {allow("project.delete") && (
            <IconButton label="Удалить" className="text-danger" onClick={() => setModal({ kind: "delete", ids: [project.id] })}>
              <Trash2 className="size-5" />
            </IconButton>
            )}
          </div>

          <div className="mt-4">
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Тип</span>
              <select
                className={fieldClass}
                value={project.typeId}
                disabled={!allow("project.edit")}
                onChange={(event) => updateProject(project.id, { typeId: event.target.value })}
              >
                {types.map((item) => (
                  <option key={item.id} value={item.id}>
                    {typeLabel(item)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="grid content-start gap-3">
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Статус</span>
                <select
                  className={fieldClass}
                  value={project.status}
                  disabled={!allow("project.edit")}
                  onChange={(event) => updateProject(project.id, { status: event.target.value as Status })}
                >
                  <option value="draft">{statusLabel("draft")}</option>
                  <option value="progress">{statusLabel("progress")}</option>
                  <option value="review">{statusLabel("review")}</option>
                  <option value="done">{statusLabel("done")}</option>
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Срок</span>
                <input
                  type="date"
                  className={fieldClass}
                  value={(project.dueAt || "").slice(0, 10)}
                  disabled={!allow("project.edit")}
                  onChange={(event) => updateProject(project.id, { dueAt: event.target.value || null })}
                />
              </label>
              {dueState(project.dueAt, project.status, project.archived)?.late && (
                <p className="text-sm font-semibold text-danger">Просрочен {formatDue(project.dueAt || "")}</p>
              )}
            </div>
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

          {(settings.groups ?? []).length > 0 && (
            <div className="mt-4">
              <p className="text-sm font-medium">Группы</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(settings.groups ?? []).map((group) => {
                  const ids = project.groupIds ?? [];
                  const on = ids.includes(group.id);
                  return (
                    <button
                      key={group.id}
                      type="button"
                      aria-pressed={on}
                      disabled={!allow("project.edit")}
                      onClick={() =>
                        updateProject(project.id, {
                          groupIds: on ? ids.filter((id) => id !== group.id) : [...ids, group.id],
                        })
                      }
                      className={on ? "rounded-full bg-ink px-3 py-1.5 text-sm text-bg" : "rounded-full bg-surface-2 px-3 py-1.5 text-sm"}
                    >
                      {group.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {(project.history ?? []).length > 0 && (
            <section className="mt-6">
              <h3 className="font-semibold">История</h3>
              <ul className="mt-2 grid gap-1">
                {(project.history ?? []).slice(0, 12).map((event) => (
                  <li key={event.id} className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">
                      <span className="text-muted">{people.find((person) => person.id === event.userId)?.name ?? ""} </span>
                      {event.text}
                    </span>
                    <span className="shrink-0 text-xs text-muted">{formatSmart(event.at)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-6">
            <h3 className="font-semibold">Версии</h3>
            {type.versioning && allow("project.edit") ? (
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
                {allow("type.edit") && (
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
                        iconId: type.iconId,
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
                    <IconButton label="Удалить версию" className="size-8 text-danger" onClick={() => deleteVersion(project.id, version.id)}>
                      <Trash2 className="size-4" />
                    </IconButton>
                  </div>
                  {version.note && <p className="mt-1 text-sm">{version.note}</p>}
                  {version.files.map((file) => (
                    <button
                      key={file}
                      type="button"
                      className="path mt-1 block text-left text-muted"
                      onClick={() => openWith(file)}
                    >
                      {filePath(vault, project, file)}
                    </button>
                  ))}
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-6">
            <h3 className="font-semibold">Комментарии</h3>
            <ul className="mt-2 grid gap-2">
              {comments.length === 0 && <li className="text-sm text-muted">Нет комментариев</li>}
              {comments.map((item) => {
                const author = people.find((person) => person.id === item.userId);
                const canDelete = item.userId === user.id || allow("comment.delete");
                return (
                  <li key={item.id} className="rounded-2xl bg-surface-2 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold">{author?.name ?? "Участник"}</p>
                      {canDelete && (
                        <IconButton label="Удалить комментарий" className="size-8 text-danger" onClick={() => deleteComment(project.id, item.id)}>
                          <Trash2 className="size-4" />
                        </IconButton>
                      )}
                    </div>
                    <p className="mt-1 text-sm">{item.text}</p>
                    <p className="mt-1 text-xs text-muted">{formatDay(item.createdAt)}</p>
                  </li>
                );
              })}
            </ul>
            {allow("comment.write") && (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                addComment(project.id, comment);
                setComment("");
              }}
            >
              <input
                className={fieldClass}
                value={comment}
                placeholder="Комментарий для команды"
                onChange={(event) => setComment(event.target.value)}
              />
              <Button type="submit" variant="soft" className="shrink-0">
                Добавить
              </Button>
            </form>
            )}
          </section>

          <ProjectFiles vault={vault} project={project} />
          <ProjectGallery vault={vault} project={project} />
        </div>
      </aside>
      {share && (
        <div className="z-modal fixed inset-0 grid place-items-center p-4">
          <button type="button" aria-label="Закрыть" className="scrim absolute inset-0" onClick={() => setShare(false)} />
          <form
            className="relative w-full max-w-md rounded-3xl bg-surface p-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!contactId) return;
              sendMessage(contactId, shareText, project.id);
              setShare(false);
              setShareText("");
              pushToast("Отправлено в чат");
            }}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="font-semibold">Отправить</h3>
              <button type="button" className="text-sm text-muted" onClick={() => setShare(false)}>
                Закрыть
              </button>
            </div>
            <div className="relative">
              <input
                className={fieldClass}
                value={contactOpen ? contactQuery : people.find((person) => person.id === contactId)?.name ?? contactQuery}
                placeholder="Имя"
                onFocus={() => {
                  setContactOpen(true);
                  setContactQuery(people.find((person) => person.id === contactId)?.name ?? "");
                }}
                onChange={(event) => {
                  setContactQuery(event.target.value);
                  setContactId("");
                  setContactOpen(true);
                }}
              />
              {contactOpen && (
                <div className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-2xl border border-line bg-surface shadow-soft">
                  {people
                    .filter((person) => person.id !== user.id)
                    .filter((person) => person.name.toLocaleLowerCase("ru").includes(contactQuery.trim().toLocaleLowerCase("ru")))
                    .map((person) => (
                      <button
                        key={person.id}
                        type="button"
                        className="block w-full px-3 py-2 text-left text-sm hover:bg-surface-2"
                        onClick={() => {
                          setContactId(person.id);
                          setContactQuery(person.name);
                          setContactOpen(false);
                        }}
                      >
                        {person.name}
                      </button>
                    ))}
                </div>
              )}
            </div>
            <textarea
              className={`${fieldClass} mt-3 h-auto min-h-24 py-2`}
              value={shareText}
              placeholder="Сообщение"
              onChange={(event) => setShareText(event.target.value)}
            />
            <Button type="submit" className="mt-3" disabled={!contactId}>
              Отправить
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}

function ProjectFiles({ vault, project }: { vault: Vault; project: Project }) {
  const settings = useStudio((state) => state.settings);
  const pushToast = useStudio((state) => state.pushToast);
  const [pathParts, setPathParts] = useState<string[]>([]);
  const [entries, setEntries] = useState<DirEntry[]>([]);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<DirEntry | null>(null);
  const [preview, setPreview] = useState("");
  const relativeFolder = [project.folderName, ...pathParts].join("\\");

  useEffect(() => {
    let alive = true;
    void listDir(vault.path, relativeFolder).then((result) => {
      if (!alive) return;
      if (!result.ok) {
        setError(result.error ?? "Папка не найдена");
        setEntries([]);
        return;
      }
      setError("");
      setEntries(result.entries ?? []);
    });
    return () => {
      alive = false;
    };
  }, [vault.path, relativeFolder]);

  useEffect(() => {
    if (!selected || selected.kind !== "file") {
      setPreview("");
      return;
    }
    const ext = selected.name.split(".").pop()?.toLowerCase() ?? "";
    if (!IMAGE_EXT.includes(ext)) {
      setPreview("");
      return;
    }
    let alive = true;
    const file = [...pathParts, selected.name].join("\\");
    void readImageFile(filePath(vault, project, file)).then((result) => {
      if (alive) setPreview(result.ok && result.dataUrl ? result.dataUrl : "");
    });
    return () => {
      alive = false;
    };
  }, [selected, vault, project, pathParts]);

  function open(entry: DirEntry) {
    if (entry.kind === "dir") {
      setPathParts((parts) => [...parts, entry.name]);
      setSelected(null);
      return;
    }
    void openDefault(filePath(vault, project, [...pathParts, entry.name].join("\\"))).then((result) => {
      pushToast(result.ok ? "Открыто программой Windows" : result.error ?? "Не удалось открыть");
    });
  }

  const glyph = selected ? fileGlyph(selected.name, settings.fileIcons, settings.icons ?? []) : undefined;

  return (
    <section className="mt-6 border-t border-line pt-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Файлы</h3>
        {pathParts.length > 0 && (
          <button type="button" className="text-sm text-muted" onClick={() => { setPathParts((parts) => parts.slice(0, -1)); setSelected(null); }}>
            Назад
          </button>
        )}
      </div>
      <p className="path mt-1 text-xs text-muted">
        {project.folderName}
        {pathParts.length ? `\\${pathParts.join("\\")}` : ""}
      </p>
      {error && <p className="mt-2 text-sm text-muted">{error}</p>}
      {!error && entries.length === 0 && <p className="mt-2 text-sm text-muted">Папка пустая или ещё не создана.</p>}
      <div className="mt-3 overflow-hidden rounded-2xl border border-line">
        <div className="grid min-h-36 gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <ul className="max-h-56 overflow-y-auto">
            {entries.map((entry) => {
              const icon = fileGlyph(entry.name, settings.fileIcons, settings.icons ?? []);
              const on = selected?.relative === entry.relative;
              return (
                <li key={entry.relative}>
                  <button
                    type="button"
                    className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm ${on ? "bg-sky-soft" : "hover:bg-surface-2"}`}
                    onClick={() => setSelected(entry)}
                    onDoubleClick={() => open(entry)}
                  >
                    {entry.kind === "dir" ? (
                      <FolderOpen className="size-4 shrink-0" />
                    ) : icon ? (
                      <SvgMark svg={icon.svg} className="size-4 shrink-0" />
                    ) : (
                      <span className="size-4 shrink-0 rounded-sm bg-surface-2" />
                    )}
                    <span className="truncate">{entry.name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="grid content-start gap-2 rounded-xl bg-surface-2 p-2">
            {!selected && <p className="text-xs text-muted">Файл не выбран</p>}
            {selected && preview && <img src={preview} alt="" className="aspect-video w-full rounded-lg object-cover" />}
            {selected && !preview && (
              <div className="grid aspect-video place-items-center rounded-lg bg-surface">
                {selected.kind === "dir" ? <FolderOpen className="size-8" /> : glyph ? <SvgMark svg={glyph.svg} className="size-8" /> : <FolderOpen className="size-8 opacity-40" />}
              </div>
            )}
            {selected && <p className="truncate text-xs font-medium">{selected.name}</p>}
          </div>
        </div>
      </div>
    </section>
  );
}

function collectImages(entries: DirEntry[]): DirEntry[] {
  const found: DirEntry[] = [];
  const walk = (list: DirEntry[]) => {
    for (const entry of list) {
      if (entry.kind === "dir") {
        if (entry.children?.length) walk(entry.children);
        continue;
      }
      const ext = entry.name.split(".").pop()?.toLowerCase() ?? "";
      if (IMAGE_EXT.includes(ext)) found.push(entry);
    }
  };
  walk(entries);
  return found;
}

function ProjectGallery({ vault, project }: { vault: Vault; project: Project }) {
  const pushToast = useStudio((state) => state.pushToast);
  const [photos, setPhotos] = useState<{ relative: string; name: string; url?: string }[]>([]);
  const [note, setNote] = useState("Ищем фото в папке…");
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    void listDir(vault.path, project.folderName).then(async (result) => {
      if (!alive) return;
      if (!result.ok) {
        setNote(result.error ?? "Папка не найдена");
        setPhotos([]);
        return;
      }
      const found = collectImages(result.entries ?? []).filter((item) => !item.size || item.size <= 12_000_000);
      setPhotos(found.map((item) => ({ relative: item.relative, name: item.name })));
      setNote(found.length ? "" : "В папке проекта нет фото.");
      for (let index = 0; index < found.length; index += 3) {
        if (!alive) return;
        const slice = found.slice(index, index + 3);
        const loaded = await Promise.all(
          slice.map(async (item) => {
            const read = await readImageFile(filePath(vault, project, item.relative));
            return { relative: item.relative, url: read.ok && read.dataUrl ? read.dataUrl : "" };
          }),
        );
        if (!alive) return;
        setPhotos((current) =>
          current.map((photo) => {
            const hit = loaded.find((item) => item.relative === photo.relative);
            return hit?.url ? { ...photo, url: hit.url } : photo;
          }),
        );
      }
    });
    return () => {
      alive = false;
    };
  }, [project, vault]);

  const open = active != null ? photos[active] : undefined;

  return (
    <section className="mt-6 border-t border-line pt-5">
      <h3 className="font-semibold">Галерея</h3>
      <p className="mt-1 text-xs text-muted">
        {photos.length ? `${photos.length} фото во всей папке проекта` : note}
      </p>
      {photos.length > 0 && (
        <div className="mt-3 grid max-h-80 grid-cols-3 gap-2 overflow-y-auto">
          {photos.map((photo, index) => (
            <button
              key={photo.relative}
              type="button"
              title={photo.name}
              className="aspect-square overflow-hidden rounded-xl bg-surface-2"
              onClick={() => setActive(index)}
            >
              {photo.url ? (
                <img src={photo.url} alt={photo.name} className="h-full w-full object-cover" />
              ) : (
                <span className="grid h-full place-items-center px-1 text-center text-[10px] text-muted">{photo.name}</span>
              )}
            </button>
          ))}
        </div>
      )}
      {open && (
        <div className="mt-3">
          {open.url ? (
            <img src={open.url} alt={open.name} className="max-h-[75vh] w-full rounded-2xl object-contain bg-surface-2" />
          ) : (
            <div className="grid h-40 place-items-center rounded-2xl bg-surface-2 text-sm text-muted">Не удалось показать файл</div>
          )}
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="truncate text-sm">{open.name}</p>
            <button
              type="button"
              className="shrink-0 text-sm font-semibold"
              onClick={() => {
                void openDefault(filePath(vault, project, open.relative)).then((result) => {
                  pushToast(result.ok ? "Открыто программой Windows" : result.error ?? "Не удалось открыть");
                });
              }}
            >
              Открыть
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
