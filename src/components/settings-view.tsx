import { useState } from "react";
import { ACCENTS, APP_META, applyPattern, NAME_TOKENS, namingVars } from "@/lib/format";
import { pickProgram, pickRoot } from "@/lib/fs";
import { getServerUrl } from "@/lib/remote";
import { useSessionUser, useStudio } from "@/lib/store";
import type { AppId } from "@/lib/types";
import { Button, fieldClass, Toggle } from "@/components/ui";
import { TemplatesView } from "@/components/templates-view";
import { UsersView } from "@/components/users-view";

const APPS = Object.keys(APP_META) as AppId[];
const SECTIONS = [
  { id: "theme", label: "Тема" },
  { id: "folders", label: "Папки" },
  { id: "programs", label: "Программы" },
  { id: "templates", label: "Типы проектов" },
  { id: "team", label: "Команда" },
  { id: "canvas", label: "Холст Photoshop" },
  { id: "server", label: "Сервер" },
  { id: "demo", label: "Демо" },
] as const;

export function SettingsView() {
  const settings = useStudio((state) => state.settings);
  const updateSettings = useStudio((state) => state.updateSettings);
  const toggleTheme = useStudio((state) => state.toggleTheme);
  const resetDemo = useStudio((state) => state.resetDemo);
  const connectServer = useStudio((state) => state.connectServer);
  const [serverUrl, setUrl] = useState(getServerUrl());
  const user = useSessionUser();
  const [section, setSection] = useState<(typeof SECTIONS)[number]["id"]>("theme");
  if (!user) return null;
  const admin = user.role === "admin";
  const sample = applyPattern(
    settings.folderPattern,
    namingVars({ name: "Lookbook Весна", typeName: "Photoshop", assignee: "Морозова" }),
  );

  return (
    <div className="grid gap-6 pt-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <aside>
        <h1 className="mb-3 text-2xl font-semibold">Настройки</h1>
        <nav className="grid gap-1">
          {SECTIONS.map((item) => (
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
              <p className="mt-1 text-sm text-muted">От него зависят все цветные элементы.</p>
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
          </div>
        )}

        {section === "templates" && <TemplatesView embedded />}
        {section === "team" && <UsersView embedded />}

        {section === "folders" && (
          <div>
            <h2 className="font-semibold">Имя папки по умолчанию</h2>
            <p className="mt-1 text-sm text-muted">Новые типы берут этот шаблон, пока его не заменят.</p>
            <input
              className={`${fieldClass} mt-3`}
              value={settings.folderPattern}
              disabled={!admin}
              onChange={(event) => updateSettings({ folderPattern: event.target.value })}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {NAME_TOKENS.map((item) => (
                <button
                  key={item.token}
                  type="button"
                  disabled={!admin}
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
              <p className="mt-1 text-sm text-muted">Кнопка «В архив» переносит папку проекта сюда.</p>
              <div className="mt-3 flex gap-2">
                <input
                  className={fieldClass}
                  value={settings.archivePath ?? ""}
                  disabled={!admin}
                  placeholder="C:\\Archive"
                  onChange={(event) => updateSettings({ archivePath: event.target.value })}
                />
                {admin && (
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
            <div className="mt-4 flex items-center justify-between gap-3">
              <span className="text-sm">Открывать программу при создании</span>
              <Toggle
                on={settings.openOnCreate}
                label="Открывать программу"
                onClick={() => admin && updateSettings({ openOnCreate: !settings.openOnCreate })}
              />
            </div>
          </div>
        )}

        {section === "programs" && (
          <div>
            <h2 className="font-semibold">Программы</h2>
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
                          admin &&
                          updateSettings({
                            appEnabled: { ...(settings.appEnabled ?? {}), [id]: !enabled },
                          })
                        }
                      />
                    </div>
                    <div className="flex gap-2">
                      <input
                        className={fieldClass}
                        value={settings.appPaths[id]}
                        disabled={!admin || !enabled}
                        placeholder="C:\\Program Files\\Adobe\\Adobe Photoshop 2025\\Photoshop.exe"
                        onChange={(event) =>
                          updateSettings({ appPaths: { ...settings.appPaths, [id]: event.target.value } })
                        }
                      />
                      {admin && (
                        <Button
                          variant="soft"
                          className="shrink-0"
                          disabled={!enabled}
                          onClick={() => {
                            void pickProgram().then((picked) => {
                              if (picked) updateSettings({ appPaths: { ...settings.appPaths, [id]: picked } });
                            });
                          }}
                        >
                          Проводник
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {section === "canvas" && (
          <div>
            <h2 className="font-semibold">Шаблоны холста Photoshop</h2>
            <p className="mt-1 text-sm text-muted">Размер нового PSD. Выбранный шаблон стоит по умолчанию.</p>
            <div className="mt-4 grid gap-3">
              {(settings.canvasPresets ?? []).map((preset) => (
                <div key={preset.id} className="grid grid-cols-[auto_1fr_5.5rem_5.5rem_auto] items-center gap-2">
                  <button
                    type="button"
                    className={`h-11 rounded-full px-3 text-sm ${
                      settings.canvasPresetId === preset.id ? "bg-ink text-bg" : "bg-surface-2"
                    }`}
                    onClick={() => admin && updateSettings({ canvasPresetId: preset.id })}
                  >
                    Основной
                  </button>
                  <input
                    className={fieldClass}
                    value={preset.name}
                    disabled={!admin}
                    onChange={(event) =>
                      updateSettings({
                        canvasPresets: settings.canvasPresets.map((item) =>
                          item.id === preset.id ? { ...item, name: event.target.value } : item,
                        ),
                      })
                    }
                  />
                  <input
                    className={fieldClass}
                    type="number"
                    min={1}
                    value={preset.width}
                    disabled={!admin}
                    onChange={(event) =>
                      updateSettings({
                        canvasPresets: settings.canvasPresets.map((item) =>
                          item.id === preset.id ? { ...item, width: Number(event.target.value) || 1 } : item,
                        ),
                      })
                    }
                  />
                  <input
                    className={fieldClass}
                    type="number"
                    min={1}
                    value={preset.height}
                    disabled={!admin}
                    onChange={(event) =>
                      updateSettings({
                        canvasPresets: settings.canvasPresets.map((item) =>
                          item.id === preset.id ? { ...item, height: Number(event.target.value) || 1 } : item,
                        ),
                      })
                    }
                  />
                  {admin && (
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
              ))}
              {admin && (
                <Button
                  variant="soft"
                  onClick={() =>
                    updateSettings({
                      canvasPresets: [
                        ...(settings.canvasPresets ?? []),
                        { id: `c-${Date.now()}`, name: "Свой", width: 1920, height: 1080 },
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

        {section === "server" && (
          <div>
            <h2 className="font-semibold">Сервер команды</h2>
            <p className="mt-1 text-sm text-muted">Адрес API. Файлы проектов остаются в сетевых папках.</p>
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
            </div>
            <p className="mt-3 text-sm text-muted">После сохранения выйдите и войдите снова. Без адреса программа работает локально.</p>
          </div>
        )}

        {section === "demo" && (
          <div>
            <h2 className="font-semibold">Демо-стол</h2>
            <p className="mt-1 text-sm text-muted">Вернёт студийные проекты, людей и хранилища.</p>
            <Button className="mt-3" variant="soft" onClick={resetDemo}>
              Восстановить демо
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
