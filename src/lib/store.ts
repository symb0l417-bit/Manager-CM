import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  APP_META,
  STORAGE_TYPE_ID,
  applyPattern,
  appIdForFile,
  assigneeToken,
  canSeeVault,
  canSeeByGroups,
  cleanTag,
  coverRulesOf,
  detectWorkingFile,
  filePath,
  formatDay,
  matchProject,
  namingVars,
  normalizeVaultPath,
  safeSegment,
  sharedFilesPath,
  sortProjects,
  statusLabel,
  templateFileName,
  uniqueFolder,
  workExtensions,
} from "@/lib/format";
import { getServerUrl, getToken, remoteLogin, removeCover, setServerUrl, setToken, syncChanges, uploadCover, type SyncOp } from "@/lib/remote";
import { can, type AccessKey } from "@/lib/access";
import { connectionLog } from "@/lib/log";
import { seedReadCursors } from "@/lib/chat-read";
import { createSeed } from "@/lib/seed";
import { copyVersion, materializeProject, moveFolder, openInApp, projectFiles, readImageFile, watchMoveProgress, autoProjectCover, chatFolder, deleteChat, duplicateFolder, loadChat, notifyDesktop, removeProjectDir, saveChat } from "@/lib/fs";
import { occursOn, shiftDay, taskDone } from "@/lib/board";
import { fitCover } from "@/lib/media";
import {
  defaultFilters,
  type ChatMessage,
  type ChatRead,
  type BoardItem,
  type BoardReminder,
  type Filters,
  type Modal,
  type Person,
  type Project,
  type ProjectType,
  type Settings,
  type TypeInput,
  type UserInput,
  type VaultInput,
  type ViewId,
} from "@/lib/types";

type Toast = { id: string; text: string; undo?: boolean };

function storageType(folderPattern: string) {
  return {
    id: STORAGE_TYPE_ID,
    name: "Хранилище",
    appId: "vscode" as const,
    templateFile: "",
    tone: "sky" as const,
    folderPattern,
    versioning: false,
    versionPattern: "v{n}",
  };
}

function withStorageType(types: ProjectType[], folderPattern: string) {
  if (types.some((item) => item.id === STORAGE_TYPE_ID)) return types;
  return [...types, storageType(folderPattern)];
}

function withoutWorkingFile(
  project: { workingFile?: string | null; files?: string[] },
  settings: Parameters<typeof workExtensions>[0],
) {
  return !project.workingFile && !detectWorkingFile(project.files ?? [], workExtensions(settings));
}

function mergeRemoteProjects(remote: StudioState["projects"], local: StudioState["projects"]) {
  const previous = new Map(local.map((project) => [project.id, project]));
  return remote.map((project) => {
    const old = previous.get(project.id);
    const remoteCover = project.cover && !project.cover.startsWith("data:") ? project.cover : null;
    const cover = remoteCover || old?.cover || null;
    const next = {
      ...project,
      cover,
      coverSource: cover ? project.coverSource || old?.coverSource || null : null,
    };
    return withoutWorkingFile(next, useStudio.getState().settings) ? { ...next, typeId: STORAGE_TYPE_ID } : next;
  });
}

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("manager-cm", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("kv");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const deskStorage = {
  async getItem(name: string) {
    try {
      const db = await openDb();
      const saved = await new Promise<string | undefined>((resolve, reject) => {
        const request = db.transaction("kv").objectStore("kv").get(name);
        request.onsuccess = () => resolve(request.result as string | undefined);
        request.onerror = () => reject(request.error);
      });
      if (saved) return saved;
    } catch {
      /* indexedDB недоступен */
    }
    return localStorage.getItem(name) || localStorage.getItem("vellum-desk-v1");
  },
  async setItem(name: string, value: string) {
    try {
      localStorage.removeItem("vellum-desk-v1");
    } catch {
      /* старый ключ мог не помещаться */
    }
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const request = db.transaction("kv", "readwrite").objectStore("kv").put(value, name);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    } catch {
      try {
        localStorage.setItem(name, value);
      } catch {
        /* квота кончилась — полный снимок уже в IndexedDB или не влез */
      }
    }
  },
  async removeItem(name: string) {
    localStorage.removeItem(name);
    try {
      const db = await openDb();
      db.transaction("kv", "readwrite").objectStore("kv").delete(name);
    } catch {
      /* ignore */
    }
  },
};

type Data = ReturnType<typeof createSeed>;

export type StudioState = Data & {
  messages: ChatMessage[];
  chatReads: ChatRead[];
  notes: BoardItem[];
  boardLocal: BoardItem[];
  hydrated: boolean;
  sessionUserId: string | null;
  view: ViewId;
  filters: Filters;
  selecting: boolean;
  selectedIds: string[];
  detailId: string | null;
  filesProjectId: string | null;
  modal: Modal | null;
  toasts: Toast[];
  importUndo: string[];
  transfer: { label: string; percent: number } | null;
  serverDown: boolean;
  serverError: string;
  login: (userId: string, password: string) => boolean;
  loginWithName: (login: string, password: string, api?: string) => Promise<boolean>;
  connectServer: (url: string) => Promise<void>;
  logout: () => void;
  setView: (view: ViewId) => void;
  setFilter: <K extends keyof Filters>(key: K, value: Filters[K]) => void;
  clearFilters: () => void;
  openVault: (vaultId: string) => void;
  setSelecting: (on: boolean) => void;
  toggleSelected: (id: string) => void;
  selectMany: (ids: string[]) => void;
  setDetail: (id: string | null) => void;
  openInFiles: (projectId: string) => void;
  setModal: (modal: Modal | null) => void;
  closeTransient: () => void;
  pushToast: (text: string, undo?: boolean) => void;
  undoImport: () => void;
  addBoardItem: (
    day: string,
    kind: BoardItem["kind"],
    scope: BoardItem["scope"],
    text: string,
    groupIds?: string[],
    rule?: {
      unit?: BoardItem["repeat"];
      every?: number;
      weekdays?: number[];
      monthMode?: BoardItem["monthMode"];
      until?: string;
      count?: number;
      time?: string;
      reminders?: { amount: number; unit: "minute" | "hour" | "day" }[];
    },
  ) => void;
  toggleBoardItem: (id: string, day?: string) => void;
  removeBoardItem: (id: string) => void;
  updateBoardItem: (
    id: string,
    day: string,
    kind: BoardItem["kind"],
    scope: BoardItem["scope"],
    text: string,
    groupIds?: string[],
    rule?: BoardRule,
  ) => void;
  toggleTheme: () => void;
  updateSettings: (patch: Partial<Settings>) => void;
  rememberTag: (tag: string) => void;
  setPassword: (userId: string, password: string) => void;
  createProject: (input: {
    name: string;
    typeId: string;
    vaultId: string;
    assigneeIds: string[];
    canvas?: { width: number; height: number; dpi?: number };
    versioning?: boolean;
  }) => void;
  updateProject: (
    id: string,
    patch: Partial<Pick<Project, "name" | "status" | "assigneeIds" | "tags" | "dueAt" | "groupIds" | "typeId">>,
  ) => void;
  patchProjects: (ids: string[], patch: Partial<Pick<Project, "status" | "assigneeIds" | "groupIds">>) => void;
  setCover: (id: string, cover: string | null, source: Project["coverSource"], quiet?: boolean) => void;
  addComment: (id: string, text: string) => void;
  deleteComment: (projectId: string, commentId: string) => void;
  sendMessage: (
    toId: string,
    text: string,
    projectId?: string,
    attachments?: { name: string; mime?: string; size?: number; sourcePath?: string; bytes?: Uint8Array }[],
    replyTo?: string,
  ) => void;
  editMessage: (id: string, text: string) => void;
  deleteMessage: (id: string) => void;
  reactToMessage: (id: string, emoji: string) => void;
  addVersion: (id: string, note: string) => void;
  archiveProjects: (ids: string[]) => void;
  deleteVersion: (projectId: string, versionId: string) => void;
  restoreProjects: (ids: string[]) => void;
  moveProjects: (ids: string[], vaultId: string) => void;
  deleteProjects: (ids: string[], removeFiles?: boolean) => void;
  saveType: (input: TypeInput) => void;
  deleteType: (id: string) => void;
  saveVault: (input: VaultInput) => void;
  importProjects: (
    vaultId: string,
    folders: {
      name: string;
      files: string[];
      images?: string[];
      versions: { label: string; files: string[] }[];
      updatedAt: string;
      title?: string;
      typeId?: string;
      status?: Project["status"];
      groupIds?: string[];
      assigneeIds?: string[];
      workingFile?: string | null;
    }[],
  ) => void;
  deleteVault: (id: string) => void;
  deletedIds: { vaults: string[]; projects: string[] };
  disableVault: (id: string) => void;
  setWorkingFile: (id: string, file: string | null) => void;
  duplicateProject: (id: string) => void;
  toggleMember: (vaultId: string, userId: string) => void;
  setRole: (id: string, role: Person["role"]) => void;
  saveUser: (input: UserInput) => void;
  deleteUser: (id: string) => void;
  resetDemo: () => void;
};

function uid() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function withEvents(project: Project, userId: string, texts: string[]) {
  if (!texts.length) return project.history;
  const at = new Date().toISOString();
  return [...texts.map((text) => ({ id: uid(), at, userId, text })), ...(project.history ?? [])].slice(0, 40);
}

function actorOf(state: StudioState) {
  return state.people.find((person) => person.id === state.sessionUserId) ?? null;
}

function requireAccess(state: StudioState, key: AccessKey) {
  const person = actorOf(state);
  if (!person || !can(person, state.settings.roles, key)) return null;
  return person;
}

const seed = createSeed();
const blankSettings = {
  ...seed.settings,
  appPaths: { photoshop: "", premiere: "", aftereffects: "", blender: "", vscode: "" },
  archivePath: "",
  extraPrograms: [],
  icons: [],
  fileIcons: {},
};

function readLocalBoard(): BoardItem[] {
  try {
    const parsed = JSON.parse(localStorage.getItem("cm-board") || "[]") as BoardItem[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && item.id && item.day && item.text).slice(-400);
  } catch {
    return [];
  }
}

function writeLocalBoard(items: BoardItem[]) {
  localStorage.setItem("cm-board", JSON.stringify(items));
}

type BoardRule = {
  unit?: BoardItem["repeat"];
  every?: number;
  weekdays?: number[];
  monthMode?: BoardItem["monthMode"];
  until?: string;
  count?: number;
  time?: string;
  reminders?: BoardReminder[];
};

function shapeBoard(
  day: string,
  kind: BoardItem["kind"],
  scope: BoardItem["scope"],
  text: string,
  groupIds: string[] | undefined,
  rule: BoardRule | undefined,
) {
  const body = text.trim().slice(0, 280);
  if (!body || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const groups = scope === "team" ? (groupIds ?? []).slice(0, 12) : [];
  const unit: BoardItem["repeat"] = kind === "task" && (rule?.unit === "day" || rule?.unit === "week" || rule?.unit === "month" || rule?.unit === "year") ? rule.unit : "";
  const every = unit ? Math.min(99, Math.max(1, Math.round(rule?.every || 1))) : 1;
  const weekdays = unit === "week"
    ? [...new Set((rule?.weekdays ?? []).map((value) => Number(value)).filter((value) => value >= 0 && value <= 6))].slice(0, 7)
    : [];
  const monthMode: BoardItem["monthMode"] = unit === "month" && rule?.monthMode === "weekday" ? "weekday" : "date";
  const until = unit && rule?.until && /^\d{4}-\d{2}-\d{2}$/.test(rule.until) && rule.until >= day ? rule.until : null;
  const count = unit ? Math.min(999, Math.max(0, Math.round(rule?.count || 0))) : 0;
  const time = kind === "task" && rule?.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(rule.time) ? rule.time : null;
  const reminders = kind === "task"
    ? (rule?.reminders ?? [])
        .map((item) => ({
          amount: Math.min(999, Math.max(1, Math.round(Number(item.amount) || 0))),
          unit: item.unit === "hour" || item.unit === "day" ? item.unit : "minute" as const,
        }))
        .filter((item) => item.amount > 0)
        .slice(0, 8)
    : [];
  return {
    day,
    kind,
    text: body,
    time,
    reminders,
    repeat: unit,
    every,
    weekdays,
    monthMode,
    until,
    count: count || null,
    scope,
    groupIds: groups,
  };
}

export const useStudio = create<StudioState>()(
  persist(
    (set, get) => ({
      people: [],
      vaults: [],
      types: [storageType("{date}_{name}")],
      projects: [],
      messages: [],
      chatReads: [],
      notes: [],
      boardLocal: readLocalBoard(),
      settings: blankSettings,
      deletedIds: { vaults: [], projects: [] },
      hydrated: false,
      sessionUserId: null,
      view: "home",
      filters: defaultFilters,
      selecting: false,
      selectedIds: [],
      detailId: null,
      filesProjectId: null,
      modal: null,
      toasts: [],
      importUndo: [],
      transfer: null,
      serverDown: false,
      serverError: "",

      login: (userId, password) => {
        const person = get().people.find((item) => item.id === userId);
        if (!person || person.password !== password) return false;
        set({
          sessionUserId: person.id,
          view: "home",
          selecting: false,
          selectedIds: [],
          detailId: null,
          modal: null,
          filters: defaultFilters,
        });
        return true;
      },

      loginWithName: async (login, password, api) => {
        if (api !== undefined) setServerUrl(api);
        const name = login.trim();
        if (name) localStorage.setItem("cm-login", name);
        const url = getServerUrl();
        connectionLog(`вход «${name || "без логина"}» на ${url || "без адреса"}`);
        if (!url) {
          get().pushToast("Нужен адрес сервера");
          return false;
        }
        try {
          const result = await remoteLogin(login, password);
          applyServerSnapshot(result.state);
          set({
            sessionUserId: result.user.id,
            serverDown: false,
            serverError: "",
            view: "home",
            selecting: false,
            selectedIds: [],
            detailId: null,
            modal: null,
            filters: defaultFilters,
          });
          connectionLog(`вход «${name}»: пустило, ревизия ${result.state?.revision ?? "?"}, проектов ${result.state?.projects?.length ?? 0}`);
          startChatWatch();
          void refreshChat();
          void flushSync();
          get().pushToast("Подключено к серверу");
          return true;
        } catch (error) {
          const message = error instanceof Error ? error.message : "Сервер недоступен";
          connectionLog(`вход «${name}»: не пустило — ${message}`);
          get().pushToast(message);
          return false;
        }
      },

      connectServer: async (url) => {
        const next = url.trim();
        if (!next) {
          get().pushToast("Нужен адрес сервера");
          return;
        }
        setServerUrl(next);
        connectionLog(`адрес сервера сохранён: ${next}`);
        get().pushToast("Адрес сервера сохранён");
      },

      logout: () => {
        stopChatWatch();
        resetChatSeen();
        setToken("");
        revision = 0;
        synced = { people: [], vaults: [], types: [], projects: [], messages: [], notes: [] };
        syncedSettings = "";
        syncedRoles = "[]";
        syncedGroups = "[]";
        syncedCatalog = "[]";
        syncedPasswords = new Map();
        set({
          sessionUserId: null,
          serverDown: false,
          serverError: "",
          people: [],
          vaults: [],
          projects: [],
          messages: [],
          chatReads: [],
          notes: [],
          types: [storageType(get().settings.folderPattern)],
          deletedIds: { vaults: [], projects: [] },
          detailId: null,
          modal: null,
          selecting: false,
          selectedIds: [],
          filesProjectId: null,
        });
      },

      setView: (view) => set({ view }),
      setFilter: (key, value) => set((state) => ({ filters: { ...state.filters, [key]: value } })),
      clearFilters: () => set({ filters: defaultFilters }),
      openVault: (vaultId) =>
        set((state) => ({
          view: "home",
          filters: {
            ...state.filters,
            vaultId: state.filters.vaultId === vaultId ? "all" : vaultId,
            status: "all",
          },
        })),
      setSelecting: (on) => set({ selecting: on, selectedIds: on ? get().selectedIds : [] }),
      toggleSelected: (id) =>
        set((state) => ({
          selectedIds: state.selectedIds.includes(id)
            ? state.selectedIds.filter((item) => item !== id)
            : [...state.selectedIds, id],
        })),
      selectMany: (ids) => set({ selecting: true, selectedIds: ids }),
      setDetail: (id) => set({ detailId: id }),
      openInFiles: (projectId) => set({ view: "files", filesProjectId: projectId, detailId: null, modal: null }),
      setModal: (modal) => set({ modal }),
      closeTransient: () => {
        const state = get();
        if (state.modal) {
          set({ modal: null });
          return;
        }
        if (state.detailId) {
          set({ detailId: null });
          return;
        }
        if (state.selecting) set({ selecting: false, selectedIds: [] });
      },
      pushToast: (text, undo) => {
        const id = uid();
        set((state) => ({ toasts: [...state.toasts.slice(-2), { id, text, undo }] }));
        const stamp = undo ? get().importUndo.join() : "";
        setTimeout(() => {
          set((state) => ({
            toasts: state.toasts.filter((toast) => toast.id !== id),
            importUndo: undo && state.importUndo.join() === stamp ? [] : state.importUndo,
          }));
        }, undo ? 8000 : 2800);
      },
      undoImport: () => {
        const ids = get().importUndo;
        if (!ids.length) return;
        set((state) => ({
          projects: state.projects.filter((item) => !ids.includes(item.id)),
          deletedIds: {
            vaults: state.deletedIds?.vaults ?? [],
            projects: [...new Set([...(state.deletedIds?.projects ?? []), ...ids])],
          },
          importUndo: [],
          toasts: state.toasts.filter((toast) => !toast.undo),
          detailId: state.detailId && ids.includes(state.detailId) ? null : state.detailId,
        }));
        get().pushToast("Импорт отменён");
      },
      addBoardItem: (day, kind, scope, text, groupIds, rule) => {
        const user = actorOf(get());
        const shaped = shapeBoard(day, kind, scope, text, groupIds, rule);
        if (!user || !shaped) return;
        const item: BoardItem = {
          id: uid(),
          ...shaped,
          done: false,
          doneDays: [],
          userId: user.id,
          createdAt: new Date().toISOString(),
        };
        if (scope === "local") {
          const next = [...get().boardLocal, item].slice(-400);
          writeLocalBoard(next);
          set({ boardLocal: next });
          return;
        }
        if (!can(user, get().settings.roles, "board.team")) {
          get().pushToast("Нет права на командные записи");
          return;
        }
        set({ notes: [...get().notes, { ...item, scope: "team" }] });
      },
      toggleBoardItem: (id, day) => {
        const flip = (item: BoardItem) => {
          if (item.id !== id) return item;
          if (item.repeat && day) {
            const has = (item.doneDays ?? []).includes(day);
            return { ...item, doneDays: has ? (item.doneDays ?? []).filter((entry) => entry !== day) : [...(item.doneDays ?? []), day] };
          }
          return { ...item, done: !item.done };
        };
        const local = get().boardLocal.find((item) => item.id === id);
        if (local) {
          const next = get().boardLocal.map(flip);
          writeLocalBoard(next);
          set({ boardLocal: next });
          return;
        }
        set({ notes: get().notes.map(flip) });
      },
      removeBoardItem: (id) => {
        if (get().boardLocal.some((item) => item.id === id)) {
          const next = get().boardLocal.filter((item) => item.id !== id);
          writeLocalBoard(next);
          set({ boardLocal: next });
          return;
        }
        const user = actorOf(get());
        const note = get().notes.find((item) => item.id === id);
        if (!user || !note) return;
        if (note.userId !== user.id && !can(user, get().settings.roles, "board.moderate")) return;
        set({ notes: get().notes.filter((item) => item.id !== id) });
      },
      updateBoardItem: (id, day, kind, scope, text, groupIds, rule) => {
        const user = actorOf(get());
        const shaped = shapeBoard(day, kind, scope, text, groupIds, rule);
        const local = get().boardLocal.find((item) => item.id === id);
        const team = get().notes.find((item) => item.id === id);
        const prev = local ?? team;
        if (!user || !shaped || !prev) return;
        if (prev.scope === "team" && prev.userId !== user.id && !can(user, get().settings.roles, "board.moderate")) {
          get().pushToast("Эту запись меняет автор");
          return;
        }
        if (scope === "team" && !can(user, get().settings.roles, "board.team") && prev.scope !== "team") {
          get().pushToast("Нет права на командные записи");
          return;
        }
        const next: BoardItem = {
          ...prev,
          ...shaped,
          done: shaped.repeat ? false : prev.done,
          doneDays: shaped.repeat ? prev.doneDays ?? [] : [],
        };
        if (scope === "local") {
          const board = (local ? get().boardLocal.map((item) => (item.id === id ? next : item)) : [...get().boardLocal, next]).slice(-400);
          writeLocalBoard(board);
          set({ boardLocal: board, notes: get().notes.filter((item) => item.id !== id) });
          return;
        }
        const notes = team
          ? get().notes.map((item) => (item.id === id ? { ...next, scope: "team" as const } : item))
          : [...get().notes, { ...next, scope: "team" as const }];
        const board = get().boardLocal.filter((item) => item.id !== id);
        writeLocalBoard(board);
        set({ boardLocal: board, notes });
      },
      toggleTheme: () =>
        set((state) => ({
          settings: {
            ...state.settings,
            theme: state.settings.theme === "dark" ? "light" : "dark",
          },
        })),
      updateSettings: (patch) => {
        const person = actorOf(get());
        if (!person) return;
        const roles = get().settings.roles;
        const allow = (key: AccessKey) => can(person, roles, key);
        const next: Partial<Settings> = {};
        if (patch.theme) next.theme = patch.theme;
        if (patch.accent) next.accent = patch.accent;
        if ("customAccent" in patch) next.customAccent = patch.customAccent;
        if (patch.appPaths) next.appPaths = patch.appPaths;
        if (allow("settings.folders")) {
          if (typeof patch.folderPattern === "string") next.folderPattern = patch.folderPattern;
          if (typeof patch.archivePath === "string") next.archivePath = patch.archivePath;
          if ("filesPath" in patch) next.filesPath = patch.filesPath;
          if ("chatPath" in patch) next.chatPath = patch.chatPath;
          if (typeof patch.openOnCreate === "boolean") next.openOnCreate = patch.openOnCreate;
        }
        if (allow("settings.programs")) {
          if (patch.appEnabled) next.appEnabled = patch.appEnabled;
          if (patch.workExtOrder) next.workExtOrder = patch.workExtOrder;
        }
        if (allow("program.add") && patch.extraPrograms) next.extraPrograms = patch.extraPrograms;
        if (allow("settings.covers") && patch.coverRules) next.coverRules = patch.coverRules;
        if (allow("settings.tags") && patch.tagCatalog) next.tagCatalog = patch.tagCatalog;
        if (allow("settings.icons")) {
          if (patch.icons) next.icons = patch.icons;
          if (patch.fileIcons) next.fileIcons = patch.fileIcons;
        }
        if (allow("settings.canvas")) {
          if (patch.canvasPresets) next.canvasPresets = patch.canvasPresets;
          if (typeof patch.canvasPresetId === "string") next.canvasPresetId = patch.canvasPresetId;
        }
        if (allow("user.edit") && patch.groups) next.groups = patch.groups;
        if (allow("role.edit") && patch.roles) next.roles = patch.roles;
        if (!Object.keys(next).length) {
          get().pushToast("Нет права менять это");
          return;
        }
        set((state) => ({ settings: { ...state.settings, ...next } }));
      },
      rememberTag: (raw) => {
        const clean = cleanTag(raw);
        if (!get().sessionUserId || !clean) return;
        set((state) => {
          const catalog = state.settings.tagCatalog ?? [];
          if (catalog.some((tag) => tag.toLocaleLowerCase("ru") === clean.toLocaleLowerCase("ru"))) return {};
          return { settings: { ...state.settings, tagCatalog: [...catalog, clean] } };
        });
      },
      setPassword: (userId, password) => {
        const me = actorOf(get());
        if (!me) return;
        if (!can(me, get().settings.roles, "user.edit") && me.id !== userId) return;
        const next = password.trim();
        if (next.length < 4) {
          get().pushToast("Пароль короче 4 символов");
          return;
        }
        set((state) => ({
          people: state.people.map((person) =>
            person.id === userId ? { ...person, password: next } : person,
          ),
        }));
        get().pushToast("Пароль обновлён");
      },

      createProject: (input) => {
        const state = get();
        const user = actorOf(state);
        const type = state.types.find((item) => item.id === input.typeId);
        const vault = state.vaults.find((item) => item.id === input.vaultId);
        const name = input.name.trim();
        if (!user || !type || !vault) return;
        if (!can(user, state.settings.roles, "project.create")) {
          get().pushToast("Нет права создавать проекты");
          return;
        }
        if (type.useCanvas === false && !type.templateSource && !type.templateUrl) {
          get().pushToast("У типа нет файла образца");
          return;
        }
        if (!canSeeVault(user, vault, state.settings.roles)) {
          get().pushToast("Нет доступа к этому хранилищу");
          return;
        }
        if (!name) {
          get().pushToast("Нужно название");
          return;
        }
        const folder = uniqueFolder(
          state.projects.filter((item) => item.vaultId === vault.id).map((item) => item.folderName),
          applyPattern(
            type.folderPattern || state.settings.folderPattern,
            namingVars({
              name,
              typeName: type.name,
              assignee: assigneeToken(state.people, input.assigneeIds),
            }),
          ),
        );
        const versioning = input.versioning ?? type.versioning;
        const file = templateFileName(type.templateFile, name);
        const files = projectFiles(name, file, versioning).map((item) => item.relative);
        const now = new Date().toISOString();
        const id = uid();
        const project: Project = {
          id,
          name,
          typeId: type.id,
          vaultId: vault.id,
          folderName: folder,
          status: "draft",
          createdAt: now,
          updatedAt: now,
          assigneeIds: input.assigneeIds,
          cover: null,
          coverSource: null,
          archived: vault.kind === "archive",
          versions: versioning
            ? [{ id: uid(), label: "v01", createdAt: now, note: "Первая версия", files: ["note.txt"] }]
            : [],
          files,
        };
        set((current) => ({
          projects: [project, ...current.projects],
          view: "projects",
          filters: { ...current.filters, vaultId: vault.id, status: "all", query: "" },
          modal: null,
          detailId: id,
        }));
        const canvas = input.canvas;
        const copySample = type.useCanvas === false;
        const templateUrl = type.templateUrl
          ? `${getServerUrl()}${type.templateUrl}${getToken() ? `?token=${encodeURIComponent(getToken())}` : ""}`
          : "";
        void materializeProject({
          root: vault.path,
          folder,
          files: projectFiles(name, file, versioning).map((item) =>
            copySample && item.relative === file
              ? {
                  ...item,
                  content: "",
                  copyFrom: type.templateSource || undefined,
                  downloadUrl: templateUrl || undefined,
                }
              : item,
          ),
          canvas: copySample ? undefined : canvas,
        }).then(async (result) => {
          if (!result.ok) {
            get().pushToast(result.error ?? "Папка не создана");
            return;
          }
          get().pushToast(result.mode === "download" ? "Папка скачана архивом" : "Папка создана");
          if (get().settings.openOnCreate && get().settings.appEnabled?.[type.appId] !== false) {
            const opened = await openInApp(get().settings.appPaths[type.appId], filePath(vault, project, file));
            get().pushToast(opened.ok ? `Открыто в ${type.name}` : opened.error ?? "Не удалось открыть");
          }
        });
      },

      updateProject: (id, patch) => {
        const state = get();
        const user = actorOf(state);
        const project = state.projects.find((item) => item.id === id);
        const vault = state.vaults.find((item) => item.id === project?.vaultId);
        if (!user || !project || !vault || !canSeeVault(user, vault, state.settings.roles)) return;
        const roles = state.settings.roles;
        if (patch.typeId && patch.typeId !== project.typeId && !can(user, roles, "project.type")) return;
        if (patch.groupIds && !can(user, roles, "project.groups")) return;
        const touchesCard = Boolean(
          (patch.status && patch.status !== project.status) ||
            patch.assigneeIds ||
            "dueAt" in patch ||
            (patch.name && patch.name.trim() && patch.name.trim() !== project.name) ||
            patch.tags,
        );
        if (touchesCard && !can(user, roles, "project.edit")) return;
        const texts: string[] = [];
        if (patch.status && patch.status !== project.status) {
          texts.push(`Статус: ${statusLabel(project.status)} → ${statusLabel(patch.status)}`);
        }
        if (patch.assigneeIds && [...patch.assigneeIds].sort().join() !== [...project.assigneeIds].sort().join()) {
          const names = patch.assigneeIds
            .map((personId) => state.people.find((person) => person.id === personId)?.name)
            .filter((name): name is string => Boolean(name));
          texts.push(names.length ? `Исполнители: ${names.join(", ")}` : "Исполнители сняты");
        }
        if ("dueAt" in patch && (patch.dueAt || null) !== (project.dueAt || null)) {
          texts.push(patch.dueAt ? `Срок: ${formatDay(`${patch.dueAt.slice(0, 10)}T12:00:00`)}` : "Срок снят");
        }
        if (patch.groupIds && [...patch.groupIds].sort().join() !== [...(project.groupIds ?? [])].sort().join()) {
          const names = patch.groupIds
            .map((groupId) => state.settings.groups?.find((group) => group.id === groupId)?.name)
            .filter((name): name is string => Boolean(name));
          texts.push(names.length ? `Группы: ${names.join(", ")}` : "Группы сняты");
        }
        if (patch.name && patch.name.trim() && patch.name.trim() !== project.name) {
          texts.push(`Название: ${patch.name.trim()}`);
        }
        if (patch.typeId && patch.typeId !== project.typeId) {
          const nextType = state.types.find((item) => item.id === patch.typeId);
          if (!nextType) return;
          const prevType = state.types.find((item) => item.id === project.typeId);
          texts.push(`Тип: ${prevType?.name ?? "—"} → ${nextType.name}`);
        }
        set((current) => ({
          projects: current.projects.map((item) =>
            item.id === id
              ? {
                  ...item,
                  ...patch,
                  name: patch.name?.trim() || item.name,
                  dueAt: "dueAt" in patch ? patch.dueAt || null : item.dueAt,
                  history: withEvents(item, user.id, texts),
                  updatedAt: new Date().toISOString(),
                }
              : item,
          ),
        }));
      },

      patchProjects: (ids, patch) => {
        const user = actorOf(get());
        if (!user || ids.length === 0) return;
        const roles = get().settings.roles;
        const wantEdit = Boolean(patch.status || patch.assigneeIds);
        const wantGroups = Boolean(patch.groupIds?.length);
        if (wantEdit && !can(user, roles, "project.edit")) return;
        if (wantGroups && !can(user, roles, "project.groups")) return;
        if (!wantEdit && !wantGroups) return;
        const allow = new Set(ids);
        const names = patch.assigneeIds
          ?.map((personId) => get().people.find((person) => person.id === personId)?.name)
          .filter((name): name is string => Boolean(name));
        const addGroups = patch.groupIds ?? [];
        const groupNames = addGroups
          .map((groupId) => get().settings.groups?.find((group) => group.id === groupId)?.name)
          .filter((name): name is string => Boolean(name));
        set((current) => ({
          projects: current.projects.map((item) => {
            if (!allow.has(item.id)) return item;
            const vault = current.vaults.find((entry) => entry.id === item.vaultId);
            if (!vault || !canSeeVault(user, vault, current.settings.roles)) return item;
            const texts: string[] = [];
            if (patch.status && patch.status !== item.status) {
              texts.push(`Статус: ${statusLabel(item.status)} → ${statusLabel(patch.status)}`);
            }
            if (patch.assigneeIds && [...patch.assigneeIds].sort().join() !== [...item.assigneeIds].sort().join()) {
              texts.push(names && names.length ? `Исполнители: ${names.join(", ")}` : "Исполнители сняты");
            }
            const nextGroups = addGroups.length
              ? [...new Set([...(item.groupIds ?? []), ...addGroups])].slice(0, 12)
              : item.groupIds;
            const groupsChanged =
              addGroups.length > 0 &&
              [...(nextGroups ?? [])].sort().join() !== [...(item.groupIds ?? [])].sort().join();
            if (groupsChanged) texts.push(groupNames.length ? `Группы: ${groupNames.join(", ")}` : "Группа");
            if (!texts.length) return item;
            return {
              ...item,
              ...patch,
              groupIds: addGroups.length ? nextGroups : item.groupIds,
              history: withEvents(item, user.id, texts),
              updatedAt: new Date().toISOString(),
            };
          }),
        }));
      },

      setCover: (id, cover, source, quiet) => {
        if (!requireAccess(get(), "project.cover")) return;
        void (async () => {
          let stored = cover;
          try {
            if (!cover) {
              if (getServerUrl()) await removeCover(id).catch(() => undefined);
              stored = null;
            } else if (cover.startsWith("data:")) {
              const fitted = await fitCover(cover);
              stored = fitted;
              if (getServerUrl()) {
                const uploaded = await uploadCover(id, fitted).catch(() => null);
                if (uploaded) stored = uploaded;
                else if (!quiet) get().pushToast("Сервер не принял обложку, сохранена локально");
              }
            }
          } catch (error) {
            get().pushToast(error instanceof Error ? error.message : "Обложка не сохранилась");
            return;
          }
          set((state) => ({
            projects: state.projects.map((item) =>
              item.id === id
                ? { ...item, cover: stored, coverSource: stored ? source : null, updatedAt: new Date().toISOString() }
                : item,
            ),
            modal: quiet ? state.modal : null,
          }));
          if (quiet) return;
          if (!stored) get().pushToast("Обложка удалена");
          else if (source === "auto") get().pushToast("Кадр сохранён как обложка");
          else get().pushToast("Обложка обновлена");
        })();
      },

      addComment: (id, text) => {
        const body = text.trim();
        const user = actorOf(get());
        if (!user || !body || !can(user, get().settings.roles, "comment.write")) return;
        const comment = { id: uid(), userId: user.id, text: body, createdAt: new Date().toISOString() };
        set((state) => ({
          projects: state.projects.map((project) =>
            project.id === id ? { ...project, comments: [...(project.comments ?? []), comment], updatedAt: comment.createdAt } : project,
          ),
        }));
      },

      deleteComment: (projectId, commentId) => {
        const state = get();
        const user = actorOf(state);
        if (!user) return;
        const project = state.projects.find((item) => item.id === projectId);
        const comment = project?.comments?.find((item) => item.id === commentId);
        if (!comment) return;
        if (comment.userId !== user.id && !can(user, state.settings.roles, "comment.delete")) return;
        set((current) => ({
          projects: current.projects.map((item) =>
            item.id === projectId
              ? { ...item, comments: (item.comments ?? []).filter((entry) => entry.id !== commentId) }
              : item,
          ),
        }));
      },

      sendMessage: (toId, text, projectId, attachments, replyTo) => {
        const state = get();
        const user = actorOf(state);
        const body = text.trim();
        const files = attachments ?? [];
        const root = sharedFilesPath(state.settings);
        if (!root) {
          get().pushToast("Папка чата не задана");
          return;
        }
        if (!user || !toId || toId === user.id || (!body && !projectId && files.length === 0)) return;
        if (!can(user, state.settings.roles, "chat.send")) {
          get().pushToast("Нет права писать в чат");
          return;
        }
        const peer = state.people.find((person) => person.id === toId);
        if (!peer) return;
        const message: ChatMessage = {
          id: uid(),
          fromId: user.id,
          toId,
          text: body,
          projectId: projectId || null,
          createdAt: new Date().toISOString(),
          replyTo: replyTo || null,
          attachments: [],
        };
        void enqueueChat(async () => {
          const saved = await saveChat({
            root,
            folder: chatFolder(user.name, peer.name),
            message,
            files: files.map((file) => ({
              name: file.name,
              mime: file.mime,
              sourcePath: file.sourcePath,
              bytes: file.bytes,
            })),
          });
          if (!saved.ok || !saved.message) {
            get().pushToast(saved.error ?? "Не удалось записать сообщение");
            return;
          }
          chatFromDisk = true;
          applyingRemote = true;
          useStudio.setState((current) => ({ messages: upsertMessage(current.messages, saved.message as ChatMessage) }));
          applyingRemote = false;
        });
      },

      editMessage: (id, text) => {
        const state = get();
        const user = actorOf(state);
        const body = text.trim();
        const message = state.messages.find((item) => item.id === id);
        const root = sharedFilesPath(state.settings);
        if (!user || !message || !body || !root) return;
        if (message.fromId !== user.id && !can(user, state.settings.roles, "chat.moderate")) return;
        const peer = state.people.find((person) => person.id === message.toId);
        const author = state.people.find((person) => person.id === message.fromId);
        if (!peer || !author) return;
        const next = { ...message, text: body, editedAt: new Date().toISOString() };
        void enqueueChat(async () => {
          const saved = await saveChat({ root, folder: chatFolder(author.name, peer.name), message: next });
          if (!saved.ok || !saved.message) {
            get().pushToast(saved.error ?? "Не удалось изменить сообщение");
            return;
          }
          chatFromDisk = true;
          applyingRemote = true;
          useStudio.setState((current) => ({ messages: upsertMessage(current.messages, saved.message as ChatMessage) }));
          applyingRemote = false;
        });
      },

      deleteMessage: (id) => {
        const state = get();
        const user = actorOf(state);
        const message = state.messages.find((item) => item.id === id);
        const root = sharedFilesPath(state.settings);
        if (!user || !message || !root) return;
        if (message.fromId !== user.id && !can(user, state.settings.roles, "chat.moderate")) return;
        const peer = state.people.find((person) => person.id === message.toId);
        const author = state.people.find((person) => person.id === message.fromId);
        if (!peer || !author) return;
        void enqueueChat(async () => {
          const saved = await deleteChat({ root, folder: chatFolder(author.name, peer.name), id });
          if (!saved.ok) {
            get().pushToast(saved.error ?? "Не удалось удалить сообщение");
            return;
          }
          chatFromDisk = true;
          applyingRemote = true;
          useStudio.setState((current) => ({ messages: current.messages.filter((item) => item.id !== id) }));
          applyingRemote = false;
        });
      },

      reactToMessage: (id, emoji) => {
        const state = get();
        const user = actorOf(state);
        const message = state.messages.find((item) => item.id === id);
        const root = sharedFilesPath(state.settings);
        const mark = emoji.trim();
        if (!user || !message || !root || !mark) return;
        if (!can(user, state.settings.roles, "chat.send")) return;
        const author = state.people.find((person) => person.id === message.fromId);
        const other = state.people.find((person) => person.id === message.toId);
        if (!author || !other) return;
        const reactions = message.reactions ?? [];
        const exists = reactions.some((item) => item.emoji === mark && item.userId === user.id);
        const next = {
          ...message,
          reactions: exists
            ? reactions.filter((item) => !(item.emoji === mark && item.userId === user.id))
            : [...reactions, { emoji: mark, userId: user.id }],
        };
        void enqueueChat(async () => {
          const saved = await saveChat({ root, folder: chatFolder(author.name, other.name), message: next });
          if (!saved.ok || !saved.message) {
            get().pushToast(saved.error ?? "Не удалось поставить реакцию");
            return;
          }
          chatFromDisk = true;
          applyingRemote = true;
          useStudio.setState((current) => ({ messages: upsertMessage(current.messages, saved.message as ChatMessage) }));
          applyingRemote = false;
        });
      },

      addVersion: (id, note) => {
        const state = get();
        const project = state.projects.find((item) => item.id === id);
        const type = state.types.find((item) => item.id === project?.typeId);
        if (!project || !type) return;
        if (!can(actorOf(state), state.settings.roles, "project.version")) return;
        if (!type.versioning) {
          get().pushToast("Версии для этого типа выключены");
          return;
        }
        const nn = String(project.versions.length + 1).padStart(2, "0");
        const label = applyPattern(
          type.versionPattern || "v{nn}",
          namingVars({
            name: project.name,
            typeName: type.name,
            assignee: assigneeToken(state.people, project.assigneeIds),
            nn,
          }),
        );
        const files = project.files.filter((file) => !file.startsWith("versions"));
        const createdAt = new Date().toISOString();
        const vault = state.vaults.find((item) => item.id === project.vaultId);
        void copyVersion({
          root: vault?.path ?? "",
          folder: project.folderName,
          label,
          files,
        }).then((result) => {
          if (!result.ok) {
            get().pushToast(result.error ?? "Не удалось скопировать файл");
            return;
          }
          const copied = result.files ?? files.map((file) => `${label}\\${file.split(/[\\/]/).pop()}`);
          set((current) => ({
            projects: current.projects.map((item) =>
              item.id === id
                ? {
                    ...item,
                    updatedAt: createdAt,
                    versions: [
                      { id: uid(), label, createdAt, note: note.trim(), files: copied },
                      ...item.versions,
                    ],
                  }
                : item,
            ),
          }));
          get().pushToast(`Версия ${label}: исходный файл скопирован`);
        });
      },

      archiveProjects: (ids) => {
        const state = get();
        const user = actorOf(state);
        if (!user || !can(user, state.settings.roles, "project.archive")) {
          get().pushToast("Нет права архивировать");
          return;
        }
        const archivePath = state.settings.archivePath?.trim();
        if (!archivePath) {
          get().pushToast("Сначала выберите папку архива в Настройки → Папки");
          get().setView("settings");
          return;
        }
        void (async () => {
          let done = 0;
          for (const id of ids) {
            const project = get().projects.find((item) => item.id === id);
            const vault = get().vaults.find((item) => item.id === project?.vaultId);
            if (!project || !vault) continue;
            const moved = await moveFolder({ root: vault.path, folder: project.folderName, archive: archivePath });
            if (!moved.ok) {
              get().pushToast(moved.error ?? "Не удалось перенести в архив");
              continue;
            }
            set((current) => {
              const archiveVault =
                current.vaults.find((item) => item.path.replaceAll("/", "\\") === archivePath.replaceAll("/", "\\")) ??
                {
                  id: uid(),
                  name: "Архив",
                  path: archivePath,
                  kind: "archive" as const,
                  tone: "lilac" as const,
                  memberIds: current.people.map((person) => person.id),
                };
              return {
                vaults: current.vaults.some((item) => item.id === archiveVault.id)
                  ? current.vaults
                  : [...current.vaults, archiveVault],
                projects: current.projects.map((item) =>
                  item.id === id
                    ? {
                        ...item,
                        archived: true,
                        vaultId: archiveVault.id,
                        homeVaultId: vault.kind === "archive" ? item.homeVaultId : item.vaultId,
                        updatedAt: new Date().toISOString(),
                      }
                    : item,
                ),
                selectedIds: [],
                selecting: false,
              };
            });
            done += 1;
          }
          get().pushToast(done ? "Проекты перенесены в архив" : "Ничего не перенесено");
        })();
      },

      deleteVersion: (projectId, versionId) => {
        if (!requireAccess(get(), "project.version")) return;
        set((state) => ({
          projects: state.projects.map((project) =>
            project.id === projectId
              ? { ...project, versions: project.versions.filter((version) => version.id !== versionId) }
              : project,
          ),
        }));
        get().pushToast("Версия удалена");
      },

      restoreProjects: (ids) => {
        const state = get();
        const user = actorOf(state);
        if (!user || !can(user, state.settings.roles, "project.archive")) {
          get().pushToast("Нет права архивировать");
          return;
        }
        void (async () => {
          let done = 0;
          for (const id of ids) {
            const project = get().projects.find((item) => item.id === id);
            if (!project) continue;
            const from = get().vaults.find((item) => item.id === project.vaultId);
            const dest =
              get().vaults.find((item) => item.id === project.homeVaultId && item.kind !== "archive" && !item.disabled) ??
              get().vaults.find((item) => item.kind === "shared" && canSeeVault(user, item, get().settings.roles) && !item.disabled) ??
              get().vaults.find((item) => item.kind !== "archive" && canSeeVault(user, item, get().settings.roles) && !item.disabled);
            if (!dest) {
              get().pushToast("Нет хранилища, куда вернуть проект");
              continue;
            }
            const same =
              from &&
              from.path.replaceAll("/", "\\").replace(/\\+$/, "") === dest.path.replaceAll("/", "\\").replace(/\\+$/, "");
            if (from && !same) {
              const moved = await moveFolder({ root: from.path, folder: project.folderName, archive: dest.path });
              if (!moved.ok) {
                get().pushToast(moved.error ?? "Не удалось вырезать папку из архива");
                continue;
              }
            }
            const now = new Date().toISOString();
            set((current) => ({
              projects: current.projects.map((item) =>
                item.id === id
                  ? { ...item, archived: false, vaultId: dest.id, homeVaultId: undefined, updatedAt: now }
                  : item,
              ),
              selectedIds: [],
              selecting: false,
            }));
            done += 1;
          }
          get().pushToast(done ? "Проекты возвращены из архива" : "Ничего не возвращено");
        })();
      },

      moveProjects: (ids, vaultId) => {
        const state = get();
        const user = actorOf(state);
        const vault = state.vaults.find((item) => item.id === vaultId);
        if (!user || !vault || !canSeeVault(user, vault, state.settings.roles) || !can(user, state.settings.roles, "project.move")) {
          get().pushToast("Нет права переносить проекты");
          return;
        }
        void (async () => {
          const stop = watchMoveProgress((data) => {
            useStudio.setState({ transfer: { label: data.label, percent: data.percent } });
          });
          useStudio.setState({ transfer: { label: "Перенос", percent: 0 } });
          let done = 0;
          try {
          for (const id of ids) {
            const project = get().projects.find((item) => item.id === id);
            if (!project) continue;
            const from = get().vaults.find((item) => item.id === project.vaultId);
            const same =
              from &&
              from.path.replaceAll("/", "\\").replace(/\\+$/, "") === vault.path.replaceAll("/", "\\").replace(/\\+$/, "");
            if (from && from.id !== vault.id && !same) {
              const moved = await moveFolder({ root: from.path, folder: project.folderName, archive: vault.path });
              if (!moved.ok) {
                get().pushToast(moved.error ?? "Не удалось перенести папку");
                continue;
              }
            }
            const now = new Date().toISOString();
            set((current) => ({
              projects: current.projects.map((item) =>
                item.id === id
                  ? {
                      ...item,
                      vaultId,
                      archived: vault.kind === "archive",
                      homeVaultId: vault.kind === "archive" ? item.homeVaultId ?? from?.id : undefined,
                      updatedAt: now,
                    }
                  : item,
              ),
              modal: null,
              selectedIds: [],
              selecting: false,
            }));
            done += 1;
          }
          get().pushToast(
            done ? (vault.kind === "archive" ? "Перенесено в архив" : "Проекты перемещены") : "Ничего не перенесено",
          );
          } finally {
            stop();
            useStudio.setState({ transfer: null });
          }
        })();
      },

      deleteProjects: (ids, removeFiles) => {
        const state = get();
        const user = actorOf(state);
        if (!user || !can(user, state.settings.roles, "project.delete")) {
          get().pushToast("Нет права удалять проекты");
          return;
        }
        const doomed = state.projects.filter((item) => ids.includes(item.id));
        set((current) => ({
          projects: current.projects.filter((item) => !ids.includes(item.id)),
          deletedIds: {
            vaults: current.deletedIds?.vaults ?? [],
            projects: [...new Set([...(current.deletedIds?.projects ?? []), ...ids])],
          },
          selectedIds: [],
          selecting: false,
          modal: null,
          detailId: current.detailId && ids.includes(current.detailId) ? null : current.detailId,
        }));
        get().pushToast(ids.length > 1 ? "Проекты удалены" : "Проект удалён");
        if (!removeFiles) return;
        void (async () => {
          for (const project of doomed) {
            const vault = state.vaults.find((item) => item.id === project.vaultId);
            if (!vault?.path || !project.folderName) continue;
            const removed = await removeProjectDir(vault.path, project.folderName);
            if (!removed.ok) get().pushToast(removed.error ?? "Папка проекта не удалилась");
          }
        })();
      },

      saveType: (input) => {
        if (!requireAccess(get(), "type.edit")) {
          get().pushToast("Нет права менять типы");
          return;
        }
        const name = input.name.trim();
        if (!name) {
          get().pushToast("Нужно название типа");
          return;
        }
        if (input.id === STORAGE_TYPE_ID) {
          get().pushToast("Категорию «Хранилище» нельзя изменить");
          return;
        }
        const templateFile = safeSegment(input.templateFile || "template");
        const folderPattern = input.folderPattern.trim() || "{date}_{name}";
        const versionPattern = input.versionPattern.trim() || "v{nn}";
        set((state) => {
          if (input.id && state.types.some((item) => item.id === input.id)) {
            return {
              types: state.types.map((item) =>
                item.id === input.id
                  ? {
                      ...item,
                      ...input,
                      name,
                      templateFile,
                      folderPattern,
                      versionPattern,
                      useCanvas: input.useCanvas,
                      templateSource: input.templateSource,
                      templateUrl: input.templateUrl,
                    }
                  : item,
              ),
              modal: null,
            };
          }
          return {
            types: [
              ...state.types,
              {
                id: input.id || uid(),
                name,
                appId: input.appId,
                iconId: input.iconId,
                templateFile,
                tone: input.tone,
                folderPattern,
                versioning: input.versioning,
                versionPattern,
                useCanvas: input.useCanvas,
                templateSource: input.templateSource,
                templateUrl: input.templateUrl,
              },
            ],
            modal: null,
          };
        });
        get().pushToast("Тип сохранён");
      },

      deleteType: (id) => {
        if (!requireAccess(get(), "type.edit")) return;
        if (id === STORAGE_TYPE_ID) {
          get().pushToast("Категорию «Хранилище» нельзя удалить");
          return;
        }
        if (get().projects.some((item) => item.typeId === id)) {
          get().pushToast("Сначала уберите проекты этого типа");
          return;
        }
        set((state) => ({
          types: state.types.filter((item) => item.id !== id),
          modal: null,
        }));
      },

      saveVault: (input) => {
        if (!requireAccess(get(), "vault.edit")) {
          get().pushToast("Нет права менять хранилища");
          return;
        }
        let path = "";
        try {
          path = normalizeVaultPath(input.path);
        } catch (error) {
          get().pushToast(error instanceof Error ? error.message : "Некорректный путь");
          return;
        }
        const name = input.name.trim();
        if (!name) {
          get().pushToast("Нужно название");
          return;
        }
        if (get().vaults.some((item) => item.path === path && item.id !== input.id)) {
          get().pushToast("Такая папка уже подключена");
          return;
        }
        const memberIds = input.memberIds.filter((id) => get().people.some((person) => person.id === id));
        set((state) => {
          if (input.id && state.vaults.some((item) => item.id === input.id)) {
            return {
              vaults: state.vaults.map((item) =>
                item.id === input.id ? { ...item, name, path, kind: input.kind, tone: input.tone, memberIds } : item,
              ),
              modal: null,
            };
          }
          return {
            vaults: [
              ...state.vaults,
              { id: uid(), name, path, kind: input.kind, tone: input.tone, memberIds },
            ],
            modal: null,
          };
        });
        get().pushToast("Хранилище сохранено");
      },

      importProjects: (vaultId, folders) => {
        const state = get();
        const user = actorOf(state);
        const vault = state.vaults.find((item) => item.id === vaultId);
        if (!user || !vault || !canSeeVault(user, vault, state.settings.roles)) return;
        const existing = new Set(
          state.projects.filter((item) => item.vaultId === vaultId).map((item) => item.folderName),
        );
        const types = [...state.types];
        const ensureType = (appId: keyof typeof APP_META) => {
          const found = types.find((item) => item.appId === appId);
          if (found) return found;
          const meta = APP_META[appId];
          const createdType = {
            id: uid(),
            name: meta.label,
            appId,
            templateFile: `project${meta.ext}`,
            tone: "sky" as const,
            folderPattern: state.settings.folderPattern,
            versioning: true,
            versionPattern: "v{n}",
          };
          types.push(createdType);
          return createdType;
        };
        const created: Project[] = [];
        let skipped = 0;
        const knownGroups = new Set((state.settings.groups ?? []).map((group) => group.id));
        const knownPeople = new Set(state.people.map((person) => person.id));
        for (const folder of folders) {
          if (existing.has(folder.name)) {
            skipped += 1;
            continue;
          }
          const extensions = workExtensions(state.settings);
          const main = folder.workingFile === undefined ? detectWorkingFile(folder.files, extensions) : folder.workingFile || null;
          const matched = main ? appIdForFile(main) : undefined;
          if (!matched && !folder.typeId && !types.some((item) => item.id === STORAGE_TYPE_ID)) {
            types.push(storageType(state.settings.folderPattern));
          }
          const chosen = folder.typeId ? types.find((item) => item.id === folder.typeId) : undefined;
          const type = chosen
            ? chosen
            : matched
              ? ensureType(matched)
              : types.find((item) => item.id === STORAGE_TYPE_ID) ?? storageType(state.settings.folderPattern);
          const versions = [...folder.versions].reverse().map((version) => ({
            id: uid(),
            label: version.label,
            createdAt: folder.updatedAt,
            note: "Импортировано",
            files: version.files,
          }));
          const status = folder.status === "draft" || folder.status === "review" || folder.status === "done" || folder.status === "progress" ? folder.status : "progress";
          created.push({
            id: uid(),
            name: (folder.title || folder.name.replace(/_/g, " ")).trim() || folder.name,
            typeId: type.id,
            vaultId,
            folderName: folder.name,
            status,
            createdAt: folder.updatedAt,
            updatedAt: folder.updatedAt,
            assigneeIds: (folder.assigneeIds ?? []).filter((id) => knownPeople.has(id)).slice(0, 12),
            groupIds: (folder.groupIds ?? []).filter((id) => knownGroups.has(id)).slice(0, 12),
            cover: null,
            coverSource: null,
            archived: vault.kind === "archive",
            versions,
            files: folder.files.length ? folder.files : [main ?? "file.txt"],
            workingFile: main,
          });
        }
        if (created.length === 0) {
          get().pushToast(skipped ? "Эти папки уже импортированы" : "Новых папок не найдено");
          return;
        }
        const ids = created.map((item) => item.id);
        const bare = created.filter((item) => !item.workingFile).length;
        set((current) => ({
          types,
          projects: [...created, ...current.projects],
          importUndo: ids,
          modal: null,
          view: "home",
          filters: { ...current.filters, vaultId, status: "all" },
        }));
        get().pushToast(bare ? `Импортировано ${created.length}, без файла ${bare}` : `Импортировано ${created.length}`, true);
        void (async () => {
          for (const project of created) {
            const home = get().vaults.find((item) => item.id === project.vaultId);
            if (!home) continue;
            if (!get().projects.some((item) => item.id === project.id)) continue;
            const rules = coverRulesOf(get().settings.coverRules);
            const appId = get().types.find((item) => item.id === project.typeId)?.appId ?? "";
            const shot = await Promise.race([
              autoProjectCover(home.path, project.folderName, project.workingFile || "", appId, rules),
              new Promise<{ ok: false; error: string }>((resolve) => setTimeout(() => resolve({ ok: false, error: "timeout" }), 20000)),
            ]);
            if (shot.ok && shot.dataUrl && get().projects.some((item) => item.id === project.id)) {
              get().setCover(project.id, shot.dataUrl, "auto", true);
              continue;
            }
            const source = folders.find((folder) => folder.name === project.folderName);
            const image = source?.images?.[0];
            if (!image) continue;
            const read = await readImageFile(filePath(home, project, image));
            if (read.ok && read.dataUrl && get().projects.some((item) => item.id === project.id)) get().setCover(project.id, read.dataUrl, "auto", true);
          }
        })();
      },

      deleteVault: (id) => {
        if (!requireAccess(get(), "vault.delete")) return;
        set((state) => {
          const projectIds = state.projects.filter((item) => item.vaultId === id).map((item) => item.id);
          return {
            vaults: state.vaults.filter((item) => item.id !== id),
            projects: state.projects.filter((item) => item.vaultId !== id),
            deletedIds: {
              vaults: [...new Set([...(state.deletedIds?.vaults ?? []), id])],
              projects: [...new Set([...(state.deletedIds?.projects ?? []), ...projectIds])],
            },
            modal: null,
            filters: state.filters.vaultId === id ? { ...state.filters, vaultId: "all" } : state.filters,
          };
        });
        get().pushToast("Хранилище удалено");
        void flushSync();
      },

      disableVault: (id) => {
        if (!requireAccess(get(), "vault.edit")) return;
        set((state) => ({
          vaults: state.vaults.map((vault) =>
            vault.id === id ? { ...vault, disabled: !vault.disabled } : vault,
          ),
          filters: state.filters.vaultId === id ? { ...state.filters, vaultId: "all" } : state.filters,
        }));
        const next = get().vaults.find((vault) => vault.id === id);
        get().pushToast(next?.disabled ? "Хранилище отключено" : "Хранилище включено");
      },

      setWorkingFile: (id, file) => {
        if (!requireAccess(get(), "project.working")) {
          get().pushToast("Нет права менять рабочий файл");
          return;
        }
        const user = actorOf(get());
        set((state) => {
          const types = withStorageType(state.types, state.settings.folderPattern);
          return {
            types,
            projects: state.projects.map((project) => {
              if (project.id !== id) return project;
              const nextFile = file;
              const appId = nextFile ? appIdForFile(nextFile) : undefined;
              const typeId = appId
                ? types.find((item) => item.appId === appId && item.id !== STORAGE_TYPE_ID)?.id ?? project.typeId
                : project.typeId;
              const changed = (project.workingFile ?? null) !== (nextFile ?? null);
              const label = nextFile ? nextFile.split(/[\\/]/).pop() || nextFile : "";
              return {
                ...project,
                workingFile: nextFile,
                typeId,
                history: changed && user ? withEvents(project, user.id, [label ? `Рабочий файл: ${label}` : "Рабочий файл снят"]) : project.history,
                updatedAt: new Date().toISOString(),
              };
            }),
            modal: null,
          };
        });
        get().pushToast(file ? "Рабочий файл выбран" : "Рабочий файл снят");
      },

      duplicateProject: (id) => {
        const state = get();
        const user = actorOf(state);
        const source = state.projects.find((item) => item.id === id);
        const vault = state.vaults.find((item) => item.id === source?.vaultId);
        if (!user || !source || !vault) return;
        if (!can(user, state.settings.roles, "project.duplicate")) {
          get().pushToast("Нет права создавать проекты");
          return;
        }
        const taken = new Set(state.projects.map((item) => item.name));
        let name = `${source.name} копия`;
        let index = 2;
        while (taken.has(name)) {
          name = `${source.name} копия ${index}`;
          index += 1;
        }
        const folder = uniqueFolder(
          state.projects.filter((item) => item.vaultId === vault.id).map((item) => item.folderName),
          `${source.folderName}-copy`,
        );
        const now = new Date().toISOString();
        const project: Project = {
          ...source,
          id: uid(),
          name,
          folderName: folder,
          createdAt: now,
          updatedAt: now,
          cover: source.cover?.startsWith("data:") ? null : source.cover,
          openedBy: null,
          comments: [],
          versions: source.versions.map((version) => ({ ...version, id: uid() })),
          history: [{ id: uid(), at: now, userId: user.id, text: `Копия «${source.name}»` }],
        };
        get().pushToast("Копирую папку…");
        void duplicateFolder(vault.path, source.folderName, folder).then((result) => {
          if (!result.ok) {
            get().pushToast(result.error ?? "Не удалось скопировать папку");
            return;
          }
          set((current) => ({ projects: [project, ...current.projects], detailId: project.id }));
          get().pushToast("Проект скопирован");
        });
      },

      toggleMember: (vaultId, userId) => {
        if (!requireAccess(get(), "vault.edit")) return;
        set((state) => ({
          vaults: state.vaults.map((vault) => {
            if (vault.id !== vaultId) return vault;
            const has = vault.memberIds.includes(userId);
            return {
              ...vault,
              memberIds: has
                ? vault.memberIds.filter((id) => id !== userId)
                : [...vault.memberIds, userId],
            };
          }),
        }));
      },

      setRole: (id, role) => {
        const state = get();
        if (!requireAccess(state, "user.edit")) return;
        const target = state.people.find((person) => person.id === id);
        if (!target) return;
        if (target.role === "admin" && role !== "admin") {
          const admins = state.people.filter((person) => person.role === "admin").length;
          if (admins <= 1) {
            get().pushToast("Нужен хотя бы один администратор");
            return;
          }
        }
        set((current) => ({
          people: current.people.map((person) => (person.id === id ? { ...person, role } : person)),
        }));
      },

      saveUser: (input) => {
        if (!requireAccess(get(), "user.edit")) {
          get().pushToast("Нет права менять людей");
          return;
        }
        const name = input.name.trim();
        const email = input.email.trim().toLowerCase();
        const title = input.title.trim() || "Участник";
        if (!name) {
          get().pushToast("Нужно имя");
          return;
        }
        if (!email) {
          get().pushToast("Нужен логин");
          return;
        }
        const existing = input.id ? get().people.find((person) => person.id === input.id) : undefined;
        if (get().people.some((person) => person.email === email && person.id !== input.id)) {
          get().pushToast("Такой логин уже есть");
          return;
        }
        const password = (input.password ?? "").trim();
        if (!existing && password.length < 4) {
          get().pushToast("Пароль короче 4 символов");
          return;
        }
        if (existing?.role === "admin" && input.role !== "admin") {
          const admins = get().people.filter((person) => person.role === "admin").length;
          if (admins <= 1) {
            get().pushToast("Нужен хотя бы один администратор");
            return;
          }
        }
        const id = existing?.id ?? uid();
        const person: Person = {
          id,
          name,
          email,
          title,
          role: input.role,
          tone: input.tone,
          password: password || existing?.password || "admin",
        };
        set((state) => ({
          people: existing
            ? state.people.map((item) => (item.id === id ? person : item))
            : [...state.people, person],
          vaults: state.vaults.map((vault) => {
            const should = input.vaultIds.includes(vault.id);
            const has = vault.memberIds.includes(id);
            if (should && !has) return { ...vault, memberIds: [...vault.memberIds, id] };
            if (!should && has) return { ...vault, memberIds: vault.memberIds.filter((item) => item !== id) };
            return vault;
          }),
          modal: null,
        }));
        get().pushToast(existing ? "Профиль обновлён" : "Человек добавлен");
      },

      deleteUser: (id) => {
        const state = get();
        const me = requireAccess(state, "user.edit");
        if (!me) return;
        if (me.id === id) {
          get().pushToast("Нельзя удалить себя");
          return;
        }
        const target = state.people.find((person) => person.id === id);
        if (!target) return;
        if (target.role === "admin" && state.people.filter((person) => person.role === "admin").length <= 1) {
          get().pushToast("Нужен хотя бы один администратор");
          return;
        }
        set((current) => ({
          people: current.people.filter((person) => person.id !== id),
          vaults: current.vaults.map((vault) => ({
            ...vault,
            memberIds: vault.memberIds.filter((item) => item !== id),
          })),
          projects: current.projects.map((project) => ({
            ...project,
            assigneeIds: project.assigneeIds.filter((item) => item !== id),
          })),
          filters:
            current.filters.assigneeId === id
              ? { ...current.filters, assigneeId: "all" }
              : current.filters,
          modal: null,
        }));
        get().pushToast("Человек удалён из студии");
      },

      resetDemo: () => {
        get().pushToast("Демо отключено: проекты и хранилища только на сервере");
      },
    }),
    {
      name: "manager-cm",
      storage: createJSONStorage(() => deskStorage),
      skipHydration: true,
      partialize: (state) => ({
        schemaVersion: 2,
        localSettings: {
          theme: state.settings.theme,
          accent: state.settings.accent,
          customAccent: state.settings.customAccent,
          appPaths: state.settings.appPaths,
          archivePath: state.settings.archivePath,
        },
      }),
      merge: (persisted, current) => {
        const saved = persisted as {
          schemaVersion?: number;
          settings?: StudioState["settings"];
          localSettings?: Partial<StudioState["settings"]>;
        };
        const source = saved?.schemaVersion === 2 ? saved.localSettings : saved?.schemaVersion === 1 ? saved.settings : undefined;
        if (!source) return { ...current, sessionUserId: null };
        return {
          ...current,
          settings: {
            ...current.settings,
            theme: source.theme ?? current.settings.theme,
            accent: source.accent ?? current.settings.accent,
            customAccent: source.customAccent ?? current.settings.customAccent,
            archivePath: source.archivePath ?? current.settings.archivePath,
            appPaths: { ...current.settings.appPaths, ...(source.appPaths ?? {}) },
            extraPrograms: source.extraPrograms ?? current.settings.extraPrograms,
            icons: source.icons ?? current.settings.icons,
            fileIcons: source.fileIcons ?? current.settings.fileIcons,
          },
          sessionUserId: null,
        };
      },
    },
  ),
);

let applyingRemote = false;
let revision = 0;
let pushTimer: ReturnType<typeof setTimeout> | undefined;
let synced: Record<"people" | "vaults" | "types" | "projects" | "messages" | "notes", Array<{ id: string }>> = {
  people: [],
  vaults: [],
  types: [],
  projects: [],
  messages: [],
  notes: [],
};

let syncedPasswords = new Map<string, string>();
let syncedSettings = "";
let syncedRoles = "[]";
let syncedGroups = "[]";
let syncedCatalog = "[]";

function rememberPassword(id: string, password: string | undefined) {
  if (password) syncedPasswords.set(id, password);
}

function sharedSlice(settings: StudioState["settings"]) {
  const { appPaths, theme, accent, customAccent, ...rest } = settings;
  return rest;
}

function rememberSettings(settings: StudioState["settings"]) {
  syncedSettings = JSON.stringify(sharedSlice(settings));
  syncedCatalog = catalogOf(settings);
  syncedRoles = JSON.stringify(settings.roles ?? []);
  syncedGroups = JSON.stringify(settings.groups ?? []);
}

function catalogOf(settings: { tagCatalog?: string[] }) {
  return JSON.stringify(settings.tagCatalog ?? []);
}

function addedTags(local: string[] | undefined, syncedJson: string) {
  let previous: string[] = [];
  try {
    const parsed = JSON.parse(syncedJson) as unknown;
    if (Array.isArray(parsed)) previous = parsed.filter((item) => typeof item === "string");
  } catch {
    previous = [];
  }
  const have = new Set(previous.map((tag) => tag.toLocaleLowerCase("ru")));
  return (local ?? []).filter((tag) => !have.has(tag.toLocaleLowerCase("ru")));
}

function mergeSharedSettings(remote: unknown, local: StudioState["settings"]): StudioState["settings"] {
  const incoming = (remote && typeof remote === "object" ? remote : {}) as Partial<StudioState["settings"]>;
  const paths = { ...(incoming.appPaths ?? {}), ...local.appPaths };
  return {
    ...local,
    ...incoming,
    theme: local.theme,
    accent: local.accent,
    customAccent: local.customAccent,
    appPaths: paths,
    archivePath: typeof incoming.archivePath === "string" && incoming.archivePath.trim() ? incoming.archivePath : local.archivePath,
    filesPath: typeof incoming.filesPath === "string" ? incoming.filesPath : (local.filesPath ?? ""),
    chatPath: typeof incoming.chatPath === "string" ? incoming.chatPath : (local.chatPath ?? ""),
    extraPrograms: Array.isArray(incoming.extraPrograms) ? incoming.extraPrograms : local.extraPrograms,
    icons: Array.isArray(incoming.icons) ? incoming.icons : local.icons,
    roles: Array.isArray(incoming.roles) ? incoming.roles : local.roles,
    groups: Array.isArray(incoming.groups) ? incoming.groups : local.groups,
  };
}

function wireItem(bucket: SyncOp["bucket"], item: { id: string; cover?: string | null; coverSource?: string | null; password?: string }) {
  if (bucket === "people") {
    const { password: _password, ...rest } = item;
    return rest;
  }
  if (bucket === "projects" && item.cover?.startsWith("data:")) {
    return { ...item, cover: null, coverSource: null };
  }
  return item;
}

function diffBucket(bucket: Exclude<SyncOp["bucket"], "settings">, current: Array<{ id: string }>): SyncOp[] {
  const previous = synced[bucket];
  const ops: SyncOp[] = [];
  const seen = new Set<string>();
  for (const item of current) {
    seen.add(item.id);
    const next = wireItem(bucket, item);
    const prev = previous.find((entry) => entry.id === item.id);
    const person = bucket === "people" ? (item as { id: string; password?: string }) : null;
    const changed =
      !prev ||
      JSON.stringify(prev) !== JSON.stringify(next) ||
      (person ? (syncedPasswords.get(person.id) || "") !== (person.password || "") : false);
    if (changed) {
      const value = person?.password ? { ...next, password: person.password } : next;
      ops.push({ kind: "put", bucket, id: item.id, value });
    }
  }
  for (const item of previous) {
    if (!seen.has(item.id)) ops.push({ kind: "del", bucket, id: item.id });
  }
  return ops;
}

function deadKeys(state: StudioState) {
  return new Set([
    ...(state.deletedIds?.vaults ?? []).map((id) => `vaults:${id}`),
    ...(state.deletedIds?.projects ?? []).map((id) => `projects:${id}`),
  ]);
}

function collectOps(state: StudioState): SyncOp[] {
  const dead = deadKeys(state);
  const ops = [
    ...diffBucket("people", state.people),
    ...diffBucket("vaults", state.vaults.filter((item) => !dead.has(`vaults:${item.id}`))),
    ...diffBucket("types", state.types),
    ...diffBucket("projects", state.projects.filter((item) => !dead.has(`projects:${item.id}`))),
    ...diffBucket("notes", state.notes),
  ].filter((op) => !(op.kind === "put" && dead.has(`${op.bucket}:${op.id}`)));
  for (const id of state.deletedIds?.vaults ?? []) {
    if (!ops.some((op) => op.kind === "del" && op.bucket === "vaults" && op.id === id)) {
      ops.push({ kind: "del", bucket: "vaults", id });
    }
  }
  for (const id of state.deletedIds?.projects ?? []) {
    if (!ops.some((op) => op.kind === "del" && op.bucket === "projects" && op.id === id)) {
      ops.push({ kind: "del", bucket: "projects", id });
    }
  }
  const user = state.people.find((person) => person.id === state.sessionUserId);
  const nextSettings = JSON.stringify(sharedSlice(state.settings));
  const shareKeys: AccessKey[] = [
    "settings.edit",
    "settings.folders",
    "settings.programs",
    "program.add",
    "settings.covers",
    "settings.tags",
    "settings.icons",
    "settings.canvas",
    "user.edit",
    "role.edit",
  ];
  if (user && shareKeys.some((key) => can(user, state.settings.roles, key)) && nextSettings !== syncedSettings) {
    ops.push({ kind: "put", bucket: "settings", id: "settings", value: JSON.parse(nextSettings) as Settings });
  } else if (user) {
    const value: { tagCatalog?: string[]; roles?: Settings["roles"]; groups?: Settings["groups"] } = {};
    const added = addedTags(state.settings.tagCatalog, syncedCatalog);
    if (added.length) value.tagCatalog = added;
    if (can(user, state.settings.roles, "user.edit") || can(user, state.settings.roles, "role.edit")) {
      const rolesJson = JSON.stringify(state.settings.roles ?? []);
      if (rolesJson !== syncedRoles) value.roles = state.settings.roles ?? [];
      const groupsJson = JSON.stringify(state.settings.groups ?? []);
      if (groupsJson !== syncedGroups) value.groups = state.settings.groups ?? [];
    }
    if (value.tagCatalog || value.roles || value.groups) ops.push({ kind: "put", bucket: "settings", id: "settings", value });
  }
  return ops;
}

function applySyncedOp(op: SyncOp) {
  if (op.bucket === "settings") {
    const current = useStudio.getState().settings;
    rememberSettings(current);
    return;
  }
  const list = synced[op.bucket];
  if (op.kind === "del") {
    synced[op.bucket] = list.filter((item) => item.id !== op.id);
    if (op.bucket === "people") syncedPasswords.delete(op.id);
    return;
  }
  const value = (op.value ?? { id: op.id }) as { id: string };
  const index = list.findIndex((item) => item.id === op.id);
  if (index >= 0) list[index] = value;
  else list.push(value);
  if (op.bucket === "people") {
    const person = useStudio.getState().people.find((item) => item.id === op.id);
    rememberPassword(op.id, person?.password);
  }
}

function applyRemoteOp(op: SyncOp) {
  if (op.bucket !== "settings" && op.kind === "put" && deadKeys(useStudio.getState()).has(`${op.bucket}:${op.id}`)) {
    applySyncedOp({ kind: "del", bucket: op.bucket, id: op.id });
    return;
  }
  if (op.bucket === "settings") {
    useStudio.setState((state) => ({ settings: mergeSharedSettings(op.value, state.settings) }));
    const current = useStudio.getState().settings;
    rememberSettings(current);
    return;
  }
  const bucket = op.bucket;
  const assignedNote: { name: string; before?: string[]; after: string[] } = { name: "", after: [] };
  useStudio.setState((state) => {
    const list = state[bucket];
    if (op.kind === "del") return { [bucket]: list.filter((item) => item.id !== op.id) };
    const incoming = (op.value ?? { id: op.id }) as (typeof list)[number];
    const previous = list.find((item) => item.id === op.id);
    let value = incoming;
    if (bucket === "projects") {
      value = mergeRemoteProjects(
        [incoming as StudioState["projects"][number]],
        previous ? [previous as StudioState["projects"][number]] : [],
      )[0];
    } else if (bucket === "people") {
      const prevPerson = previous as StudioState["people"][number] | undefined;
      const nextPerson = incoming as StudioState["people"][number];
      value = { ...nextPerson, password: prevPerson?.password || nextPerson.password || "" };
    }
    const index = list.findIndex((item) => item.id === op.id);
    const next = index >= 0 ? list.map((item, itemIndex) => (itemIndex === index ? value : item)) : [...list, value];
    if (bucket === "projects" && op.kind === "put") {
      const prev = previous as Project | undefined;
      const nextProject = value as Project;
      assignedNote.name = nextProject.name;
      assignedNote.before = prev?.assigneeIds;
      assignedNote.after = nextProject.assigneeIds;
    }
    return { [bucket]: next };
  });
  const userId = useStudio.getState().sessionUserId;
  if (userId && assignedNote.name && !(assignedNote.before ?? []).includes(userId) && assignedNote.after.includes(userId)) {
    void notifyDesktop("Вас назначили", assignedNote.name);
  }
  applySyncedOp(op);
}

function applyServerSnapshot(remoteState: {
  revision: number;
  people: unknown[];
  vaults: unknown[];
  types: unknown[];
  projects: unknown[];
  settings: unknown;
  messages?: unknown[];
  notes?: unknown[];
}) {
  const local = useStudio.getState();
  const remotePeople = remoteState.people as StudioState["people"];
  const remoteVaults = remoteState.vaults as StudioState["vaults"];
  const remoteTypes = remoteState.types as StudioState["types"];
  const remoteProjects = remoteState.projects as StudioState["projects"];
  const deadVaults = new Set(local.deletedIds?.vaults ?? []);
  const deadProjects = new Set(local.deletedIds?.projects ?? []);
  const people = remotePeople.map((item) => {
    const wired = wireItem("people", item) as StudioState["people"][number];
    const password = local.people.find((person) => person.id === wired.id)?.password || wired.password || "";
    rememberPassword(wired.id, password);
    return { ...wired, password };
  });
  const nextSettings = mergeSharedSettings(remoteState.settings, local.settings);
  const vaults = remoteVaults.filter((item) => !deadVaults.has(item.id));
  const types = withStorageType(remoteTypes, local.settings.folderPattern);
  const projects = remoteProjects
    .map((item) => {
      const wired = wireItem("projects", item) as StudioState["projects"][number];
      return withoutWorkingFile(wired, nextSettings) ? { ...wired, typeId: STORAGE_TYPE_ID } : wired;
    })
    .filter((item) => !deadProjects.has(item.id) && !deadVaults.has(item.vaultId));
  const messages = chatFromDisk
    ? local.messages
    : ((Array.isArray(remoteState.messages) ? remoteState.messages : []) as ChatMessage[]);
  const notes = (Array.isArray(remoteState.notes) ? remoteState.notes : local.notes) as BoardItem[];
  applyingRemote = true;
  useStudio.setState({
    people,
    vaults,
    types,
    projects,
    messages,
    notes,
    settings: nextSettings,
  });
  synced = {
    people: people.map((item) => wireItem("people", item)),
    vaults: vaults.map((item) => wireItem("vaults", item)),
    types: remoteTypes.map((item) => wireItem("types", item)),
    projects: projects.map((item) => wireItem("projects", item)),
    messages: messages.map((item) => wireItem("messages", item)),
    notes: notes.map((item) => wireItem("notes", item)),
  };
  const remoteSettings = (remoteState.settings && typeof remoteState.settings === "object"
    ? remoteState.settings
    : {}) as StudioState["settings"];
  syncedSettings = JSON.stringify(sharedSlice(remoteSettings));
  syncedRoles = JSON.stringify(remoteSettings.roles ?? []);
  syncedGroups = JSON.stringify(remoteSettings.groups ?? []);
  syncedCatalog = catalogOf(remoteSettings);
  revision = remoteState.revision;
  applyingRemote = false;
}

let flushing = false;
let lastQuietLog = 0;
let chatFromDisk = false;
let chatTimer: ReturnType<typeof setInterval> | null = null;
let dueTimer: ReturnType<typeof setInterval> | null = null;
let chatChain = Promise.resolve();

function checkDue() {
  const state = useStudio.getState();
  const userId = state.sessionUserId;
  if (!userId) return;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  let book: Record<string, string> = {};
  try {
    const parsed = JSON.parse(localStorage.getItem("cm-due-noted") || "{}") as Record<string, string>;
    if (parsed && typeof parsed === "object") book = parsed;
  } catch {
    book = {};
  }
  let changed = false;
  for (const project of state.projects) {
    if (project.archived || project.status === "done" || !project.assigneeIds.includes(userId)) continue;
    if ((project.dueAt || "").slice(0, 10) !== today) continue;
    const key = `${userId}:${project.id}:${today}`;
    if (book[key]) continue;
    book[key] = "1";
    changed = true;
    void notifyDesktop("Срок сегодня", project.name);
  }
  if (changed) localStorage.setItem("cm-due-noted", JSON.stringify(book));
  checkReminders();
}

function checkReminders() {
  const state = useStudio.getState();
  const user = state.people.find((person) => person.id === state.sessionUserId);
  if (!user) return;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const groups = state.settings.groups ?? [];
  const items: BoardItem[] = [...state.boardLocal, ...state.notes.filter((item) => canSeeByGroups(user, item.groupIds, groups))];
  let book: Record<string, string> = {};
  try {
    const parsed = JSON.parse(localStorage.getItem("cm-reminded") || "{}") as Record<string, string>;
    if (parsed && typeof parsed === "object") book = parsed;
  } catch {
    book = {};
  }
  let changed = false;
  let sent = 0;
  for (const item of items) {
    if (item.kind !== "task" || !item.reminders?.length) continue;
    const ahead = Math.max(1, ...item.reminders.map((entry) => (entry.unit === "day" ? entry.amount : 1)));
    for (let offset = 0; offset <= Math.min(ahead, 370); offset += 1) {
      const day = shiftDay(today, offset);
      if (!occursOn(item, day) || taskDone(item, day)) continue;
      const clock = item.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.time) ? item.time : "09:00";
      const [hour, minute] = clock.split(":").map(Number);
      const event = new Date(`${day}T00:00:00`);
      event.setHours(hour, minute, 0, 0);
      const list: BoardReminder[] = item.reminders ?? [];
      for (let index = 0; index < list.length; index += 1) {
        const notice = list[index];
        const span = notice.unit === "day" ? 86400000 : notice.unit === "hour" ? 3600000 : 60000;
        const fire = event.getTime() - notice.amount * span;
        if (now.getTime() < fire || now.getTime() > event.getTime() + 2 * 3600000) continue;
        const key = `${item.id}:${day}:${notice.amount}${notice.unit}`;
        if (book[key]) continue;
        book[key] = "1";
        changed = true;
        sent += 1;
        if (sent <= 4) {
          const unit = notice.unit === "day" ? "дн." : notice.unit === "hour" ? "ч." : "мин.";
          void notifyDesktop("Напоминание", `${item.text} · за ${notice.amount} ${unit}`);
        }
      }
    }
  }
  if (sent > 4) void notifyDesktop("Напоминания", `Ещё ${sent - 4}`);
  if (changed) localStorage.setItem("cm-reminded", JSON.stringify(book));
}

function enqueueChat(job: () => Promise<void>) {
  chatChain = chatChain.then(job, job);
  return chatChain;
}

let seenChatIds: Set<string> | null = null;
let activeChatPeer = "";

export function setActiveChatPeer(id: string) {
  activeChatPeer = id;
}

function resetChatSeen() {
  seenChatIds = null;
  activeChatPeer = "";
}

function noteIncoming(userId: string, people: { id: string; name: string }[], messages: ChatMessage[]) {
  const fresh = messages.filter((item) => item.toId === userId && item.fromId !== userId && !seenChatIds?.has(item.id));
  if (!seenChatIds) {
    seenChatIds = new Set(messages.map((item) => item.id));
    seedReadCursors(userId, messages);
    return;
  }
  for (const item of messages) seenChatIds.add(item.id);
  const looking =
    typeof document !== "undefined" && document.hasFocus() && useStudio.getState().view === "chat" && activeChatPeer;
  const incoming = fresh.filter((item) => !(looking && item.fromId === activeChatPeer));
  if (!incoming.length) return;
  if (incoming.length === 1) {
    const message = incoming[0];
    const name = people.find((person) => person.id === message.fromId)?.name ?? "Чат";
    const body = message.text?.trim() || message.attachments?.[0]?.name || "Файл";
    void notifyDesktop(name, body.slice(0, 180));
    return;
  }
  void notifyDesktop("Чат", `${incoming.length} новых`);
}

function upsertMessage(list: ChatMessage[], message: ChatMessage) {
  const index = list.findIndex((item) => item.id === message.id);
  const next = index >= 0 ? list.map((item, itemIndex) => (itemIndex === index ? message : item)) : [...list, message];
  return next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function stopChatWatch() {
  if (chatTimer) clearInterval(chatTimer);
  chatTimer = null;
  if (dueTimer) clearInterval(dueTimer);
  dueTimer = null;
  chatFromDisk = false;
}

function startChatWatch() {
  if (!chatTimer) {
    chatTimer = setInterval(() => {
      void refreshChat();
    }, 2000);
  }
  if (!dueTimer) {
    checkDue();
    dueTimer = setInterval(checkDue, 60_000);
  }
}

export function refreshChat() {
  return enqueueChat(() => syncChatDisk());
}

async function syncChatDisk() {
  const state = useStudio.getState();
  const root = sharedFilesPath(state.settings);
  if (!root || !state.sessionUserId) return;
  const disk = await loadChat(root);
  if (!disk.ok) return;
  if (!chatFromDisk) {
    const have = new Set(disk.messages.map((item) => item.id));
    let failed = false;
    for (const message of state.messages) {
      if (have.has(message.id)) continue;
      const from = state.people.find((person) => person.id === message.fromId);
      const to = state.people.find((person) => person.id === message.toId);
      if (!from || !to) continue;
      const legacy = (message.attachments ?? []).filter((file) => String(file.path || "").startsWith("/api/"));
      const local = (message.attachments ?? []).filter((file) => !String(file.path || "").startsWith("/api/"));
      const token = getToken();
      const base = getServerUrl();
      const saved = await saveChat({
        root,
        folder: chatFolder(from.name, to.name),
        message: { ...message, attachments: local },
        files: legacy.map((file) => ({
          name: file.name,
          mime: file.mime,
          downloadUrl: `${base}${file.path}${token ? `?token=${encodeURIComponent(token)}` : ""}`,
        })),
      });
      if (saved.ok) have.add(message.id);
      else failed = true;
    }
    if (!failed) chatFromDisk = true;
  }
  const next = await loadChat(root);
  if (!next.ok) return;
  const merged = new Map(next.messages.map((item) => [item.id, item]));
  if (!chatFromDisk) {
    for (const message of useStudio.getState().messages) {
      if (!merged.has(message.id)) merged.set(message.id, message);
    }
  }
  const list = [...merged.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const reads = next.reads ?? [];
  const currentState = useStudio.getState();
  const sameMessages = JSON.stringify(currentState.messages) === JSON.stringify(list);
  const sameReads = JSON.stringify(currentState.chatReads) === JSON.stringify(reads);
  if (!sameMessages || !sameReads) {
    applyingRemote = true;
    useStudio.setState({
      ...(sameMessages ? {} : { messages: list }),
      ...(sameReads ? {} : { chatReads: reads }),
    });
    applyingRemote = false;
  }
  const current = useStudio.getState();
  if (current.sessionUserId) noteIncoming(current.sessionUserId, current.people, list);
}

async function flushSync(quiet = false) {
  if (flushing) return false;
  const state = useStudio.getState();
  if (!getServerUrl() || !state.sessionUserId) return false;
  flushing = true;
  try {
    for (let round = 0; round < 40; round += 1) {
      const ops = collectOps(useStudio.getState()).slice(0, 40);
      const result = await syncChanges(revision, ops);
      const incoming = result.ops?.length ?? 0;
      const interesting = !quiet || ops.length > 0 || incoming > 0 || Boolean(result.reset);
      if (interesting || Date.now() - lastQuietLog > 60_000) {
        lastQuietLog = Date.now();
        connectionLog(
          result.reset
            ? `синхронизация: сервер прислал базу целиком, ревизия ${result.state?.revision ?? "?"}`
            : `синхронизация: ревизия ${revision} → ${result.revision}, отправили ${ops.length}, получили ${incoming}`,
        );
      }
      if (result.reset && result.state) {
        applyServerSnapshot(result.state);
        continue;
      }
      applyingRemote = true;
      for (const op of result.ops ?? []) applyRemoteOp(op);
      for (const op of ops) applySyncedOp(op);
      revision = result.revision;
      const sentVaults = ops.filter((op) => op.kind === "del" && op.bucket === "vaults").map((op) => op.id);
      const sentProjects = ops.filter((op) => op.kind === "del" && op.bucket === "projects").map((op) => op.id);
      if (sentVaults.length || sentProjects.length) {
        const dropVaults = new Set(sentVaults);
        const dropProjects = new Set(sentProjects);
        useStudio.setState((current) => ({
          deletedIds: {
            vaults: (current.deletedIds?.vaults ?? []).filter((id) => !dropVaults.has(id)),
            projects: (current.deletedIds?.projects ?? []).filter((id) => !dropProjects.has(id)),
          },
        }));
      }
      applyingRemote = false;
      if (!ops.length && !(result.ops && result.ops.length)) break;
    }
    useStudio.setState({ serverDown: false, serverError: "" });
    void refreshChat();
    return true;
  } catch (error) {
    applyingRemote = false;
    const message = error instanceof Error ? error.message : "Нет связи с сервером";
    connectionLog(`синхронизация не прошла: ${message}`);
    if (message === "Нужен вход") {
      useStudio.setState({ serverDown: false, serverError: "" });
      useStudio.getState().logout();
      useStudio.getState().pushToast("Сессия устарела, войдите снова");
      return false;
    }
    const offline = /fetch|network|abort|econn|сервер не ответил/i.test(message);
    const text = offline ? "Нет связи с сервером" : message;
    useStudio.setState({ serverDown: true, serverError: text });
    if (!quiet) useStudio.getState().pushToast(text);
    return false;
  } finally {
    flushing = false;
  }
}

useStudio.subscribe((state, prev) => {
  if (applyingRemote || !getServerUrl() || !state.sessionUserId) return;
  if (
    state.people === prev.people &&
    state.vaults === prev.vaults &&
    state.types === prev.types &&
    state.projects === prev.projects &&
    state.notes === prev.notes &&
    state.settings === prev.settings
  ) {
    return;
  }
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    void flushSync();
  }, 400);
});

if (typeof window !== "undefined") {
  setInterval(() => {
    void flushSync(true);
  }, 5000);
}

export function useSessionUser() {
  const id = useStudio((state) => state.sessionUserId);
  const people = useStudio((state) => state.people);
  return people.find((person) => person.id === id) ?? null;
}

export function useVisibleProjects() {
  const projects = useStudio((state) => state.projects);
  const vaults = useStudio((state) => state.vaults);
  const types = useStudio((state) => state.types);
  const people = useStudio((state) => state.people);
  const filters = useStudio((state) => state.filters);
  const roles = useStudio((state) => state.settings.roles);
  const groups = useStudio((state) => state.settings.groups);
  const user = useSessionUser();
  if (!user) return [];
  const allowed = new Set(vaults.filter((vault) => canSeeVault(user, vault, roles)).map((vault) => vault.id));
  const matched = projects.filter(
    (project) =>
      allowed.has(project.vaultId) &&
      canSeeByGroups(user, project.groupIds, groups) &&
      matchProject(project, filters, vaults, types, people),
  );
  return sortProjects(matched, filters.sort);
}
