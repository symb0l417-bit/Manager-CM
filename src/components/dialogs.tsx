import { useEffect, useRef, useState, type DragEvent, type PointerEvent, type ReactNode } from "react";
import { Aperture, Crop, FileImage, Film, Image as ImageIcon, Monitor, Type, Upload } from "lucide-react";
import {
  APP_META,
  appIdForFile,
  applyPattern,
  assigneeToken,
  canSeeVault,
  detectWorkingFile,
  filePath,
  KIND_LABEL,
  namingVars,
  safeJoin,
  STORAGE_TYPE_ID,
  STATUS_META,
  templateFileName,
  toneBg,
  workExtensions,
} from "@/lib/format";
import { cropToJpeg, fitCover, loadImage, paintNameCover, renderAutoExport } from "@/lib/media";
import { can } from "@/lib/access";
import { checkRoot, coverSources, droppedPath, exportAppFrame, grabCover, listDir, onScanProgress, openInApp, pickFile, pickRoot, readImageFile, scanProjects, takeFolders, uploadTemplate, type CoverSources, type DirEntry } from "@/lib/fs";
import { coverSrc } from "@/lib/remote";
import { useSessionUser, useStudio } from "@/lib/store";
import type { AppId, Person, ProjectType, Status, StorageKind, Tone } from "@/lib/types";
import { TYPE_ICONS } from "@/lib/library";
import { AppGlyph, Button, Field, fieldClass, ModalFrame, selectClass, SvgMark, Toggle } from "@/components/ui";

function exportKind(appId: string) {
  if (appId === "photoshop" || appId === "premiere" || appId === "aftereffects" || appId === "blender") return appId;
  return useStudio.getState().settings.extraPrograms?.find((item) => item.id === appId)?.exportKind ?? "none";
}

function settingsLabel(appId: string) {
  return APP_META[appId as keyof typeof APP_META]?.label ?? useStudio.getState().settings.extraPrograms?.find((item) => item.id === appId)?.name ?? "Программа";
}

export function Modals() {
  const modal = useStudio((state) => state.modal);
  if (!modal) return null;
  if (modal.kind === "create") return <CreateForm vaultId={modal.vaultId} />;
  if (modal.kind === "preview") return <PreviewForm projectId={modal.projectId} />;
  if (modal.kind === "crop") return <CropForm projectId={modal.projectId} src={modal.src} />;
  if (modal.kind === "capture") return <CaptureForm projectId={modal.projectId} />;
  if (modal.kind === "move") return <MoveForm ids={modal.ids} />;
  if (modal.kind === "delete") return <DeleteForm ids={modal.ids} />;
  if (modal.kind === "launched") return <LaunchedForm projectId={modal.projectId} path={modal.path} />;
  if (modal.kind === "type") return <TypeForm typeId={modal.typeId} />;
  if (modal.kind === "vault") return <VaultForm vaultId={modal.vaultId} />;
  if (modal.kind === "import") return <ImportForm vaultId={modal.vaultId} />;
  if (modal.kind === "working") return <WorkingFileForm projectId={modal.projectId} />;
  return <UserForm userId={modal.userId} />;
}

function CreateForm({ vaultId }: { vaultId?: string }) {
  const user = useSessionUser();
  const people = useStudio((state) => state.people);
  const types = useStudio((state) => state.types);
  const vaults = useStudio((state) => state.vaults);
  const settings = useStudio((state) => state.settings);
  const createProject = useStudio((state) => state.createProject);
  const setModal = useStudio((state) => state.setModal);
  const options = user ? vaults.filter((vault) => canSeeVault(user, vault)) : [];
  const [name, setName] = useState("");
  const [typeId, setTypeId] = useState(types[0]?.id ?? "");
  const [vault, setVault] = useState(
    vaultId && options.some((item) => item.id === vaultId)
      ? vaultId
      : (options.find((item) => item.kind !== "archive")?.id ?? options[0]?.id ?? ""),
  );
  const [assignees, setAssignees] = useState<string[]>(user ? [user.id] : []);
  const [versioning, setVersioning] = useState(types[0]?.versioning ?? false);
  const presets = settings.canvasPresets ?? [];
  const [presetId, setPresetId] = useState(settings.canvasPresetId || presets[0]?.id || "");
  const enabledTypes = types.filter((item) => settings.appEnabled?.[item.appId] !== false);

  useEffect(() => {
    const current = vaults.find((item) => item.id === vault);
    setAssignees((ids) =>
      ids.filter((id) => {
        if (!user) return false;
        if (can(user, settings.roles, "user.edit")) return people.some((person) => person.id === id);
        return id === user.id || Boolean(current?.memberIds.includes(id));
      }),
    );
  }, [vault, vaults, people, user]);

  if (!user) return null;
  const type = enabledTypes.find((item) => item.id === typeId) ?? enabledTypes[0];
  const chosen = vaults.find((item) => item.id === vault);
  const preset = presets.find((item) => item.id === presetId) ?? presets[0];
  const photoshop = type?.appId === "photoshop" && type.useCanvas !== false;
  const folder = type
    ? applyPattern(
        type.folderPattern || settings.folderPattern,
        namingVars({
          name: name || "проект",
          typeName: type.name,
          assignee: assigneeToken(people, assignees),
        }),
      )
    : "";
  const file = type ? templateFileName(type.templateFile, name || "проект") : "";
  const preview = chosen ? safeJoin(chosen.path, folder, file) : "";
  const candidates = people.filter(
    (person) => can(user, settings.roles, "user.edit") || person.id === user.id || chosen?.memberIds.includes(person.id),
  );

  return (
    <ModalFrame title="Новый проект" onClose={() => setModal(null)}>
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim() || !type || !vault) return;
          createProject({
            name,
            typeId: type.id,
            vaultId: vault,
            assigneeIds: assignees,
            canvas: photoshop && preset ? { width: preset.width, height: preset.height, dpi: preset.dpi ?? 72 } : undefined,
            versioning,
          });
        }}
      >
        <Field label="Название">
          <input
            className={fieldClass}
            value={name}
            autoFocus
            placeholder="Например, Lookbook"
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <div>
          <p className="mb-2 text-sm font-medium">Тип</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {enabledTypes.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={type?.id === item.id}
                onClick={() => {
                  setTypeId(item.id);
                  setVersioning(item.versioning);
                }}
                className={
                  type?.id === item.id
                    ? `rounded-2xl px-3 py-3 text-left ring-2 ring-inset ring-ink ${toneBg[item.tone]}`
                    : `rounded-2xl px-3 py-3 text-left ${toneBg[item.tone]}`
                }
              >
                <AppGlyph id={item.appId} className="size-4" />
                <span className="mt-2 block text-sm font-semibold">{item.name}</span>
                <span className="block text-xs text-muted">{item.id === STORAGE_TYPE_ID ? "Стандартная категория" : settingsLabel(item.appId)}</span>
              </button>
            ))}
          </div>
          {enabledTypes.length === 0 && <p className="text-sm text-danger">Все программы выключены в настройках.</p>}
        </div>
        {photoshop && presets.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium">Размер холста</p>
            <div className="flex flex-wrap gap-2">
              {presets.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={preset?.id === item.id}
                  onClick={() => setPresetId(item.id)}
                  className={
                    preset?.id === item.id
                      ? "rounded-2xl bg-ink px-3 py-2 text-left text-sm text-bg"
                      : "rounded-2xl bg-surface-2 px-3 py-2 text-left text-sm"
                  }
                >
                  <span className="block font-semibold">{item.name}</span>
                  <span className="text-xs opacity-70">{item.width}×{item.height}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Хранилище">
            <select className={fieldClass} value={vault} onChange={(event) => setVault(event.target.value)}>
              {options.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <div>
            <p className="mb-2 text-sm font-medium">Исполнители</p>
            <div className="flex flex-wrap gap-2">
              {candidates.map((person) => {
                const on = assignees.includes(person.id);
                return (
                  <button
                    key={person.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setAssignees((ids) => (on ? ids.filter((id) => id !== person.id) : [...ids, person.id]))
                    }
                    className={on ? "rounded-full bg-ink px-3 py-1.5 text-sm text-bg" : "rounded-full bg-surface-2 px-3 py-1.5 text-sm"}
                  >
                    {person.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between rounded-2xl bg-surface-2 px-3 py-2">
          <div>
            <p className="text-sm font-medium">Сохранять версии</p>
          </div>
          <Toggle on={versioning} label="Сохранять версии" onClick={() => setVersioning((value) => !value)} />
        </div>
        <div className="rounded-2xl bg-surface-2 px-3 py-2">
          <p className="text-xs text-muted">Будет создано</p>
          <p className="path mt-1 text-muted">{preview || "Выберите хранилище"}</p>
        </div>
        <Button type="submit" disabled={!name.trim() || options.length === 0 || !type}>
          Создать{settings.openOnCreate ? " и открыть" : ""}
        </Button>
      </form>
    </ModalFrame>
  );
}

function PreviewForm({ projectId }: { projectId: string }) {
  const project = useStudio((state) => state.projects.find((item) => item.id === projectId));
  const type = useStudio((state) => state.types.find((item) => item.id === project?.typeId));
  const vault = useStudio((state) => state.vaults.find((item) => item.id === project?.vaultId));
  const setModal = useStudio((state) => state.setModal);
  const setCover = useStudio((state) => state.setCover);
  const pushToast = useStudio((state) => state.pushToast);
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [sources, setSources] = useState<CoverSources | null>(null);
  const [checking, setChecking] = useState(true);
  const [shellShot, setShellShot] = useState<{ state: "idle" | "checking" | "ready" | "fail"; dataUrl?: string; error?: string }>({
    state: "idle",
  });
  const folderName = project?.folderName ?? "";
  const vaultPath = vault?.path ?? "";
  const workingFile = project?.workingFile ?? "";

  useEffect(() => {
    if (!folderName || !vaultPath) {
      setChecking(false);
      setSources(null);
      return;
    }
    let alive = true;
    setChecking(true);
    void coverSources(vaultPath, folderName, workingFile).then((result) => {
      if (!alive) return;
      setSources(result);
      setChecking(false);
    });
    return () => {
      alive = false;
    };
  }, [folderName, vaultPath, workingFile]);

  const shellRel = sources?.ok && sources.shell && sources.shellFile ? sources.shellFile.relative : "";
  useEffect(() => {
    if (!shellRel || !vaultPath || !folderName) {
      setShellShot({ state: "idle" });
      return;
    }
    let alive = true;
    setShellShot({ state: "checking" });
    void grabCover(vaultPath, folderName, shellRel, "shell").then((result) => {
      if (!alive) return;
      if (result.ok && result.dataUrl) setShellShot({ state: "ready", dataUrl: result.dataUrl });
      else setShellShot({ state: "fail", error: result.error || "Проводник не дал эскиз" });
    });
    return () => {
      alive = false;
    };
  }, [shellRel, vaultPath, folderName]);

  if (!project || !type) return null;
  const meta = APP_META[type.appId as keyof typeof APP_META] ?? {
    label: settingsLabel(type.appId),
    exportable: exportKind(type.appId) !== "none",
    hint: "Кадр из программы или свой файл",
  };
  const ready = !checking && sources?.ok;
  const imageOff = !ready || !sources?.image;
  const videoOff = !ready || !sources?.video || !sources.ffmpeg;
  const psdOff = !ready || !sources?.psd;
  const shellOff = !ready || !sources?.shell || !sources.shellFile || shellShot.state !== "ready";

  function why(kind: "image" | "video" | "psd") {
    if (checking) return "Проверяем папку…";
    if (!sources?.ok) return sources?.error || "Папка недоступна";
    if (kind === "image") return sources.image ? sources.image.name : "В папке нет изображений";
    if (kind === "video") {
      if (!sources.video) return "В папке нет видео";
      if (!sources.ffmpeg) return "На компьютере нет ffmpeg";
      return sources.video.name;
    }
    return sources.psd ? sources.psd.name : "В папке нет PSD";
  }

  function whyShell() {
    if (checking) return "Проверяем папку…";
    if (!sources?.ok) return sources?.error || "Папка недоступна";
    if (!sources.shell) return "Только на Windows";
    if (!sources.shellFile) return "Нет видео, PSD или файла проекта";
    if (shellShot.state === "fail") return shellShot.error || "Проводник не дал эскиз";
    if (shellShot.state !== "ready") return "Ищем эскиз в проводнике…";
    return sources.shellFile.name;
  }

  async function onFile(file?: File) {
    if (!file) return;
    try {
      if (!file.type.startsWith("image/")) throw new Error("Нужен файл изображения");
      if (file.size > 12_000_000) throw new Error("Файл больше 12 МБ");
      const src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
        reader.readAsDataURL(file);
      });
      setModal({ kind: "crop", projectId, src });
    } catch (error) {
      pushToast(error instanceof Error ? error.message : "Не удалось загрузить");
    }
  }

  async function applyData(dataUrl: string) {
    setBusy(true);
    try {
      setCover(projectId, await fitCover(dataUrl), "auto");
    } catch (error) {
      pushToast(error instanceof Error ? error.message : "Не удалось сохранить обложку");
    } finally {
      setBusy(false);
    }
  }

  async function applyDisk(kind: "image" | "video" | "psd") {
    if (!project || !vault || !sources) return;
    const item = kind === "image" ? sources.image : kind === "video" ? sources.video : sources.psd;
    if (!item) return;
    setBusy(true);
    try {
      if (kind === "image") {
        const read = await readImageFile(filePath(vault, project, item.relative));
        if (!read.ok || !read.dataUrl) throw new Error(read.error || "Не удалось прочитать изображение");
        setCover(projectId, await fitCover(read.dataUrl), "auto");
        return;
      }
      const grabbed = await grabCover(vault.path, project.folderName, item.relative, kind);
      if (!grabbed.ok || !grabbed.dataUrl) throw new Error(grabbed.error || "Не удалось сделать превью");
      setCover(projectId, await fitCover(grabbed.dataUrl), "auto");
    } catch (error) {
      pushToast(error instanceof Error ? error.message : "Не удалось сделать превью");
    } finally {
      setBusy(false);
    }
  }

  async function onAuto() {
    setBusy(true);
    try {
      const settings = useStudio.getState().settings;
      const kind = exportKind(type?.appId ?? "");
      const program = settings.appPaths[type?.appId ?? ""] || "";
      if (kind === "photoshop" || kind === "premiere" || kind === "aftereffects") {
        const exported = await exportAppFrame(program, kind);
        if (exported.ok && exported.dataUrl) {
          setCover(projectId, await fitCover(exported.dataUrl), "auto");
          return;
        }
        pushToast(exported.error ?? "Кадр не получен");
        return;
      }
      const cover = await renderAutoExport(project?.cover ?? null, type?.tone ?? "sky");
      setCover(projectId, cover, "auto");
    } catch (error) {
      pushToast(error instanceof Error ? error.message : "Экспорт не вышел");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalFrame
      title="Обложка"
      subtitle={project.name}
      onClose={() => setModal(null)}
    >
      <div
        className="grid gap-4"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          void onFile(event.dataTransfer.files?.[0]);
        }}
      >
        <div className="grid grid-cols-3 gap-3">
        <CoverChoice
          icon={<ImageIcon className="mt-0.5 size-5 text-sky" strokeWidth={1.75} />}
          title="Картинка из папки"
          text={why("image")}
          disabled={imageOff || busy}
          onClick={() => void applyDisk("image")}
        />
        <CoverChoice
          icon={<Film className="mt-0.5 size-5 text-sky" strokeWidth={1.75} />}
          title="Кадр из видео"
          text={why("video")}
          disabled={videoOff || busy}
          onClick={() => void applyDisk("video")}
        />
        <CoverChoice
          icon={<FileImage className="mt-0.5 size-5 text-lilac" strokeWidth={1.75} />}
          title="Превью из PSD"
          text={why("psd")}
          disabled={psdOff || busy}
          onClick={() => void applyDisk("psd")}
        />
        <CoverChoice
          icon={<Monitor className="mt-0.5 size-5 text-sky" strokeWidth={1.75} />}
          title="Эскиз Windows"
          text={whyShell()}
          disabled={shellOff || busy}
          onClick={() => {
            if (shellShot.dataUrl) void applyData(shellShot.dataUrl);
          }}
        />
        <CoverChoice
          icon={<Type className="mt-0.5 size-5 text-mint" strokeWidth={1.75} />}
          title="Обложка с названием"
          text="Рисунок без исходных файлов"
          disabled={busy}
          onClick={() => applyData(paintNameCover(project.name, type.tone))}
        />
        </div>
        <section className="rounded-2xl border border-line p-4">
          <div className="flex items-start gap-3">
            <Aperture className="mt-0.5 size-5 text-sky" strokeWidth={1.75} />
            <div>
              <h3 className="font-semibold">Экспорт из {meta.label}</h3>
              <p className="mt-1 text-sm text-pretty text-muted">{meta.hint}</p>
            </div>
          </div>
          <Button className="mt-3" disabled={!meta.exportable || busy} onClick={() => void onAuto()}>
            {busy ? "Экспортируем кадр…" : meta.exportable ? "Экспортировать" : "Недоступно для этого типа"}
          </Button>
        </section>
        <section className="rounded-2xl border border-line p-4">
          <div className="flex items-start gap-3">
            <Crop className="mt-0.5 size-5 text-lilac" strokeWidth={1.75} />
            <div>
              <h3 className="font-semibold">Снимок области</h3>
            </div>
          </div>
          <Button className="mt-3" variant="soft" disabled={busy} onClick={() => setModal({ kind: "capture", projectId })}>
            Выделить область
          </Button>
        </section>
        <section className="rounded-2xl border border-line p-4">
          <div className="flex items-start gap-3">
            <Upload className="mt-0.5 size-5 text-peach" strokeWidth={1.75} />
            <div>
              <h3 className="font-semibold">Загрузить изображение</h3>
            </div>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(event) => void onFile(event.target.files?.[0])}
          />
          <Button className="mt-3" variant="soft" disabled={busy} onClick={() => inputRef.current?.click()}>
            Выбрать файл
          </Button>
        </section>
        {project.cover && (
          <Button variant="danger" disabled={busy} onClick={() => setCover(projectId, null, null)}>
            Удалить обложку
          </Button>
        )}
      </div>
    </ModalFrame>
  );
}

function CoverChoice({
  icon,
  title,
  text,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <section className={`flex flex-col rounded-2xl border border-line p-3 ${disabled ? "opacity-50" : ""}`}>
      <div className="flex items-start gap-2">
        {icon}
        <div className="min-w-0">
          <h3 className="text-sm font-semibold leading-tight">{title}</h3>
          <p className="path mt-1 line-clamp-2 text-xs text-muted">{text}</p>
        </div>
      </div>
      <Button className="mt-2" variant="soft" disabled={disabled} onClick={onClick}>
        Использовать
      </Button>
    </section>
  );
}

function CropForm({ projectId, src }: { projectId: string; src: string }) {
  const setModal = useStudio((state) => state.setModal);
  const setCover = useStudio((state) => state.setCover);
  const pushToast = useStudio((state) => state.pushToast);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    void loadImage(src)
      .then((image) => {
        const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
        const dw = image.width * scale;
        const dh = image.height * scale;
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
      })
      .catch(() => pushToast("Не удалось показать изображение"));
  }, [pushToast, src]);

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * event.currentTarget.width,
      y: ((event.clientY - rect.top) / rect.height) * event.currentTarget.height,
    };
  }

  return (
    <ModalFrame title="Кадрировать обложку" onClose={() => setModal(null)}>
      <div className="relative">
        <canvas
          ref={canvasRef}
          width={640}
          height={360}
          className="w-full cursor-crosshair rounded-2xl bg-surface-2"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            start.current = point(event);
            setDrag(null);
          }}
          onPointerMove={(event) => {
            if (!start.current) return;
            const current = point(event);
            setDrag({
              x: Math.min(start.current.x, current.x),
              y: Math.min(start.current.y, current.y),
              w: Math.abs(current.x - start.current.x),
              h: Math.abs(current.y - start.current.y),
            });
          }}
          onPointerUp={() => {
            start.current = null;
          }}
        />
        {drag && drag.w > 2 && (
          <div
            className="pointer-events-none absolute border-2 border-sky"
            style={{
              left: `${(drag.x / 640) * 100}%`,
              top: `${(drag.y / 360) * 100}%`,
              width: `${(drag.w / 640) * 100}%`,
              height: `${(drag.h / 360) * 100}%`,
            }}
          />
        )}
      </div>
      <div className="mt-3 flex gap-2">
        <Button
          onClick={() => {
            const canvas = canvasRef.current;
            if (!canvas) return;
            const rect = drag && drag.w > 8 && drag.h > 8 ? drag : { x: 0, y: 0, w: canvas.width, h: canvas.height };
            setCover(projectId, cropToJpeg(canvas, rect), "upload");
          }}
        >
          Сохранить
        </Button>
        <Button variant="ghost" onClick={() => setModal({ kind: "preview", projectId })}>
          Назад
        </Button>
      </div>
    </ModalFrame>
  );
}

function CaptureForm({ projectId }: { projectId: string }) {
  const project = useStudio((state) => state.projects.find((item) => item.id === projectId));
  const setModal = useStudio((state) => state.setModal);
  const setCover = useStudio((state) => state.setCover);
  const pushToast = useStudio((state) => state.pushToast);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let live = true;
    ctx.fillStyle = "#f3efe8";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (project?.cover) {
      void loadImage(coverSrc(project.cover))
        .then((image) => {
          if (!live) return;
          const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
          const dw = image.width * scale;
          const dh = image.height * scale;
          ctx.drawImage(image, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
        })
        .catch(() => undefined);
    }
    return () => {
      live = false;
    };
  }, [project?.cover]);

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * canvas.width;
    const y = ((event.clientY - rect.top) / Math.max(rect.height, 1)) * canvas.height;
    return {
      x: Math.min(canvas.width, Math.max(0, x)),
      y: Math.min(canvas.height, Math.max(0, y)),
    };
  }

  if (!project) return null;
  const ready = Boolean(drag && drag.w >= 24 && drag.h >= 24);

  return (
    <div className="z-modal fixed inset-0 flex flex-col bg-ink-fixed text-paper">
      <header className="flex items-center justify-between gap-3 px-4 py-3">
        <div>
          <h2 className="font-semibold">Снимок области</h2>
          <p className="text-sm opacity-80">Зажмите и выделите фрагмент</p>
        </div>
        <div className="flex gap-2">
          <Button variant="soft" onClick={() => setModal({ kind: "preview", projectId })}>
            Назад
          </Button>
          <Button
            className="bg-paper text-ink-fixed"
            disabled={!ready}
            onClick={() => {
              const canvas = canvasRef.current;
              if (!canvas || !drag || drag.w < 24 || drag.h < 24) {
                pushToast("Выделите область побольше");
                return;
              }
              setCover(projectId, cropToJpeg(canvas, drag), "capture");
            }}
          >
            Сохранить
          </Button>
        </div>
      </header>
      <div className="flex flex-1 items-center overflow-auto px-4 pb-6">
        <div className="relative mx-auto w-full max-w-4xl overflow-hidden rounded-2xl">
          <canvas
            ref={canvasRef}
            width={1200}
            height={800}
            className="block w-full touch-none"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              const next = point(event);
              start.current = next;
              setDrag({ x: next.x, y: next.y, w: 0, h: 0 });
            }}
            onPointerMove={(event) => {
              if (!start.current) return;
              const next = point(event);
              setDrag({
                x: Math.min(start.current.x, next.x),
                y: Math.min(start.current.y, next.y),
                w: Math.abs(next.x - start.current.x),
                h: Math.abs(next.y - start.current.y),
              });
            }}
            onPointerUp={() => {
              start.current = null;
            }}
          />
          {drag && drag.w > 2 && (
            <div
              className="crop-ring pointer-events-none absolute"
              style={{
                left: `${(drag.x / 1200) * 100}%`,
                top: `${(drag.y / 800) * 100}%`,
                width: `${(drag.w / 1200) * 100}%`,
                height: `${(drag.h / 800) * 100}%`,
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function MoveForm({ ids }: { ids: string[] }) {
  const user = useSessionUser();
  const vaults = useStudio((state) => state.vaults);
  const moveProjects = useStudio((state) => state.moveProjects);
  const setModal = useStudio((state) => state.setModal);
  if (!user) return null;
  const options = vaults.filter((vault) => canSeeVault(user, vault));
  return (
    <ModalFrame title="Переместить" subtitle={`${ids.length} шт.`} onClose={() => setModal(null)}>
      <div className="grid gap-2">
        {options.map((vault) => (
          <button
            key={vault.id}
            type="button"
            onClick={() => moveProjects(ids, vault.id)}
            className={`rounded-2xl px-4 py-3 text-left ${toneBg[vault.tone]}`}
          >
            <span className="block text-sm text-muted">{KIND_LABEL[vault.kind]}</span>
            <span className="font-semibold">{vault.name}</span>
          </button>
        ))}
      </div>
    </ModalFrame>
  );
}

function DeleteForm({ ids }: { ids: string[] }) {
  const deleteProjects = useStudio((state) => state.deleteProjects);
  const setModal = useStudio((state) => state.setModal);
  return (
    <ModalFrame title="Удалить также файлы проекта?" onClose={() => setModal(null)}>
      <div className="mt-2 flex gap-2">
        <Button variant="soft" onClick={() => deleteProjects(ids, false)}>
          Нет
        </Button>
        <Button variant="danger" onClick={() => deleteProjects(ids, true)}>
          Да
        </Button>
      </div>
    </ModalFrame>
  );
}

function LaunchedForm({ projectId, path }: { projectId: string; path?: string }) {
  const project = useStudio((state) => state.projects.find((item) => item.id === projectId));
  const type = useStudio((state) => state.types.find((item) => item.id === project?.typeId));
  const vault = useStudio((state) => state.vaults.find((item) => item.id === project?.vaultId));
  const settings = useStudio((state) => state.settings);
  const setModal = useStudio((state) => state.setModal);
  const setDetail = useStudio((state) => state.setDetail);
  if (!project || !type || !vault) return null;
  const target = path ?? filePath(vault, project, project.files[0] ?? "");
  return (
    <ModalFrame title={settingsLabel(type.appId)} onClose={() => setModal(null)}>
      <div className={`grid size-12 place-items-center rounded-2xl ${toneBg[type.tone]}`}>
        <AppGlyph id={type.appId} className="size-6" />
      </div>
      <p className="mt-4 text-sm text-pretty">
        Откроется {settingsLabel(type.appId)}. В настройках должен быть путь к файлу программы.
      </p>
      <p className="path mt-3 text-muted">{target}</p>
      <p className="path mt-1 text-muted">{settings.appPaths[type.appId] || "Путь к программе не задан"}</p>
      <div className="mt-4 flex gap-2">
        <Button
          onClick={() => {
            void openInApp(settings.appPaths[type.appId], target).then((result) => {
              if (!result.ok) {
                useStudio.getState().pushToast(result.error ?? "Не удалось открыть");
                return;
              }
              setModal(null);
              setDetail(project.id);
            });
          }}
        >
          Открыть
        </Button>
        <Button variant="soft" onClick={() => setModal(null)}>
          Закрыть
        </Button>
      </div>
    </ModalFrame>
  );
}

function TypeForm({ typeId }: { typeId?: string }) {
  const existing = useStudio((state) => state.types.find((item) => item.id === typeId));
  const settings = useStudio((state) => state.settings);
  const saveType = useStudio((state) => state.saveType);
  const deleteType = useStudio((state) => state.deleteType);
  const setModal = useStudio((state) => state.setModal);
  const [name, setName] = useState(existing?.name ?? "");
  const [appId, setAppId] = useState<AppId>(existing?.appId ?? "photoshop");
  const [templateFile, setTemplateFile] = useState(existing?.templateFile ?? `template${APP_META.photoshop.ext}`);
  const tone = existing?.tone ?? "peach";
  const [folderPattern, setFolderPattern] = useState(existing?.folderPattern ?? settings.folderPattern);
  const [versioning, setVersioning] = useState(existing?.versioning ?? false);
  const [versionPattern, setVersionPattern] = useState(existing?.versionPattern ?? "v{nn}");
  const extra = settings.extraPrograms ?? [];
  const customIcons = settings.icons ?? [];
  const [iconId, setIconId] = useState(existing?.iconId ?? "folder");
  const [draftId] = useState(existing?.id ?? `type-${Date.now().toString(36)}`);
  const [useCanvas, setUseCanvas] = useState(existing ? existing.useCanvas !== false : true);
  const [templateSource, setTemplateSource] = useState(existing?.templateSource ?? "");
  const [templateUrl, setTemplateUrl] = useState(existing?.templateUrl ?? "");
  const [uploading, setUploading] = useState(false);

  return (
    <ModalFrame title={existing ? "Тип проекта" : "Новый тип"} onClose={() => setModal(null)}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          saveType({
            id: existing?.id ?? draftId,
            name,
            appId,
            templateFile,
            tone,
            folderPattern,
            versioning,
            versionPattern,
            iconId,
            useCanvas,
            templateSource,
            templateUrl,
          });
        }}
      >
        <Field label="Название">
          <input className={fieldClass} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Программа">
          <select
            className={fieldClass}
            value={appId}
            onChange={(event) => {
              const next = event.target.value as AppId;
              setAppId(next);
              if (!existing) {
                const ext = APP_META[next as keyof typeof APP_META]?.ext ?? extra.find((item) => item.id === next)?.ext ?? "";
                setTemplateFile(`template${ext}`);
              }
            }}
          >
            {(Object.keys(APP_META) as AppId[]).concat(extra.map((item) => item.id)).map((id) => (
              <option key={id} value={id}>
                {settingsLabel(id)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Иконка">
          <div className="flex flex-wrap gap-2">
            {[...TYPE_ICONS, ...customIcons].map((icon) => (
              <button
                key={icon.id}
                type="button"
                title={icon.name}
                onClick={() => setIconId(icon.id)}
                className={`grid size-10 place-items-center rounded-xl ${iconId === icon.id ? "bg-ink text-bg" : "bg-surface-2"}`}
              >
                <SvgMark svg={icon.svg} className="size-5" />
              </button>
            ))}
          </div>
        </Field>
        <Field label="Файл шаблона">
          <div className="flex gap-2">
            <input className={fieldClass} value={templateFile} onChange={(event) => setTemplateFile(event.target.value)} />
            <Button
              type="button"
              variant="soft"
              className="shrink-0"
              disabled={uploading}
              onClick={() => {
                void pickFile().then(async (picked) => {
                  if (!picked) return;
                  const pickedName = picked.split(/[\\/]/).filter(Boolean).at(-1);
                  if (pickedName) setTemplateFile(pickedName);
                  setTemplateSource(picked);
                  if (useCanvas) return;
                  setUploading(true);
                  const uploaded = await uploadTemplate(picked, existing?.id ?? draftId);
                  setUploading(false);
                  if (!uploaded.ok || !uploaded.path) {
                    useStudio.getState().pushToast(uploaded.error ?? "Образец не загрузился");
                    return;
                  }
                  setTemplateUrl(uploaded.path);
                });
              }}
            >
              {uploading ? "…" : "Проводник"}
            </Button>
          </div>
        </Field>
        <div className="flex items-center justify-between rounded-2xl bg-surface-2 px-3 py-2">
          <span className="text-sm font-medium">Холст</span>
          <Toggle
            on={useCanvas}
            label="Холст"
            onClick={() => {
              setUseCanvas((value) => {
                const next = !value;
                if (!next && templateSource && !templateUrl) {
                  setUploading(true);
                  void uploadTemplate(templateSource, existing?.id ?? draftId).then((uploaded) => {
                    setUploading(false);
                    if (!uploaded.ok || !uploaded.path) {
                      useStudio.getState().pushToast(uploaded.error ?? "Образец не загрузился");
                      return;
                    }
                    setTemplateUrl(uploaded.path);
                  });
                }
                return next;
              });
            }}
          />
        </div>
        <Field label="Шаблон папки">
          <input className={fieldClass} value={folderPattern} onChange={(event) => setFolderPattern(event.target.value)} />
        </Field>
        <div className="flex items-center justify-between">
          <span className="text-sm">Версии</span>
          <Toggle on={versioning} label="Версии" onClick={() => setVersioning((value) => !value)} />
        </div>
        {versioning && (
          <Field label="Подпапка версии">
            <input className={fieldClass} value={versionPattern} onChange={(event) => setVersionPattern(event.target.value)} />
          </Field>
        )}
        <div className="flex gap-2">
          <Button type="submit">Сохранить</Button>
          {existing && existing.id !== STORAGE_TYPE_ID && (
            <Button variant="danger" onClick={() => deleteType(existing.id)}>
              Удалить
            </Button>
          )}
        </div>
      </form>
    </ModalFrame>
  );
}

function VaultForm({ vaultId }: { vaultId?: string }) {
  const existing = useStudio((state) => state.vaults.find((item) => item.id === vaultId));
  const people = useStudio((state) => state.people);
  const saveVault = useStudio((state) => state.saveVault);
  const deleteVault = useStudio((state) => state.deleteVault);
  const setModal = useStudio((state) => state.setModal);
  const pushToast = useStudio((state) => state.pushToast);
  const [name, setName] = useState(existing?.name ?? "");
  const [path, setPath] = useState(existing?.path ?? "");
  const [kind, setKind] = useState<StorageKind>(existing?.kind ?? "shared");
  const tone = existing?.tone ?? "lilac";
  const [members, setMembers] = useState<string[]>(existing?.memberIds ?? people.map((person) => person.id));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function choose() {
    setError("");
    setBusy(true);
    try {
      const picked = await pickRoot();
      if (!picked) {
        setError("Папка не выбрана");
        return;
      }
      const check = await checkRoot(picked);
      if (!check.ok) {
        setError(check.error ?? "Папка недоступна");
        return;
      }
      setPath(picked);
      if (!name.trim()) setName(picked.split(/[\\/]/).filter(Boolean).at(-1) ?? "Хранилище");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Не удалось открыть проводник");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalFrame title={existing ? "Хранилище" : "Подключить папку"} onClose={() => setModal(null)}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          if (!name.trim()) {
            setError("Нужно название");
            return;
          }
          if (!path.trim()) {
            setError("Выберите папку в проводнике");
            return;
          }
          const before = useStudio.getState().vaults.length;
          saveVault({ id: existing?.id, name, path, kind, tone, memberIds: members });
          const after = useStudio.getState();
          const saved = existing
            ? after.vaults.some((item) => item.id === existing.id && item.path)
            : after.vaults.length > before;
          if (!saved && after.modal) {
            setError("Хранилище не сохранено. Проверьте путь и права.");
            return;
          }
          pushToast(existing ? "Хранилище обновлено" : "Хранилище подключено");
        }}
      >
        <Field label="Название">
          <input className={fieldClass} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Папка">
          <div className="flex gap-2">
            <input className={fieldClass} value={path} readOnly placeholder="Папка не выбрана" />
            <Button type="button" variant="soft" className="shrink-0" disabled={busy} onClick={() => void choose()}>
              {busy ? "Открываю…" : "Проводник"}
            </Button>
          </div>
        </Field>
        {error && <p className="rounded-2xl bg-peach-soft px-3 py-2 text-sm text-danger">{error}</p>}
        <Field label="Тип">
          <select className={fieldClass} value={kind} onChange={(event) => setKind(event.target.value as StorageKind)}>
            <option value="personal">Личное</option>
            <option value="shared">Общее</option>
            <option value="archive">Архив</option>
          </select>
        </Field>
        <PeoplePick people={people} ids={members} onChange={setMembers} />
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>Сохранить</Button>
          {existing && (
            <Button variant="danger" onClick={() => deleteVault(existing.id)}>
              Отключить
            </Button>
          )}
        </div>
      </form>
    </ModalFrame>
  );
}

function prettyFolder(name: string) {
  const leaf = name.split(/[\\/]/).filter(Boolean).pop() || name;
  return leaf.replace(/_/g, " ");
}

function guessTypeId(file: string | null, types: ProjectType[]) {
  const matched = appIdForFile(file ?? "");
  return (matched ? types.find((item) => item.appId === matched)?.id : "") || types.find((item) => item.id === STORAGE_TYPE_ID)?.id || types[0]?.id || "";
}

type ImportDraft = {
  name: string;
  title: string;
  files: string[];
  images: string[];
  versions: { label: string; files: string[] }[];
  updatedAt: string;
  existing: boolean;
  typeId: string;
  status: Status;
  groupIds: string[];
  assigneeIds: string[];
  workingFile: string | null;
};

function ImportForm({ vaultId }: { vaultId: string }) {
  const vault = useStudio((state) => state.vaults.find((item) => item.id === vaultId));
  const types = useStudio((state) => state.types);
  const people = useStudio((state) => state.people);
  const groups = useStudio((state) => state.settings.groups) ?? [];
  const importProjects = useStudio((state) => state.importProjects);
  const setModal = useStudio((state) => state.setModal);
  const [drafts, setDrafts] = useState<ImportDraft[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [copying, setCopying] = useState(false);
  const [seen, setSeen] = useState(0);
  const [mode, setMode] = useState<"flat" | "nested">("flat");
  const [filter, setFilter] = useState<"all" | "new" | "missing" | "versions">("all");
  const [query, setQuery] = useState("");
  const [over, setOver] = useState(false);
  const [fileFor, setFileFor] = useState("");
  const loadId = useRef(0);

  useEffect(() => {
    if (!vault) return;
    const id = ++loadId.current;
    setBusy(true);
    setSeen(0);
    setError("");
    const stop = onScanProgress((count) => {
      if (loadId.current === id) setSeen(count);
    });
    void scanProjects(vault.path, mode).then((result) => {
      if (loadId.current !== id) return;
      setBusy(false);
      if (!result.ok) {
        setError(result.error ?? "Не удалось прочитать папку");
        setDrafts([]);
        return;
      }
      const known = new Set(useStudio.getState().projects.filter((item) => item.vaultId === vault.id).map((item) => item.folderName));
      const extensions = workExtensions(useStudio.getState().settings);
      const catalog = useStudio.getState().types;
      const next = (result.folders ?? []).map((folder) => {
        const working = detectWorkingFile(folder.files, extensions);
        return {
          name: folder.name,
          title: prettyFolder(folder.name),
          files: folder.files,
          images: folder.images ?? [],
          versions: folder.versions,
          updatedAt: folder.updatedAt,
          existing: known.has(folder.name),
          typeId: guessTypeId(working, catalog),
          status: "progress" as Status,
          groupIds: [],
          assigneeIds: [],
          workingFile: working,
        };
      });
      setDrafts(next);
      setPicked(next.filter((item) => !item.existing).map((item) => item.name));
      setFileFor("");
    });
    return stop;
  }, [vault, mode]);

  if (!vault) return null;
  const fresh = drafts.filter((item) => !item.existing);
  const needle = query.trim().toLocaleLowerCase("ru");
  const shown = drafts
    .filter((item) => {
      if (filter === "new" && item.existing) return false;
      if (filter === "missing" && (item.existing || item.workingFile)) return false;
      if (filter === "versions" && !item.versions.length) return false;
      if (needle && !`${item.title} ${item.name}`.toLocaleLowerCase("ru").includes(needle)) return false;
      return true;
    })
    .sort((a, b) => Number(a.existing) - Number(b.existing) || a.name.localeCompare(b.name, "ru"));
  const chosen = fresh.filter((item) => picked.includes(item.name));

  function patchPicked(patch: Partial<ImportDraft>) {
    setDrafts((list) => list.map((item) => (picked.includes(item.name) && !item.existing ? { ...item, ...patch } : item)));
  }

  function patchOne(name: string, patch: Partial<ImportDraft>) {
    setDrafts((list) => list.map((item) => (item.name === name ? { ...item, ...patch } : item)));
  }

  async function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setOver(false);
    const paths = [...event.dataTransfer.files].map((file) => droppedPath(file)).filter(Boolean);
    if (!paths.length || !vault) return;
    setCopying(true);
    setError("");
    const taken = await takeFolders(vault.path, paths);
    setCopying(false);
    if (!taken.ok) {
      setError(taken.error ?? "Не удалось взять папки");
      return;
    }
    const id = ++loadId.current;
    setBusy(true);
    setSeen(0);
    const stop = onScanProgress((count) => {
      if (loadId.current === id) setSeen(count);
    });
    const result = await scanProjects(vault.path, mode);
    stop();
    if (loadId.current !== id) return;
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Не удалось прочитать папку");
      return;
    }
    const known = new Set(useStudio.getState().projects.filter((item) => item.vaultId === vault.id).map((item) => item.folderName));
    const extensions = workExtensions(useStudio.getState().settings);
    const catalog = useStudio.getState().types;
    const next = (result.folders ?? []).map((folder) => {
      const working = detectWorkingFile(folder.files, extensions);
      return {
        name: folder.name,
        title: prettyFolder(folder.name),
        files: folder.files,
        images: folder.images ?? [],
        versions: folder.versions,
        updatedAt: folder.updatedAt,
        existing: known.has(folder.name),
        typeId: guessTypeId(working, catalog),
        status: "progress" as Status,
        groupIds: [] as string[],
        assigneeIds: [] as string[],
        workingFile: working,
      };
    });
    setDrafts(next);
    setPicked(next.filter((item) => !item.existing).map((item) => item.name));
  }

  return (
    <ModalFrame title="Импорт проектов" subtitle={vault.name} onClose={() => setModal(null)} roomy>
      <div
        className={over ? "grid gap-3 rounded-3xl ring-2 ring-ink" : "grid gap-3"}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => void onDrop(event)}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={mode === "flat" ? "rounded-full bg-ink px-3 py-1 text-xs text-bg" : "rounded-full bg-surface-2 px-3 py-1 text-xs"} onClick={() => setMode("flat")}>
            Каждая папка
          </button>
          <button type="button" className={mode === "nested" ? "rounded-full bg-ink px-3 py-1 text-xs text-bg" : "rounded-full bg-surface-2 px-3 py-1 text-xs"} onClick={() => setMode("nested")}>
            Проект — подпапка
          </button>
          <span className="text-xs text-muted">{copying ? "Копирую папки…" : busy ? `Найдено ${seen}` : `Папок ${drafts.length}`}</span>
        </div>
        <p className="text-xs text-muted">Можно перетащить папки из проводника</p>
        {error && <p className="text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <select className={selectClass} defaultValue="" onChange={(event) => { if (event.target.value) patchPicked({ status: event.target.value as Status }); event.target.value = ""; }}>
            <option value="">Статус для отмеченных</option>
            {STATUS_META.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <select className={selectClass} defaultValue="" onChange={(event) => { if (event.target.value) patchPicked({ typeId: event.target.value }); event.target.value = ""; }}>
            <option value="">Тип для отмеченных</option>
            {types.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <select className={selectClass} defaultValue="" onChange={(event) => { patchPicked({ groupIds: event.target.value ? [event.target.value] : [] }); event.target.value = ""; }}>
            <option value="">Группа для отмеченных</option>
            {groups.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <select className={selectClass} defaultValue="" onChange={(event) => { patchPicked({ assigneeIds: event.target.value ? [event.target.value] : [] }); event.target.value = ""; }}>
            <option value="">Исполнитель для отмеченных</option>
            {people.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {([
            ["all", "Все"],
            ["new", "Новые"],
            ["missing", "Без файла"],
            ["versions", "С версиями"],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" className={filter === id ? "rounded-full bg-ink px-3 py-1 text-xs text-bg" : "rounded-full bg-surface-2 px-3 py-1 text-xs"} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
          <input className={`${fieldClass} min-w-40 flex-1`} value={query} placeholder="Найти" onChange={(event) => setQuery(event.target.value)} />
        </div>
        <div className="max-h-[28rem] overflow-y-auto rounded-2xl border border-line">
          {shown.map((folder) => (
            <div key={folder.name} className={folder.existing ? "border-b border-line px-3 py-2 opacity-60 last:border-0" : "border-b border-line px-3 py-2 last:border-0"}>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="checkbox"
                  disabled={folder.existing}
                  checked={!folder.existing && picked.includes(folder.name)}
                  onChange={() => setPicked((ids) => (ids.includes(folder.name) ? ids.filter((id) => id !== folder.name) : [...ids, folder.name]))}
                />
                <input className={`${fieldClass} min-w-36 flex-1`} value={folder.title} disabled={folder.existing} onChange={(event) => patchOne(folder.name, { title: event.target.value })} />
                {folder.existing && <span className="text-xs text-muted">уже есть</span>}
                {folder.name !== folder.title && <span className="max-w-40 truncate text-xs text-muted">{folder.name}</span>}
              </div>
              {!folder.existing && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <select className={selectClass} value={folder.typeId} onChange={(event) => patchOne(folder.name, { typeId: event.target.value })}>
                    {types.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                  <select className={selectClass} value={folder.status} onChange={(event) => patchOne(folder.name, { status: event.target.value as Status })}>
                    {STATUS_META.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                  <select className={selectClass} value={folder.groupIds[0] ?? ""} onChange={(event) => patchOne(folder.name, { groupIds: event.target.value ? [event.target.value] : [] })}>
                    <option value="">Без группы</option>
                    {groups.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                  <select className={selectClass} value={folder.assigneeIds[0] ?? ""} onChange={(event) => patchOne(folder.name, { assigneeIds: event.target.value ? [event.target.value] : [] })}>
                    <option value="">Без исполнителя</option>
                    {people.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                  <button type="button" className="h-10 max-w-56 truncate rounded-full bg-surface-2 px-3 text-left text-sm" onClick={() => setFileFor((current) => (current === folder.name ? "" : folder.name))}>
                    {folder.workingFile || "Рабочий файл"}
                  </button>
                  {folder.versions.length > 0 && <span className="self-center text-xs text-muted">{folder.versions.length} верс.</span>}
                  {folder.images.length > 0 && <span className="self-center text-xs text-muted">обложка</span>}
                </div>
              )}
              {fileFor === folder.name && (
                <ImportFiles
                  root={vault.path}
                  folder={folder.name}
                  current={folder.workingFile}
                  onPick={(file) => {
                    patchOne(folder.name, { workingFile: file, typeId: guessTypeId(file, types) });
                    setFileFor("");
                  }}
                />
              )}
            </div>
          ))}
          {!busy && shown.length === 0 && <p className="px-3 py-4 text-sm text-muted">Ничего не найдено</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={chosen.length === 0}
            onClick={() => importProjects(vault.id, chosen.map((item) => ({
              name: item.name,
              files: item.files,
              images: item.images,
              versions: item.versions,
              updatedAt: item.updatedAt,
              title: item.title,
              typeId: item.typeId,
              status: item.status,
              groupIds: item.groupIds,
              assigneeIds: item.assigneeIds,
              workingFile: item.workingFile,
            })))}
          >
            Импортировать {chosen.length}
          </Button>
          <Button variant="soft" onClick={() => setPicked(fresh.map((item) => item.name))}>Все новые</Button>
          <Button variant="soft" onClick={() => setPicked([])}>Снять</Button>
        </div>
      </div>
    </ModalFrame>
  );
}

function ImportFiles({ root, folder, current, onPick }: { root: string; folder: string; current: string | null; onPick: (file: string) => void }) {
  const [tree, setTree] = useState<DirEntry[] | null>(null);
  const [cwd, setCwd] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void listDir(root, folder).then((result) => {
      if (!live) return;
      if (!result.ok) setError(result.error ?? "Папка не найдена");
      else setTree(result.entries ?? []);
    });
    return () => {
      live = false;
    };
  }, [root, folder]);
  const here = folderAt(tree ?? [], cwd);
  const parent = cwd.split(/[\\/]/).filter(Boolean).slice(0, -1).join("\\");
  return (
    <div className="mt-2 grid max-h-48 gap-1 overflow-y-auto rounded-2xl bg-bg/60 p-2">
      {cwd && <button type="button" className="rounded-xl px-2 py-1 text-left text-sm" onClick={() => setCwd(parent)}>..</button>}
      {tree === null && !error && <p className="px-2 py-1 text-sm text-muted">Читаю папку…</p>}
      {error && <p className="px-2 py-1 text-sm text-danger">{error}</p>}
      {here.map((entry) => (
        <button
          key={entry.relative}
          type="button"
          className={entry.kind === "file" && current === entry.relative ? "rounded-xl bg-ink px-2 py-1 text-left text-sm text-bg" : "rounded-xl px-2 py-1 text-left text-sm hover:bg-surface"}
          onClick={() => {
            if (entry.kind === "dir") setCwd(entry.relative);
            else onPick(entry.relative);
          }}
        >
          {entry.kind === "dir" ? `${entry.name}\\` : entry.name}
        </button>
      ))}
    </div>
  );
}

function folderAt(entries: DirEntry[], rel: string): DirEntry[] {
  if (!rel) return entries;
  let current = entries;
  for (const part of rel.split(/[\\/]/).filter(Boolean)) {
    current = current.find((item) => item.kind === "dir" && item.name === part)?.children ?? [];
  }
  return current;
}

function WorkingFileForm({ projectId }: { projectId: string }) {
  const project = useStudio((state) => state.projects.find((item) => item.id === projectId));
  const vault = useStudio((state) => state.vaults.find((item) => item.id === project?.vaultId));
  const setWorkingFile = useStudio((state) => state.setWorkingFile);
  const setModal = useStudio((state) => state.setModal);
  const [tree, setTree] = useState<DirEntry[] | null>(null);
  const [error, setError] = useState("");
  const [cwd, setCwd] = useState("");
  useEffect(() => {
    if (!project || !vault?.path) return;
    let live = true;
    void listDir(vault.path, project.folderName).then((result) => {
      if (!live) return;
      if (!result.ok) setError(result.error ?? "Папка не найдена");
      else setTree(result.entries ?? []);
    });
    return () => {
      live = false;
    };
  }, [project?.folderName, vault?.path]);
  if (!project) return null;
  const here = folderAt(tree ?? [], cwd);
  const parent = cwd.split(/[\\/]/).filter(Boolean).slice(0, -1).join("\\");
  return (
    <ModalFrame title="Рабочий файл" subtitle={project.name} onClose={() => setModal(null)}>
      {project.workingFile && (
        <button type="button" className="mb-3 text-sm text-danger" onClick={() => setWorkingFile(project.id, null)}>
          Убрать рабочий файл
        </button>
      )}
      <div className="grid max-h-96 gap-1 overflow-y-auto">
        {cwd && (
          <button type="button" className="rounded-2xl bg-surface-2 px-3 py-2 text-left" onClick={() => setCwd(parent)}>
            ..
          </button>
        )}
        {tree === null && !error && <p className="px-1 py-2 text-sm text-muted">Читаю папку…</p>}
        {error && <p className="px-1 py-2 text-sm text-danger">{error}</p>}
        {here.map((entry) => (
          <button
            key={entry.relative}
            type="button"
            className={`rounded-2xl px-3 py-2 text-left ${entry.kind === "file" && project.workingFile === entry.relative ? "bg-ink text-bg" : "bg-surface-2"}`}
            onClick={() => {
              if (entry.kind === "dir") setCwd(entry.relative);
              else setWorkingFile(project.id, entry.relative);
            }}
          >
            {entry.kind === "dir" ? `${entry.name}\\` : entry.name}
          </button>
        ))}
        {tree && here.length === 0 && !error && <p className="px-1 py-2 text-sm text-muted">Папка пустая</p>}
      </div>
    </ModalFrame>
  );
}

function UserForm({ userId }: { userId?: string }) {
  const existing = useStudio((state) => state.people.find((item) => item.id === userId));
  const vaults = useStudio((state) => state.vaults);
  const saveUser = useStudio((state) => state.saveUser);
  const setModal = useStudio((state) => state.setModal);
  const [name, setName] = useState(existing?.name ?? "");
  const [email, setEmail] = useState(existing?.email ?? "");
  const [title, setTitle] = useState(existing?.title ?? "");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState(existing?.role ?? "user");
  const tone = existing?.tone ?? "sky";
  const [vaultIds, setVaultIds] = useState<string[]>(
    existing ? vaults.filter((vault) => vault.memberIds.includes(existing.id)).map((vault) => vault.id) : [],
  );

  return (
    <ModalFrame title={existing ? "Профиль" : "Новый человек"} onClose={() => setModal(null)}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          saveUser({
            id: existing?.id,
            name,
            email,
            title,
            password,
            role,
            tone,
            vaultIds,
          });
        }}
      >
        <Field label="Имя">
          <input className={fieldClass} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Логин">
          <input className={fieldClass} value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>
        <Field label="Роль в студии">
          <input className={fieldClass} value={title} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <Field label={existing ? "Новый пароль" : "Пароль"}>
          <input
            className={fieldClass}
            type="password"
            value={password}
            placeholder={existing ? "Оставьте пустым, чтобы не менять" : "минимум 4"}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Field label="Доступ">
          <select className={fieldClass} value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="admin">Администратор</option>
            <option value="user">Участник</option>
            {(useStudio.getState().settings.roles ?? [])
              .filter((item) => item.id !== "admin" && item.id !== "user")
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
          </select>
        </Field>
        <div>
          <p className="mb-2 text-sm font-medium">Хранилища</p>
          <div className="flex flex-wrap gap-2">
            {vaults.map((vault) => {
              const on = vaultIds.includes(vault.id);
              return (
                <button
                  key={vault.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setVaultIds((ids) => (on ? ids.filter((id) => id !== vault.id) : [...ids, vault.id]))
                  }
                  className={on ? "rounded-full bg-ink px-3 py-1.5 text-sm text-bg" : "rounded-full bg-surface-2 px-3 py-1.5 text-sm"}
                >
                  {vault.name}
                </button>
              );
            })}
          </div>
        </div>
        <Button type="submit">Сохранить</Button>
      </form>
    </ModalFrame>
  );
}

function PeoplePick({
  people,
  ids,
  onChange,
}: {
  people: Person[];
  ids: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <div>
      <p className="mb-2 text-sm font-medium">Кто видит</p>
      <div className="flex flex-wrap gap-2">
        {people.map((person) => {
          const on = ids.includes(person.id);
          return (
            <button
              key={person.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? ids.filter((id) => id !== person.id) : [...ids, person.id])}
              className={on ? "rounded-full bg-ink px-3 py-1.5 text-sm text-bg" : "rounded-full bg-surface-2 px-3 py-1.5 text-sm"}
            >
              {person.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
