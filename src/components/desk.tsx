import { useEffect, useLayoutEffect, useState } from "react";
import { applyAccent, statusLabel } from "@/lib/format";
import { can, type AccessKey } from "@/lib/access";
import { fitCover } from "@/lib/media";
import { appVersion, installUpdate, onUpdateProgress } from "@/lib/fs";
import { fetchUpdateInfo, getServerUrl, getToken, updateFileUrl, uploadCover } from "@/lib/remote";
import { APP_VERSION } from "@/lib/version";
import { useStudio, useSessionUser } from "@/lib/store";
import { LoginScreen } from "@/components/login-screen";
import { Sidebar, MobileNav } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";
import { HomeView } from "@/components/home-view";
import { ProjectsView } from "@/components/projects-view";
import { FilesView } from "@/components/files-view";
import { ChatView } from "@/components/chat-view";
import { StorageView } from "@/components/storage-view";
import { SettingsView } from "@/components/settings-view";
import { ProjectDrawer } from "@/components/drawer";
import { Modals } from "@/components/dialogs";
import type { Status } from "@/lib/types";

const TITLES = {
  home: "Главная",
  projects: "Проекты",
  storage: "Хранилища",
  files: "Файлы",
  chat: "Чат",
  settings: "Настройки",
} as const;

export function Desk() {
  const theme = useStudio((state) => state.settings.theme);
  const accent = useStudio((state) => state.settings.accent ?? "sky");
  const customAccent = useStudio((state) => state.settings.customAccent);
  const view = useStudio((state) => state.view);
  const user = useSessionUser();
  const roles = useStudio((state) => state.settings.roles);
  const setView = useStudio((state) => state.setView);
  const people = useStudio((state) => state.people);
  const groups = useStudio((state) => state.settings.groups);
  const selectedIds = useStudio((state) => state.selectedIds);
  const setModal = useStudio((state) => state.setModal);
  const archiveProjects = useStudio((state) => state.archiveProjects);
  const patchProjects = useStudio((state) => state.patchProjects);
  const setSelecting = useStudio((state) => state.setSelecting);
  const closeTransient = useStudio((state) => state.closeTransient);
  const hydrated = useStudio((state) => state.hydrated);
  const serverDown = useStudio((state) => state.serverDown);
  const serverError = useStudio((state) => state.serverError);
  const logout = useStudio((state) => state.logout);
  const transfer = useStudio((state) => state.transfer);
  const pushToast = useStudio((state) => state.pushToast);
  const [updateTo, setUpdateTo] = useState("");
  const [updateHidden, setUpdateHidden] = useState("");
  const [updatePercent, setUpdatePercent] = useState<number | null>(null);
  const [localVersion, setLocalVersion] = useState(APP_VERSION);

  useEffect(() => {
    let live = true;
    void useStudio.persist.rehydrate().finally(() => {
      if (live) useStudio.setState({ hydrated: true });
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => onUpdateProgress(setUpdatePercent), []);

  useEffect(() => {
    if (!hydrated || !user) return;
    let cancelled = false;
    const projects = useStudio.getState().projects.filter((project) => project.cover?.startsWith("data:"));
    void (async () => {
      const next = new Map<string, string>();
      const online = Boolean(getServerUrl());
      for (const project of projects) {
        if (!project.cover) continue;
        const fitted = await fitCover(project.cover);
        if (online) {
          try {
            const stored = await uploadCover(project.id, fitted);
            if (stored) next.set(project.id, stored);
          } catch {
            if (fitted !== project.cover) next.set(project.id, fitted);
          }
        } else if (fitted !== project.cover) {
          next.set(project.id, fitted);
        }
      }
      if (cancelled || next.size === 0) return;
      useStudio.setState((state) => ({
        projects: state.projects.map((project) =>
          next.has(project.id) ? { ...project, cover: next.get(project.id) ?? project.cover } : project,
        ),
      }));
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated, user?.id]);

  useEffect(() => {
    if (!hydrated || !user || !getServerUrl()) return;
    let live = true;
    void (async () => {
      try {
        const info = await fetchUpdateInfo();
        const local = (await appVersion()) || APP_VERSION;
        if (!live) return;
        setLocalVersion(local);
        if (info.version && isNewer(info.version, local)) setUpdateTo(info.version);
      } catch {
        /* сервер без обновлений */
      }
    })();
    return () => {
      live = false;
    };
  }, [hydrated, user]);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    applyAccent(accent, customAccent, theme === "dark");
  }, [theme, accent, customAccent]);

  useEffect(() => {
    if (!user) return;
    document.title = `Менеджер ЦМ — ${TITLES[view]}`;
    if (can(user, roles, `tab.${view}` as AccessKey)) return;
    const fallback = (Object.keys(TITLES) as Array<keyof typeof TITLES>).find((id) => can(user, roles, `tab.${id}` as AccessKey));
    if (fallback) setView(fallback);
  }, [view, user, roles, setView]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (event.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
        event.preventDefault();
        document.getElementById("desk-search")?.focus();
      }
      if (event.key === "Escape") closeTransient();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeTransient]);

  if (!hydrated) {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg text-ink">
        <p className="text-sm text-muted">Загрузка…</p>
      </main>
    );
  }

  if (!user) return <LoginScreen />;

  if (serverDown) {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg px-6 text-center text-ink">
        <div>
          <h1 className="text-2xl font-semibold">{serverError || "Нет связи с сервером"}</h1>
          <button type="button" className="mt-5 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-bg" onClick={logout}>
            Выйти
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-bg text-ink">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main
          key={view}
          className={`anim-view min-h-0 flex-1 px-4 md:px-6 ${view === "files" || view === "chat" ? "overflow-hidden pb-4" : "overflow-y-auto pb-24 md:pb-28"}`}
        >
          {view === "home" && <HomeView />}
          {view === "projects" && <ProjectsView />}
          {view === "files" && <FilesView />}
          {view === "chat" && <ChatView />}
          {view === "storage" && <StorageView />}
          {view === "settings" && <SettingsView />}
        </main>
      </div>
      <MobileNav />
      {selectedIds.length > 0 && (
        <div className="z-bulk pointer-events-none fixed inset-x-0 bottom-20 flex justify-center px-4 md:bottom-6">
          <div className="anim-bulk pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-3xl bg-ink px-2 py-2 text-bg shadow-soft">
            <span className="px-2 text-sm font-semibold tabular-nums">{selectedIds.length}</span>
            <select
              aria-label="Статус выбранных"
              className="h-9 rounded-full bg-white/15 px-3 text-sm"
              defaultValue=""
              disabled={!can(user, roles, "project.edit")}
              onChange={(event) => {
                const status = event.target.value as Status;
                if (!status) return;
                patchProjects(selectedIds, { status });
                event.target.value = "";
              }}
            >
              <option value="">Статус</option>
              {(["draft", "progress", "review", "done"] as Status[]).map((status) => (
                <option key={status} value={status}>
                  {statusLabel(status)}
                </option>
              ))}
            </select>
            <select
              aria-label="Исполнитель выбранных"
              className="h-9 max-w-40 rounded-full bg-white/15 px-3 text-sm"
              defaultValue=""
              disabled={!can(user, roles, "project.edit")}
              onChange={(event) => {
                const assigneeId = event.target.value;
                if (!assigneeId) return;
                patchProjects(selectedIds, { assigneeIds: [assigneeId] });
                event.target.value = "";
              }}
            >
              <option value="">Исполнитель</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
            {groups && groups.length > 0 && (
              <select
                aria-label="Группа выбранных"
                className="h-9 max-w-40 rounded-full bg-white/15 px-3 text-sm"
                defaultValue=""
                disabled={!can(user, roles, "project.groups")}
                onChange={(event) => {
                  const groupId = event.target.value;
                  if (!groupId) return;
                  patchProjects(selectedIds, { groupIds: [groupId] });
                  event.target.value = "";
                }}
              >
                <option value="">Группа</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            )}
            {can(user, roles, "project.move") && (
              <button type="button" className="rounded-full px-3 py-2 text-sm" onClick={() => setModal({ kind: "move", ids: selectedIds })}>
                Переместить
              </button>
            )}
            {can(user, roles, "project.archive") && (
              <button type="button" className="rounded-full px-3 py-2 text-sm" onClick={() => archiveProjects(selectedIds)}>
                В архив
              </button>
            )}
            {can(user, roles, "project.delete") && (
              <button type="button" className="rounded-full px-3 py-2 text-sm" onClick={() => setModal({ kind: "delete", ids: selectedIds })}>
                Удалить
              </button>
            )}
            <button type="button" className="rounded-full px-3 py-2 text-sm" onClick={() => setSelecting(false)}>
              Отмена
            </button>
          </div>
        </div>
      )}
      <ProjectDrawer />
      <Modals />
      {updateTo && updateHidden !== updateTo && (
        <div className="z-modal fixed inset-0 grid place-items-center p-4">
          <button type="button" aria-label="Позже" className="scrim absolute inset-0" onClick={() => setUpdateHidden(updateTo)} />
          <div className="relative w-full max-w-sm rounded-3xl bg-surface p-5 text-ink shadow-soft">
            <h2 className="text-lg font-semibold">Версия {updateTo}</h2>
            <p className="mt-2 text-sm text-muted">Сейчас установлена {localVersion}</p>
            {updatePercent !== null && (
              <div className="mt-4">
                <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                  <div className="progress-fill h-full rounded-full bg-sky" style={{ width: `${Math.max(4, Math.min(100, updatePercent))}%` }} />
                </div>
                <p className="mt-2 text-sm tabular-nums text-muted">{Math.round(updatePercent)}%</p>
              </div>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="rounded-full px-4 py-2 text-sm" disabled={updatePercent !== null} onClick={() => setUpdateHidden(updateTo)}>
                Позже
              </button>
              <button
                type="button"
                className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-bg disabled:opacity-40"
                disabled={updatePercent !== null}
                onClick={() => {
                  setUpdatePercent(0);
                  void installUpdate(updateFileUrl(), getToken()).then((result) => {
                    if (!result.ok) {
                      setUpdatePercent(null);
                      pushToast(result.error ?? "Не удалось установить");
                    }
                  });
                }}
              >
                {updatePercent !== null ? "Загрузка" : "Установить"}
              </button>
            </div>
          </div>
        </div>
      )}
      {transfer && (
        <div className="z-modal fixed inset-0 grid place-items-center bg-ink-fixed/45 px-4">
          <div className="w-full max-w-sm rounded-3xl bg-surface p-6 text-ink shadow-soft">
            <div className="flex items-center gap-3">
              <span className="size-4 animate-spin rounded-full border-2 border-line border-t-ink" />
              <p className="font-semibold">{transfer.label}</p>
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-2">
              <div className="progress-fill h-full rounded-full bg-sky" style={{ width: `${Math.max(4, Math.min(100, transfer.percent))}%` }} />
            </div>
            <p className="mt-2 text-sm tabular-nums text-muted">{Math.round(transfer.percent)}%</p>
          </div>
        </div>
      )}
      <Toasts />
    </div>
  );
}

function Toasts() {
  const toasts = useStudio((state) => state.toasts);
  const undoImport = useStudio((state) => state.undoImport);
  if (!toasts.length) return null;
  return (
    <div className="z-toast pointer-events-none fixed top-4 right-4 grid w-[min(22rem,calc(100vw-2rem))] gap-2">
      {toasts.map((toast) => (
        <div key={toast.id} className="anim-toast pointer-events-auto flex items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-bg shadow-soft">
          <span>{toast.text}</span>
          {toast.undo && (
            <button type="button" className="shrink-0 font-semibold" onClick={() => undoImport()}>
              Отменить
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function isNewer(remote: string, local: string) {
  const parse = (value: string) => value.split(/[^\d]+/).filter(Boolean).map((part) => Number(part) || 0);
  const left = parse(remote);
  const right = parse(local);
  const count = Math.max(left.length, right.length);
  for (let index = 0; index < count; index += 1) {
    const delta = (left[index] || 0) - (right[index] || 0);
    if (delta > 0) return true;
    if (delta < 0) return false;
  }
  return false;
}
