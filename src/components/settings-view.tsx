import { useEffect, useState } from "react";
import { ACCENTS, APP_META, COVER_SOURCES, applyPattern, cleanTag, collectTags, coverRulesOf, NAME_TOKENS, namingVars, normalizeExt, workExtensions } from "@/lib/format";
import { appVersion, installedPrograms, pickAnyFile, pickRoot, uploadUpdateFile } from "@/lib/fs";
import { FILE_ICONS, TYPE_ICONS, defaultFileIcons, safeSvg } from "@/lib/library";
import { getServerUrl, fetchUpdateInfo, pingServer, fetchInstruction, uploadInstruction, downloadInstruction } from "@/lib/remote";
import { ACCESS, USER_ACCESS, can } from "@/lib/access";
import { useSessionUser, useStudio } from "@/lib/store";
import type { CoverRule, CoverSourceId, ExtraProgram, RoleDef } from "@/lib/types";
import { APP_VERSION } from "@/lib/version";
import { Button, SvgMark, fieldClass, Toggle } from "@/components/ui";
import { TemplatesView } from "@/components/templates-view";
import { UsersView } from "@/components/users-view";

const APPS = Object.keys(APP_META) as (keyof typeof APP_META)[];
const SECTIONS = [
  { id: "theme", label: "Тема" },
  { id: "folders", label: "Папки" },
  { id: "programs", label: "Программы" },
  { id: "instruction", label: "Инструкция" },
  { id: "covers", label: "Обложка" },
  { id: "tags", label: "Теги" },
  { id: "templates", label: "Типы проектов" },
  { id: "team", label: "Команда" },
  { id: "roles", label: "Роли" },
  { id: "canvas", label: "Холст Photoshop" },
  { id: "network", label: "Сеть" },
] as const;

function ProgramPick({
  value,
  disabled,
  onPick,
}: {
  value: string;
  disabled?: boolean;
  onPick: (path: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<{ name: string; path: string }[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open || items) return;
    let live = true;
    void installedPrograms().then((result) => {
      if (!live) return;
      if (!result.ok) setError(result.error ?? "Нет списка");
      setItems(result.programs ?? []);
    });
    return () => {
      live = false;
    };
  }, [open, items]);
  const shown = (items ?? [])
    .filter((item) => item.name.toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru")))
    .slice(0, 80);
  return (
    <div>
      <div className="flex items-center gap-2">
        <input
          className={`${fieldClass} min-w-0`}
          value={value}
          disabled={disabled}
          placeholder="Путь к программе, если её нет в списке"
          onChange={(event) => onPick(event.target.value)}
        />
        <Button type="button" variant="soft" className="shrink-0" disabled={disabled} onClick={() => setOpen((value) => !value)}>
          {open ? "Закрыть" : "Выбрать"}
        </Button>
      </div>
      {open && (
        <div className="mt-2 grid gap-2">
          <input className={fieldClass} value={query} placeholder="Поиск" onChange={(event) => setQuery(event.target.value)} />
          <div className="max-h-56 overflow-y-auto rounded-2xl border border-line">
            {error && <p className="px-3 py-2 text-sm text-danger">{error}</p>}
            {items === null && !error && <p className="px-3 py-2 text-sm text-muted">Читаю программы…</p>}
            {items && shown.length === 0 && !error && <p className="px-3 py-2 text-sm text-muted">Ничего не найдено</p>}
            {shown.map((item) => (
              <button
                key={item.path}
                type="button"
                className="block w-full truncate px-3 py-2 text-left text-sm hover:bg-surface-2"
                onClick={() => {
                  onPick(item.path);
                  setOpen(false);
                }}
              >
                {item.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function SettingsView() {
  const settings = useStudio((state) => state.settings);
  const updateSettings = useStudio((state) => state.updateSettings);
  const toggleTheme = useStudio((state) => state.toggleTheme);
  const connectServer = useStudio((state) => state.connectServer);
  const [serverUrl, setUrl] = useState(getServerUrl());
  const [programName, setProgramName] = useState("");
  const [programExt, setProgramExt] = useState(".txt");
  const [programKind, setProgramKind] = useState<ExtraProgram["exportKind"]>("none");
  const [programPath, setProgramPath] = useState("");
  const [iconExt, setIconExt] = useState("");
  const [release, setRelease] = useState("");
  const [packagePath, setPackagePath] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [installed, setInstalled] = useState(APP_VERSION);
  const [remoteUpdate, setRemoteUpdate] = useState<{ version: string; size: number } | null | undefined>(undefined);
  const user = useSessionUser();
  const [section, setSection] = useState<(typeof SECTIONS)[number]["id"]>("theme");
  useEffect(() => {
    void appVersion().then((value) => {
      if (value) setInstalled(value);
    });
  }, []);
  useEffect(() => {
    if (section !== "network") return;
    void fetchUpdateInfo()
      .then((info) => setRemoteUpdate(info))
      .catch(() => setRemoteUpdate(null));
  }, [section]);
  if (!user) return null;
  const canFolders = can(user, settings.roles, "settings.folders");
  const canPrograms = can(user, settings.roles, "settings.programs");
  const canAddProgram = can(user, settings.roles, "program.add");
  const canCovers = can(user, settings.roles, "settings.covers");
  const canTags = can(user, settings.roles, "settings.tags");
  const canIcons = can(user, settings.roles, "settings.icons");
  const canCanvas = can(user, settings.roles, "settings.canvas");
  const editUsers = can(user, settings.roles, "user.edit");
  const canRoles = can(user, settings.roles, "role.edit");
  const canUpload = can(user, settings.roles, "update.upload");
  const canInstruction = can(user, settings.roles, "instruction.upload");
  const sections = SECTIONS.filter((item) => {
    if (item.id === "roles") return canRoles;
    if (item.id === "folders") return canFolders;
    if (item.id === "covers") return canCovers;
    if (item.id === "canvas") return canCanvas;
    if (item.id === "programs" || item.id === "instruction" || item.id === "theme" || item.id === "network") return true;
    return true;
  });
  const sample = applyPattern(
    settings.folderPattern,
    namingVars({ name: "Lookbook Весна", typeName: "Photoshop", assignee: "Морозова" }),
  );

  return (
    <div className="grid gap-6 pt-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <aside>
        <h1 className="mb-3 text-2xl font-semibold">Настройки</h1>
        <nav className="grid gap-1">
          {sections.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={
                section === item.id
                  ? "rounded-2xl bg-ink px-3 py-2 text-left text-sm font-medium text-bg"
                  : "rounded-2xl px-3 py-2 text-left text-sm text-muted hover:bg-surface"
              }
            >
              {item.label}
            </button>
          ))}
        </nav>
      </aside>

      <div className="min-w-0 rounded-3xl border border-line bg-surface p-5">
        {section === "theme" && (
          <div className="grid gap-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">Тема</h2>
                <p className="text-sm text-muted">{settings.theme === "dark" ? "Тёмная" : "Светлая"}</p>
              </div>
              <Toggle on={settings.theme === "dark"} label="Тёмная тема" onClick={toggleTheme} />
            </div>
            <div>
              <h3 className="text-sm font-medium">Акцентный цвет</h3>
              <div className="mt-3 flex flex-wrap gap-2">
                {ACCENTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => updateSettings({ accent: item.id })}
                    className={`flex items-center gap-2 rounded-full px-3 py-2 text-sm ${
                      (settings.accent ?? "sky") === item.id ? "bg-ink text-bg" : "bg-surface-2"
                    }`}
                  >
                    <span className="size-3 rounded-full" style={{ background: item.hex }} />
                    {item.label}
                  </button>
                ))}
                <label className={`flex items-center gap-2 rounded-full px-3 py-2 text-sm ${settings.accent === "custom" ? "bg-ink text-bg" : "bg-surface-2"}`}>
                  <input
                    type="color"
                    value={settings.customAccent ?? "#5e97c8"}
                    onChange={(event) => updateSettings({ accent: "custom", customAccent: event.target.value })}
                  />
                  Свой
                </label>
              </div>
            </div>
            <IconSettings admin={canIcons} iconExt={iconExt} setIconExt={setIconExt} />
          </div>
        )}

        {section === "templates" && <TemplatesView embedded />}
        {section === "team" && <UsersView embedded />}
        {section === "roles" && editUsers && <RolesSettings />}
        {section === "covers" && <CoverSettings admin={canCovers} />}
        {section === "tags" && <TagSettings admin={canTags} />}

        {section === "folders" && (
          <div>
            <h2 className="font-semibold">Имя папки по умолчанию</h2>
            <input
              className={`${fieldClass} mt-3`}
              value={settings.folderPattern}
              disabled={!canFolders}
              onChange={(event) => updateSettings({ folderPattern: event.target.value })}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {NAME_TOKENS.map((item) => (
                <button
                  key={item.token}
                  type="button"
                  disabled={!canFolders}
                  onClick={() => updateSettings({ folderPattern: `${settings.folderPattern}${item.token}` })}
                  className="rounded-full bg-surface-2 px-3 py-1 text-sm disabled:opacity-50"
                >
                  {item.token}
                  <span className="text-muted"> {item.hint}</span>
                </button>
              ))}
            </div>
            <p className="path mt-3 text-muted">{sample}</p>
            <div className="mt-6">
              <h3 className="font-semibold">Папка архива</h3>
              <div className="mt-3 flex gap-2">
                <input
                  className={fieldClass}
                  value={settings.archivePath ?? ""}
                  disabled={!canFolders}
                  placeholder="\\\\server\\archive"
                  onChange={(event) => updateSettings({ archivePath: event.target.value })}
                />
                {canFolders && (
                  <Button
                    variant="soft"
                    className="shrink-0"
                    onClick={() => {
                      void pickRoot().then((picked) => {
                        if (picked) updateSettings({ archivePath: picked });
                      });
                    }}
                  >
                    Проводник
                  </Button>
                )}
              </div>
            </div>
            <div className="mt-6">
              <h3 className="font-semibold">Файлы и чат</h3>
              <div className="mt-3 flex gap-2">
                <input
                  className={fieldClass}
                  value={settings.chatPath || settings.filesPath || ""}
                  disabled={!canFolders}
                  placeholder="D:\\CM"
                  onChange={(event) => updateSettings({ filesPath: event.target.value, chatPath: event.target.value })}
                />
                {canFolders && (
                  <Button
                    variant="soft"
                    className="shrink-0"
                    onClick={() => {
                      void pickRoot().then((picked) => {
                        if (picked) updateSettings({ filesPath: picked, chatPath: picked });
                      });
                    }}
                  >
                    Проводник
                  </Button>
                )}
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <span className="text-sm">Открывать программу при создании</span>
              <Toggle
                on={settings.openOnCreate}
                label="Открывать программу"
                onClick={() => canFolders && updateSettings({ openOnCreate: !settings.openOnCreate })}
              />
            </div>
          </div>
        )}

        {section === "programs" && (
          <div>
            <p className="mt-2 text-sm text-muted">Путь к программе свой на каждом компьютере. Добавлять новые программы может только тот, у кого есть это право. По умолчанию это администратор.</p>
            <div className="mt-3 grid gap-4">
              {APPS.map((id) => {
                const enabled = settings.appEnabled?.[id] !== false;
                return (
                  <div key={id} className="rounded-2xl bg-surface-2 p-3">
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <span className="text-sm font-medium">{APP_META[id].label}</span>
                      <Toggle
                        on={enabled}
                        label={`Включить ${APP_META[id].label}`}
                        onClick={() =>
                          canPrograms &&
                          updateSettings({
                            appEnabled: { ...(settings.appEnabled ?? {}), [id]: !enabled },
                          })
                        }
                      />
                    </div>
                    <ProgramPick
                      disabled={!enabled}
                      value={settings.appPaths[id] ?? ""}
                      onPick={(picked) => updateSettings({ appPaths: { ...settings.appPaths, [id]: picked } })}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-6 border-t border-line pt-5">
              <h3 className="font-semibold">Свои программы</h3>
              <div className="mt-3 grid gap-3">
                {(settings.extraPrograms ?? []).map((program) => (
                  <div key={program.id} className="rounded-2xl bg-surface-2 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{program.name} · {program.ext}</span>
                      {canAddProgram && (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => {
                            const appPaths = { ...settings.appPaths };
                            delete appPaths[program.id];
                            updateSettings({
                              extraPrograms: (settings.extraPrograms ?? []).filter((item) => item.id !== program.id),
                              appPaths,
                            });
                          }}
                        >
                          Удалить
                        </Button>
                      )}
                    </div>
                    <ProgramPick
                      disabled={false}
                      value={settings.appPaths[program.id] ?? ""}
                      onPick={(picked) => updateSettings({ appPaths: { ...settings.appPaths, [program.id]: picked } })}
                    />
                  </div>
                ))}
              </div>
              {canAddProgram && (
                <form
                  className="mt-4 grid gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const name = programName.trim();
                    if (!name) return;
                    const ext = programExt.trim().startsWith(".") ? programExt.trim() : `.${programExt.trim()}`;
                    const id = `app-${Date.now()}`;
                    updateSettings({
                      extraPrograms: [...(settings.extraPrograms ?? []), { id, name, ext, exportKind: programKind }],
                      appPaths: { ...settings.appPaths, [id]: programPath },
                      appEnabled: { ...(settings.appEnabled ?? {}), [id]: true },
                    });
                    setProgramName("");
                    setProgramPath("");
                  }}
                >
                  <div className="grid gap-2 sm:grid-cols-3">
                    <input className={fieldClass} value={programName} placeholder="Название" onChange={(event) => setProgramName(event.target.value)} />
                    <input className={fieldClass} value={programExt} placeholder=".ext" onChange={(event) => setProgramExt(event.target.value)} />
                    <select className={fieldClass} value={programKind} onChange={(event) => setProgramKind(event.target.value as ExtraProgram["exportKind"])}>
                      <option value="none">Без экспорта кадра</option>
                      <option value="photoshop">Как Photoshop</option>
                      <option value="premiere">Как Premiere</option>
                      <option value="aftereffects">Как After Effects</option>
                      <option value="blender">Как Blender</option>
                    </select>
                  </div>
                  <ProgramPick value={programPath} onPick={setProgramPath} />
                  <Button type="submit" className="shrink-0" disabled={!programName.trim()}>Добавить</Button>
                </form>
              )}
            </div>
            {canPrograms && (
              <div className="mt-6 border-t border-line pt-5">
                <h3 className="font-semibold">Порядок рабочего файла</h3>
                <div className="mt-3 grid gap-2">
                  {workExtensions(settings).map((ext, index, list) => {
                    const names = [
                      ...Object.entries(APP_META)
                        .filter(([id, meta]) => settings.appEnabled?.[id] !== false && normalizeExt(meta.ext) === ext)
                        .map(([, meta]) => meta.label),
                      ...(settings.extraPrograms ?? [])
                        .filter((program) => settings.appEnabled?.[program.id] !== false && normalizeExt(program.ext) === ext)
                        .map((program) => program.name),
                    ];
                    return (
                      <div key={ext} className="flex items-center gap-2 rounded-2xl bg-surface-2 px-3 py-2">
                        <span className="w-16 shrink-0 font-semibold">{ext}</span>
                        <span className="min-w-0 flex-1 truncate text-sm text-muted">{names.join(", ")}</span>
                        <Button
                          type="button"
                          variant="soft"
                          size="sm"
                          disabled={index === 0}
                          onClick={() => {
                            const next = [...list];
                            const [item] = next.splice(index, 1);
                            next.splice(index - 1, 0, item);
                            updateSettings({ workExtOrder: next });
                          }}
                        >
                          Выше
                        </Button>
                        <Button
                          type="button"
                          variant="soft"
                          size="sm"
                          disabled={index === list.length - 1}
                          onClick={() => {
                            const next = [...list];
                            const [item] = next.splice(index, 1);
                            next.splice(index + 1, 0, item);
                            updateSettings({ workExtOrder: next });
                          }}
                        >
                          Ниже
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {section === "instruction" && <InstructionSettings canUpload={canInstruction} />}

        {section === "canvas" && (
          <div>
            <h2 className="font-semibold">Шаблоны холста Photoshop</h2>
            <div className="mt-4 grid gap-3">
              {(settings.canvasPresets ?? []).map((preset) => (
                <div key={preset.id} className="grid gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className={`h-11 shrink-0 rounded-full px-3 text-sm ${
                        settings.canvasPresetId === preset.id ? "bg-ink text-bg" : "bg-surface-2"
                      }`}
                      onClick={() => canCanvas && updateSettings({ canvasPresetId: preset.id })}
                    >
                      Основной
                    </button>
                    <input
                      className={`${fieldClass} min-w-0 flex-1`}
                      value={preset.name}
                      disabled={!canCanvas}
                      onChange={(event) =>
                        updateSettings({
                          canvasPresets: settings.canvasPresets.map((item) =>
                            item.id === preset.id ? { ...item, name: event.target.value } : item,
                          ),
                        })
                      }
                    />
                    {canCanvas && (
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          const next = settings.canvasPresets.filter((item) => item.id !== preset.id);
                          updateSettings({
                            canvasPresets: next,
                            canvasPresetId:
                              settings.canvasPresetId === preset.id ? next[0]?.id ?? "" : settings.canvasPresetId,
                          });
                        }}
                      >
                        Удалить
                      </Button>
                    )}
                  </div>
                  <div className="flex flex-nowrap items-center gap-3">
                    <label className="flex items-center gap-2 text-sm">
                      <span className="shrink-0">Ширина</span>
                      <input
                        aria-label="Ширина"
                        className={`${fieldClass} w-24`}
                        type="number"
                        min={1}
                        value={preset.width}
                        disabled={!canCanvas}
                        onChange={(event) =>
                          updateSettings({
                            canvasPresets: settings.canvasPresets.map((item) =>
                              item.id === preset.id ? { ...item, width: Number(event.target.value) || 1 } : item,
                            ),
                          })
                        }
                      />
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <span className="shrink-0">Высота</span>
                      <input
                        aria-label="Высота"
                        className={`${fieldClass} w-24`}
                        type="number"
                        min={1}
                        value={preset.height}
                        disabled={!canCanvas}
                        onChange={(event) =>
                          updateSettings({
                            canvasPresets: settings.canvasPresets.map((item) =>
                              item.id === preset.id ? { ...item, height: Number(event.target.value) || 1 } : item,
                            ),
                          })
                        }
                      />
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <span className="shrink-0">Разрешение</span>
                      <input
                        aria-label="Разрешение"
                        className={`${fieldClass} w-24`}
                        type="number"
                        min={1}
                        value={preset.dpi ?? 72}
                        disabled={!canCanvas}
                        onChange={(event) =>
                          updateSettings({
                            canvasPresets: settings.canvasPresets.map((item) =>
                              item.id === preset.id ? { ...item, dpi: Number(event.target.value) || 72 } : item,
                            ),
                          })
                        }
                      />
                    </label>
                  </div>
                </div>
              ))}
              {canCanvas && (
                <Button
                  variant="soft"
                  onClick={() =>
                    updateSettings({
                      canvasPresets: [
                        ...(settings.canvasPresets ?? []),
                        { id: `c-${Date.now()}`, name: "Свой", width: 1920, height: 1080, dpi: 72 },
                      ],
                    })
                  }
                >
                  Добавить шаблон
                </Button>
              )}
            </div>
          </div>
        )}

        {section === "network" && (
          <div className="grid gap-8">
            <div>
              <h2 className="font-semibold">Сервер</h2>
              <div className="mt-3 flex gap-2">
                <input
                  className={fieldClass}
                  value={serverUrl}
                  placeholder="http://192.168.1.10:8787"
                  onChange={(event) => setUrl(event.target.value)}
                />
                <Button variant="soft" className="shrink-0" onClick={() => void connectServer(serverUrl)}>
                  Сохранить
                </Button>
                <Button
                  variant="soft"
                  className="shrink-0"
                  disabled={checking}
                  onClick={() => {
                    setChecking(true);
                    void pingServer(serverUrl)
                      .then(() => useStudio.getState().pushToast("Соединение есть"))
                      .catch((error: unknown) => {
                        useStudio.getState().pushToast(error instanceof Error ? error.message : "Нет соединения");
                      })
                      .finally(() => setChecking(false));
                  }}
                >
                  {checking ? "Проверяю…" : "Проверить соединение"}
                </Button>
              </div>
            </div>
            <div>
              <h2 className="font-semibold">Обновление</h2>
              <p className="mt-3 text-sm">Установлена {installed}</p>
              <p className="mt-1 text-sm font-semibold">
                {remoteUpdate === undefined
                  ? "Проверяю сервер…"
                  : remoteUpdate === null
                    ? "Сервер не ответил"
                    : remoteUpdate.version
                      ? `На сервере ${remoteUpdate.version}${remoteUpdate.size ? `, ${Math.max(1, Math.round(remoteUpdate.size / 1024 / 1024))} МБ` : ""}`
                      : "На сервере нет обновления"}
              </p>
              {canUpload ? (
                <form
                  className="mt-4 grid gap-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!packagePath || !release.trim()) return;
                    setBusy(true);
                    void uploadUpdateFile(packagePath, release.trim())
                      .then((result) => {
                        if (!result.ok) {
                          useStudio.getState().pushToast(result.error || "Не удалось загрузить");
                          return;
                        }
                        setPackagePath("");
                        setRemoteUpdate({ version: result.version || release.trim(), size: result.size || 0 });
                        useStudio.getState().pushToast(`Версия ${result.version || release.trim()} загружена`);
                      })
                      .catch((error: unknown) => {
                        useStudio.getState().pushToast(error instanceof Error ? error.message : "Не удалось загрузить");
                      })
                      .finally(() => setBusy(false));
                  }}
                >
                  <input className={fieldClass} value={release} placeholder="0.3.7" onChange={(event) => setRelease(event.target.value)} />
                  <Button
                    type="button"
                    variant="soft"
                    onClick={() => {
                      void pickAnyFile().then((file) => {
                        if (file) setPackagePath(file);
                      });
                    }}
                  >
                    {packagePath ? packagePath.split(/[\\/]/).pop() : "Выбрать файл"}
                  </Button>
                  <Button type="submit" disabled={busy || !packagePath || !release.trim()}>
                    {busy ? "Загружаю…" : "Загрузить на сервер"}
                  </Button>
                </form>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function InstructionSettings({ canUpload }: { canUpload: boolean }) {
  const [meta, setMeta] = useState<{ name: string; size: number; at: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const pushToast = useStudio((state) => state.pushToast);
  useEffect(() => {
    let live = true;
    void fetchInstruction()
      .then((value) => {
        if (live) setMeta(value);
      })
      .catch(() => {
        if (live) setMeta({ name: "", size: 0, at: "" });
      });
    return () => {
      live = false;
    };
  }, []);
  const when = meta?.at ? new Date(meta.at).toLocaleString("ru-RU") : "";
  return (
    <div className="grid gap-3">
      <h2 className="font-semibold">Инструкция</h2>
      <p className="text-sm text-muted">Один файл на всю студию. Скачать может каждый, загрузить — только с правом «Загружать инструкцию».</p>
      <p className="text-sm">
        {meta === null
          ? "Проверяю…"
          : meta.size
            ? `${meta.name}${when ? `, загружена ${when}` : ""}`
            : "Файл ещё не загружен"}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={!meta?.size || busy}
          onClick={() => {
            setBusy(true);
            void downloadInstruction()
              .catch((error: unknown) => pushToast(error instanceof Error ? error.message : "Не удалось скачать"))
              .finally(() => setBusy(false));
          }}
        >
          Скачать
        </Button>
        {canUpload && (
          <label className="inline-flex cursor-pointer items-center rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold">
            {busy ? "Загружаю…" : "Загрузить"}
            <input
              type="file"
              className="sr-only"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                setBusy(true);
                void uploadInstruction(file)
                  .then((saved) => {
                    setMeta(saved);
                    pushToast("Инструкция загружена");
                  })
                  .catch((error: unknown) => pushToast(error instanceof Error ? error.message : "Не удалось загрузить"))
                  .finally(() => setBusy(false));
              }}
            />
          </label>
        )}
      </div>
    </div>
  );
}

function RolesSettings() {
  const settings = useStudio((state) => state.settings);
  const updateSettings = useStudio((state) => state.updateSettings);
  const roles = settings.roles ?? [];
  const [name, setName] = useState("");
  const [selected, setSelected] = useState("user");
  const custom = roles.filter((item) => item.id !== "user" && item.id !== "admin");
  const builtin = roles.find((item) => item.id === "user");
  const current: RoleDef | null =
    selected === "admin"
      ? null
      : selected === "user"
        ? { id: "user", name: "Участник", access: builtin?.access ?? [...USER_ACCESS] }
        : (custom.find((item) => item.id === selected) ?? null);

  function write(next: RoleDef[], pick = selected) {
    updateSettings({ roles: next });
    setSelected(pick);
  }

  function saveAccess(access: string[]) {
    if (!current) return;
    const record = { id: current.id, name: current.name, access };
    const next = roles.some((item) => item.id === current.id)
      ? roles.map((item) => (item.id === current.id ? record : item))
      : [...roles, record];
    write(next);
  }

  const groups = [...new Set(ACCESS.map((item) => item.group))];

  return (
    <div className="grid gap-4">
      <h2 className="font-semibold">Роли</h2>
      <div className="flex gap-2">
        <input className={fieldClass} value={name} placeholder="Название" onChange={(event) => setName(event.target.value)} />
        <Button
          type="button"
          className="shrink-0"
          disabled={!name.trim()}
          onClick={() => {
            const id = `role-${Date.now().toString(36)}`;
            write([...roles, { id, name: name.trim(), access: [...USER_ACCESS] }], id);
            setName("");
          }}
        >
          Добавить
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          { id: "admin", name: "Администратор" },
          { id: "user", name: "Участник" },
          ...custom,
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSelected(item.id)}
            className={selected === item.id ? "rounded-full bg-ink px-3 py-1.5 text-sm text-bg" : "rounded-full bg-surface-2 px-3 py-1.5 text-sm"}
          >
            {item.name}
          </button>
        ))}
      </div>
      {selected === "admin" && <p className="text-sm text-muted">Полный доступ ко всем функциям. Остальным ролям доступ задаётся галочками ниже: вкладки, проекты, чат, календарь, хранилища и каждый раздел настроек.</p>}
      {current && (
        <div className="grid gap-4">
          {current.id !== "user" && (
            <div className="flex gap-2">
              <input
                className={fieldClass}
                value={current.name}
                onChange={(event) => {
                  const nextName = event.target.value;
                  write(roles.map((item) => (item.id === current.id ? { ...item, name: nextName } : item)));
                }}
              />
              <Button
                type="button"
                variant="danger"
                className="shrink-0"
                onClick={() => write(roles.filter((item) => item.id !== current.id), "user")}
              >
                Удалить
              </Button>
            </div>
          )}
          {groups.map((group) => (
            <div key={group}>
              <p className="mb-2 text-sm font-medium">{group}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {ACCESS.filter((item) => item.group === group).map((item) => (
                  <label key={item.id} className="flex items-center gap-2 rounded-2xl bg-surface-2 px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={current.access.includes(item.id)}
                      onChange={() => {
                        const has = current.access.includes(item.id);
                        saveAccess(has ? current.access.filter((key) => key !== item.id) : [...current.access, item.id]);
                      }}
                    />
                    {item.label}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function IconSettings({
  admin,
  iconExt,
  setIconExt,
}: {
  admin: boolean;
  iconExt: string;
  setIconExt: (value: string) => void;
}) {
  const settings = useStudio((state) => state.settings);
  const updateSettings = useStudio((state) => state.updateSettings);
  const custom = settings.icons ?? [];
  const library = [
    ...TYPE_ICONS,
    ...FILE_ICONS.map((item) => ({ id: `file-${item.ext}`, name: item.name, svg: item.svg })),
    ...custom,
  ];
  const assigned = { ...defaultFileIcons(), ...(settings.fileIcons ?? {}) };
  const extensions = Array.from(new Set([...FILE_ICONS.map((item) => item.ext), ...Object.keys(assigned)]));
  const [pickExt, setPickExt] = useState<string | null>(null);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Иконки</h2>
        {admin && (
          <label className="cursor-pointer text-sm font-semibold">
            Загрузить SVG
            <input
              type="file"
              accept="image/svg+xml,.svg"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                void file.text().then((text) => {
                  try {
                    const svg = safeSvg(text);
                    updateSettings({
                      icons: [...custom, { id: `icon-${Date.now()}`, name: file.name.replace(/\.svg$/i, ""), svg }],
                    });
                  } catch (error) {
                    useStudio.getState().pushToast(error instanceof Error ? error.message : "SVG не принят");
                  }
                });
              }}
            />
          </label>
        )}
      </div>
      {admin && custom.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {custom.map((icon) => (
            <button
              key={icon.id}
              type="button"
              className="rounded-full bg-surface-2 px-3 py-1 text-sm"
              onClick={() => updateSettings({ icons: custom.filter((item) => item.id !== icon.id) })}
            >
              Удалить {icon.name}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-2">
        {extensions.map((ext) => {
          const icon = library.find((item) => item.id === assigned[ext]);
          return (
            <div key={ext} className="flex items-center gap-3 text-sm">
              <span className="w-16 shrink-0 font-medium">.{ext}</span>
              <span className="grid size-9 place-items-center rounded-lg bg-surface-2">
                {icon ? <SvgMark svg={icon.svg} className="size-4" /> : "—"}
              </span>
              {admin && (
                <Button type="button" variant="soft" size="sm" onClick={() => setPickExt(ext)}>
                  Назначить
                </Button>
              )}
            </div>
          );
        })}
      </div>
      {admin && (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const ext = iconExt.trim().replace(/^\./, "").toLowerCase();
            if (!ext) return;
            updateSettings({ fileIcons: { ...assigned, [ext]: assigned[ext] ?? "" } });
            setIconExt("");
          }}
        >
          <input className={fieldClass} value={iconExt} placeholder="новое расширение" onChange={(event) => setIconExt(event.target.value)} />
          <Button type="submit" variant="soft" className="shrink-0">Добавить</Button>
        </form>
      )}
      {pickExt && (
        <div className="z-modal fixed inset-0 grid place-items-center p-4" onClick={() => setPickExt(null)}>
          <button type="button" aria-label="Закрыть" className="scrim absolute inset-0" />
          <div className="relative max-h-[80vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-surface p-4" onClick={(event) => event.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="font-semibold">.{pickExt}</h3>
              <button type="button" className="text-sm text-muted" onClick={() => setPickExt(null)}>Закрыть</button>
            </div>
            <div className="grid grid-cols-8 gap-2">
              <button
                type="button"
                className={`grid aspect-square place-items-center rounded-xl text-sm ${!assigned[pickExt] ? "bg-black/80 text-white" : "bg-surface-2"}`}
                onClick={() => {
                  updateSettings({ fileIcons: { ...assigned, [pickExt]: "" } });
                  setPickExt(null);
                }}
              >
                —
              </button>
              {library.map((icon) => (
                <button
                  key={icon.id}
                  type="button"
                  title={icon.name}
                  className={`grid aspect-square place-items-center rounded-xl ${assigned[pickExt] === icon.id ? "bg-black/80 text-white" : "bg-surface-2"}`}
                  onClick={() => {
                    updateSettings({ fileIcons: { ...assigned, [pickExt]: icon.id } });
                    setPickExt(null);
                  }}
                >
                  <SvgMark svg={icon.svg} className="size-6" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CoverSettings({ admin }: { admin: boolean }) {
  const settings = useStudio((state) => state.settings);
  const updateSettings = useStudio((state) => state.updateSettings);
  const rules = coverRulesOf(settings.coverRules);
  const [source, setSource] = useState<CoverSourceId>("image");
  const [apps, setApps] = useState<string[]>([]);
  const programs = [
    ...APPS.map((id) => ({ id, label: APP_META[id].label })),
    ...(settings.extraPrograms ?? []).map((program) => ({ id: program.id, label: program.name })),
  ];

  function save(next: CoverRule[]) {
    if (!admin) return;
    updateSettings({ coverRules: next });
  }

  function move(index: number, delta: number) {
    const next = [...rules];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    save(next);
  }

  return (
    <div className="grid gap-4">
      <div>
        <h2 className="font-semibold">Порядок обложки</h2>
      </div>
      <ol className="grid gap-2">
        {rules.map((rule, index) => (
          <li key={rule.id} className="rounded-2xl border border-line p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-6 text-sm text-muted">{index + 1}</span>
              <select
                className={fieldClass}
                disabled={!admin}
                value={rule.source}
                onChange={(event) =>
                  save(rules.map((item) => (item.id === rule.id ? { ...item, source: event.target.value as CoverSourceId } : item)))
                }
              >
                {COVER_SOURCES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
              <Button type="button" variant="soft" disabled={!admin || index === 0} onClick={() => move(index, -1)}>
                Выше
              </Button>
              <Button type="button" variant="soft" disabled={!admin || index === rules.length - 1} onClick={() => move(index, 1)}>
                Ниже
              </Button>
              <Button type="button" variant="danger" disabled={!admin} onClick={() => save(rules.filter((item) => item.id !== rule.id))}>
                Удалить
              </Button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={!admin}
                onClick={() => save(rules.map((item) => (item.id === rule.id ? { ...item, apps: [] } : item)))}
                className={`rounded-md px-2 py-1 text-xs ${rule.apps.length === 0 ? "bg-ink text-bg" : "bg-surface-2"}`}
              >
                Все проекты
              </button>
              {programs.map((program) => {
                const on = rule.apps.includes(program.id);
                return (
                  <button
                    key={program.id}
                    type="button"
                    disabled={!admin}
                    onClick={() => {
                      const nextApps = on ? rule.apps.filter((id) => id !== program.id) : [...rule.apps, program.id];
                      save(rules.map((item) => (item.id === rule.id ? { ...item, apps: nextApps } : item)));
                    }}
                    className={`rounded-md px-2 py-1 text-xs ${on ? "bg-ink text-bg" : "bg-surface-2"}`}
                  >
                    {program.label}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ol>
      {rules.length === 0 && <p className="text-sm text-muted">Нет условий</p>}
      {admin && (
        <form
          className="rounded-2xl bg-surface-2 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            save([...rules, { id: `rule-${Date.now()}`, source, apps }]);
            setApps([]);
          }}
        >
          <p className="text-sm font-medium">Новое условие</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <select className={fieldClass} value={source} onChange={(event) => setSource(event.target.value as CoverSourceId)}>
              {COVER_SOURCES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            <Button type="submit">Добавить</Button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setApps([])}
              className={`rounded-md px-2 py-1 text-xs ${apps.length === 0 ? "bg-ink text-bg" : "bg-surface"}`}
            >
              Все проекты
            </button>
            {programs.map((program) => {
              const on = apps.includes(program.id);
              return (
                <button
                  key={program.id}
                  type="button"
                  onClick={() => setApps((current) => (on ? current.filter((id) => id !== program.id) : [...current, program.id]))}
                  className={`rounded-md px-2 py-1 text-xs ${on ? "bg-ink text-bg" : "bg-surface"}`}
                >
                  {program.label}
                </button>
              );
            })}
          </div>
        </form>
      )}
    </div>
  );
}

function TagSettings({ admin }: { admin: boolean }) {
  const settings = useStudio((state) => state.settings);
  const projects = useStudio((state) => state.projects);
  const updateSettings = useStudio((state) => state.updateSettings);
  const updateProject = useStudio((state) => state.updateProject);
  const rememberTag = useStudio((state) => state.rememberTag);
  const [draft, setDraft] = useState("");
  const catalog = settings.tagCatalog ?? [];
  const tags = collectTags(projects, catalog);

  function remove(tag: string) {
    if (!admin) return;
    const key = tag.toLocaleLowerCase("ru");
    updateSettings({ tagCatalog: catalog.filter((item) => item.toLocaleLowerCase("ru") !== key) });
    for (const project of projects) {
      if (!(project.tags ?? []).some((item) => item.toLocaleLowerCase("ru") === key)) continue;
      updateProject(project.id, { tags: (project.tags ?? []).filter((item) => item.toLocaleLowerCase("ru") !== key) });
    }
  }

  return (
    <div>
      <h2 className="font-semibold">Общие теги</h2>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {tags.map((tag) => (
          <span key={tag} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-1 text-sm">
            #{tag}
            {admin && (
              <button type="button" aria-label={`Удалить ${tag}`} className="text-muted" onClick={() => remove(tag)}>
                ×
              </button>
            )}
          </span>
        ))}
        {tags.length === 0 && <p className="text-sm text-muted">Тегов пока нет.</p>}
      </div>
      {admin && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const clean = cleanTag(draft);
            if (!clean) return;
            rememberTag(clean);
            setDraft("");
          }}
        >
          <input className={fieldClass} value={draft} placeholder="новый тег" onChange={(event) => setDraft(event.target.value)} />
          <Button type="submit" variant="soft" className="shrink-0">
            Добавить
          </Button>
        </form>
      )}
    </div>
  );
}
