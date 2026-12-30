import { format } from "date-fns";
import { ru } from "date-fns/locale/ru";
import type {
  AppId,
  CoverRule,
  CoverSourceId,
  Filters,
  Person,
  Project,
  ProjectType,
  RoleDef,
  Status,
  StorageKind,
  Tone,
  Vault,
} from "@/lib/types";
import { can } from "@/lib/access";

export const STORAGE_TYPE_ID = "t-storage";

export const TONES: Tone[] = ["sky", "lilac", "peach", "mint"];

export function typeLabel(type?: { id: string; name: string; appId: string } | null) {
  if (!type) return "Проект";
  if (type.id === STORAGE_TYPE_ID) return "Хранилище";
  return APP_META[type.appId as keyof typeof APP_META]?.label ?? type.name;
}

export const STATUS_META: { id: Status; label: string; tone: Tone | "neutral" }[] = [
  { id: "draft", label: "Черновик", tone: "neutral" },
  { id: "progress", label: "В работе", tone: "sky" },
  { id: "review", label: "На проверке", tone: "lilac" },
  { id: "done", label: "Готово", tone: "mint" },
];

export const KIND_LABEL: Record<StorageKind, string> = {
  personal: "Личное",
  shared: "Общее",
  archive: "Архив",
};

export const APP_META: Record<
  "photoshop" | "premiere" | "aftereffects" | "blender" | "vscode",
  { label: string; exportable: boolean; hint: string; ext: string }
> = {
  photoshop: {
    label: "Photoshop",
    exportable: true,
    hint: "Текущий документ через ExtendScript или UXP",
    ext: ".psd",
  },
  premiere: {
    label: "Premiere Pro",
    exportable: true,
    hint: "Текущий кадр таймлайна",
    ext: ".prproj",
  },
  aftereffects: {
    label: "After Effects",
    exportable: true,
    hint: "Один кадр активной композиции",
    ext: ".aep",
  },
  blender: {
    label: "Blender",
    exportable: true,
    hint: "Текущий кадр через Python API",
    ext: ".blend",
  },
  vscode: {
    label: "VS Code",
    exportable: false,
    hint: "Для кода остаётся снимок области или свой файл",
    ext: ".md",
  },
};

export const NAME_TOKENS = [
  { token: "{date}", hint: "дата" },
  { token: "{name}", hint: "название" },
  { token: "{assignee}", hint: "исполнитель" },
  { token: "{type}", hint: "тип" },
  { token: "{yyyy}", hint: "год" },
  { token: "{mm}", hint: "месяц" },
  { token: "{dd}", hint: "день" },
];

export const toneBg: Record<Tone, string> = {
  sky: "bg-sky-soft",
  lilac: "bg-lilac-soft",
  peach: "bg-peach-soft",
  mint: "bg-mint-soft",
};
export const toneFill: Record<Tone, string> = {
  sky: "bg-sky",
  lilac: "bg-lilac",
  peach: "bg-peach",
  mint: "bg-mint",
};

export function statusLabel(status: Status | "archived") {
  if (status === "archived") return "Архив";
  return STATUS_META.find((item) => item.id === status)?.label ?? status;
}

export function statusClass(status: Status) {
  const tone = STATUS_META.find((item) => item.id === status)?.tone;
  if (!tone || tone === "neutral") return "bg-surface-2 text-ink";
  return `${toneBg[tone]} text-ink`;
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toLocaleUpperCase("ru");
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name;
}

export function hello(name: string) {
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Доброе утро" : hour < 18 ? "Добрый день" : "Добрый вечер";
  return `${greet}, ${firstName(name)}`;
}

export function todayLabel() {
  const text = format(new Date(), "EEEE, d MMMM", { locale: ru });
  return text.charAt(0).toLocaleUpperCase("ru") + text.slice(1);
}

export function formatDue(day: string) {
  const date = new Date(`${day.slice(0, 10)}T12:00:00`);
  return format(date, "d MMM", { locale: ru });
}

export function dueState(dueAt: string | null | undefined, status: Status, archived: boolean) {
  const day = dueAt?.slice(0, 10) ?? "";
  if (!day) return null;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return { day, late: !archived && status !== "done" && day < today };
}

export function freshOpen(project: { openedBy?: { userId: string; at: string } | null }) {
  const opened = project.openedBy;
  if (!opened?.userId || !opened.at) return null;
  if (Date.now() - new Date(opened.at).getTime() > 12 * 60 * 60 * 1000) return null;
  return opened;
}

export function formatDay(iso: string) {
  return format(new Date(iso), "d MMM yyyy", { locale: ru });
}

export function formatSmart(iso: string) {
  const date = new Date(iso);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  const diff = Math.round((start.getTime() - day.getTime()) / 86400000);
  if (diff === 0) return "сегодня";
  if (diff === 1) return "вчера";
  return format(date, "d MMM", { locale: ru });
}

export function safeSegment(raw: string) {
  const cleaned = raw
    .replace(/\0/g, "")
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/\.\./g, "")
    .trim()
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 80);
  return cleaned || "project";
}

export function normalizeVaultPath(input: string) {
  const raw = input.trim();
  if (!raw) throw new Error("Выберите папку в проводнике");
  if (raw.includes("\0")) throw new Error("В пути есть недопустимый символ");
  const unix = raw.replace(/\\/g, "/");
  if (/(^|\/)\.\.(\/|$)/.test(unix)) throw new Error("Путь не может содержать ..");
  const windows = /^[A-Za-z]:\//.test(unix);
  if (windows) {
    const drive = unix.slice(0, 2).toUpperCase();
    const rest = unix.slice(2).replace(/\/+/g, "/").replace(/\/$/, "");
    return `${drive}${rest || "\\"}`.replaceAll("/", "\\");
  }
  if (unix.startsWith("//")) {
    return `\\\\${unix.slice(2).replace(/\/+/g, "/").replace(/\/$/, "").replaceAll("/", "\\")}`;
  }
  const cleaned = unix.replace(/\/+/g, "/").replace(/\/$/, "").replace(/^\/+/, "");
  if (!cleaned) throw new Error("Укажите папку");
  return cleaned.replaceAll("/", "\\");
}

function pathSep() {
  return "\\";
}

export function joinVirtual(root: string, ...parts: string[]) {
  const base = normalizeVaultPath(root);
  const extra = parts.filter(Boolean).map((part) => safeSegment(part));
  return [base, ...extra].join(pathSep());
}

export function normalizeRoot(input: string) {
  return normalizeVaultPath(input);
}

export function safeJoin(root: string, ...parts: string[]) {
  try {
    return joinVirtual(root, ...parts);
  } catch {
    const sep = pathSep();
    return [root, ...parts.filter(Boolean)].join(sep);
  }
}

export function filePath(vault: Vault, project: Project, file: string) {
  const parts = [project.folderName, ...file.split(/[\\/]/)].filter(Boolean);
  for (const part of parts) {
    if (part === "." || part === ".." || part.includes("\0")) {
      throw new Error("Некорректный путь файла");
    }
  }
  return [normalizeVaultPath(vault.path), ...parts].join("\\");
}

export function latestProjectFile(project: Project, fallback: string) {
  if (project.workingFile) return project.workingFile;
  const latest = project.versions[0];
  return latest?.files?.[0] || project.files[0] || fallback;
}

export function namingVars(input: {
  name: string;
  typeName: string;
  assignee: string;
  when?: Date;
  nn?: string;
}) {
  const when = input.when ?? new Date();
  const yyyy = String(when.getFullYear());
  const mm = String(when.getMonth() + 1).padStart(2, "0");
  const dd = String(when.getDate()).padStart(2, "0");
  return {
    date: `${yyyy}-${mm}-${dd}`,
    yyyy,
    mm,
    dd,
    name: input.name.trim() || "проект",
    assignee: input.assignee.trim() || "studio",
    type: input.typeName.trim() || "проект",
    nn: input.nn ?? "01",
    n: String(Number(input.nn ?? "1")),
  };
}

export function applyPattern(pattern: string, vars: Record<string, string>) {
  let out = pattern.trim() || "{date}_{name}";
  for (const [key, value] of Object.entries(vars)) {
    out = out.replaceAll(`{${key}}`, value);
  }
  return safeSegment(out);
}

export function assigneeToken(people: Person[], ids: string[]) {
  const person = people.find((item) => item.id === ids[0]);
  if (!person) return "studio";
  const parts = person.name.trim().split(/\s+/);
  return parts[parts.length - 1] || person.name;
}

export function templateFileName(templateFile: string, projectName: string) {
  const ext = templateFile.match(/(\.[A-Za-z0-9]+)$/)?.[1] ?? "";
  return `${safeSegment(projectName)}${ext}`;
}

export function uniqueFolder(existing: string[], base: string) {
  if (!existing.includes(base)) return base;
  let index = 2;
  while (existing.includes(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

export const ACCENTS = [
  { id: "sky", label: "Голубой", hex: "#5e97c8" },
  { id: "lilac", label: "Сиреневый", hex: "#a78bc4" },
  { id: "peach", label: "Персиковый", hex: "#e09a72" },
  { id: "mint", label: "Мятный", hex: "#6eae96" },
  { id: "rose", label: "Роза", hex: "#d46a8a" },
  { id: "amber", label: "Янтарь", hex: "#d4a04a" },
  { id: "indigo", label: "Индиго", hex: "#6a7fd4" },
  { id: "teal", label: "Бирюза", hex: "#4aa8a0" },
];

function hexToHsl(hex: string) {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16) / 255;
  const g = parseInt(value.slice(2, 4), 16) / 255;
  const b = parseInt(value.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

function hsl(h: number, s: number, l: number) {
  return `hsl(${Math.round((h + 360) % 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
}

export function accentHex(accent: string, custom?: string) {
  if (accent === "custom" && custom) return custom;
  return ACCENTS.find((item) => item.id === accent)?.hex ?? ACCENTS[0].hex;
}

export function applyAccent(accent: string, custom: string | undefined, dark: boolean) {
  const root = document.documentElement;
  const { h, s } = hexToHsl(accentHex(accent, custom));
  const sat = Math.min(0.62, Math.max(0.22, s));
  root.style.setProperty("--bg", hsl(h, sat * 0.12, dark ? 0.08 : 0.95));
  root.style.setProperty("--surface", hsl(h, sat * 0.06, dark ? 0.12 : 0.99));
  root.style.setProperty("--surface-2", hsl(h, sat * 0.1, dark ? 0.16 : 0.96));
  root.style.setProperty("--line", hsl(h, sat * 0.1, dark ? 0.24 : 0.88));
  root.style.setProperty("--folder-tab", hsl(h, sat * 0.55, dark ? 0.34 : 0.8));
  root.style.setProperty("--sky", hsl(h, sat, dark ? 0.68 : 0.46));
  root.style.setProperty("--sky-soft", hsl(h, sat * 0.4, dark ? 0.24 : 0.93));
  root.style.setProperty("--mark-line", dark ? "#000000" : "#ffffff");
  root.style.setProperty("--mark-deep", hsl(h, Math.min(0.8, sat + 0.08), dark ? 0.38 : 0.28));
  root.style.setProperty("--mark-mid", hsl(h, Math.min(0.85, sat + 0.12), dark ? 0.58 : 0.48));
  root.style.setProperty("--mark-light", hsl(h, Math.min(0.9, sat + 0.2), dark ? 0.72 : 0.62));
  root.style.setProperty("--lilac", hsl(h, sat * 0.75, dark ? 0.6 : 0.56));
  root.style.setProperty("--lilac-soft", hsl(h, sat * 0.32, dark ? 0.22 : 0.94));
  root.style.setProperty("--peach", hsl(h, sat * 0.65, dark ? 0.64 : 0.5));
  root.style.setProperty("--peach-soft", hsl(h, sat * 0.28, dark ? 0.2 : 0.95));
  root.style.setProperty("--mint", hsl(h, sat * 0.55, dark ? 0.52 : 0.4));
  root.style.setProperty("--mint-soft", hsl(h, sat * 0.22, dark ? 0.18 : 0.96));
}

export function canSeeVault(user: Person, vault: Vault, roles?: RoleDef[]) {
  if (vault.disabled) return false;
  if (can(user, roles, "vault.edit")) return true;
  return vault.memberIds.includes(user.id);
}

export function canSeeByGroups(
  user: Pick<Person, "id" | "role"> | null | undefined,
  groupIds: string[] | undefined,
  groups: { id: string; memberIds: string[] }[] | undefined,
) {
  if (!user) return false;
  if (user.role === "admin") return true;
  if (!groupIds?.length) return true;
  const mine = new Set((groups ?? []).filter((group) => group.memberIds.includes(user.id)).map((group) => group.id));
  return groupIds.some((id) => mine.has(id));
}

export function sharedFilesPath(settings: { filesPath?: string; chatPath?: string }) {
  return settings.chatPath?.trim() || settings.filesPath?.trim() || "";
}

export function normalizeExt(ext: string) {
  const clean = ext.trim().toLowerCase();
  if (!clean) return "";
  return clean.startsWith(".") ? clean : `.${clean}`;
}

export function programExtensions(id: keyof typeof APP_META) {
  const extra: Partial<Record<keyof typeof APP_META, string[]>> = { photoshop: [".psb"] };
  return [normalizeExt(APP_META[id].ext), ...(extra[id] ?? []).map(normalizeExt)].filter(Boolean);
}

export function appIdForFile(file: string) {
  const lower = file.toLowerCase();
  return (Object.keys(APP_META) as (keyof typeof APP_META)[]).find((id) =>
    programExtensions(id).some((ext) => lower.endsWith(ext)),
  );
}

export function workExtensions(settings: {
  appEnabled?: Record<string, boolean>;
  extraPrograms?: { id: string; ext: string }[];
  workExtOrder?: string[];
}) {
  const enabled = (id: string) => settings.appEnabled?.[id] !== false;
  const listed: string[] = [];
  for (const id of Object.keys(APP_META) as (keyof typeof APP_META)[]) {
    if (!enabled(id)) continue;
    for (const ext of programExtensions(id)) {
      if (ext && !listed.includes(ext)) listed.push(ext);
    }
  }
  for (const program of settings.extraPrograms ?? []) {
    if (!enabled(program.id)) continue;
    const ext = normalizeExt(program.ext);
    if (ext && !listed.includes(ext)) listed.push(ext);
  }
  const ranked: string[] = [];
  for (const ext of (settings.workExtOrder ?? []).map(normalizeExt)) {
    if (listed.includes(ext) && !ranked.includes(ext)) ranked.push(ext);
  }
  for (const ext of listed) if (!ranked.includes(ext)) ranked.push(ext);
  return ranked;
}

export function programForFile(
  file: string,
  settings: {
    appEnabled?: Record<string, boolean>;
    extraPrograms?: { id: string; name: string; ext: string }[];
    workExtOrder?: string[];
  },
) {
  const lower = file.toLowerCase();
  const programs = [
    ...Object.entries(APP_META).flatMap(([id, meta]) =>
      programExtensions(id as keyof typeof APP_META).map((ext) => ({ id, label: meta.label, ext })),
    ),
    ...(settings.extraPrograms ?? []).map((program) => ({
      id: program.id,
      label: program.name,
      ext: normalizeExt(program.ext),
    })),
  ].filter((program) => settings.appEnabled?.[program.id] !== false && program.ext);
  for (const ext of workExtensions(settings)) {
    if (!lower.endsWith(ext)) continue;
    const custom = (settings.extraPrograms ?? []).find(
      (program) => settings.appEnabled?.[program.id] !== false && normalizeExt(program.ext) === ext,
    );
    if (custom) return { id: custom.id, label: custom.name, ext };
    const program = programs.find((item) => item.ext === ext);
    if (program) return program;
  }
  return null;
}

export function workingCandidates(files: string[], extensions: string[]) {
  return files.filter((file) => {
    const lower = file.toLowerCase();
    return extensions.some((ext) => lower.endsWith(ext));
  });
}

export function detectWorkingFile(files: string[], extensions: string[]) {
  for (const ext of extensions) {
    const found = files.find((file) => file.toLowerCase().endsWith(ext));
    if (found) return found;
  }
  return null;
}

export function filtersActive(filters: Filters) {
  return (
    filters.query !== "" ||
    filters.status !== "all" ||
    filters.assigneeId !== "all" ||
    filters.typeId !== "all" ||
    filters.dateFrom !== "" ||
    filters.dateTo !== "" ||
    filters.vaultId !== "all"
  );
}

export function matchProject(
  project: Project,
  filters: Filters,
  vaults: Vault[],
  types: ProjectType[],
  people: Person[],
) {
  const vault = vaults.find((item) => item.id === project.vaultId);
  if (!vault) return false;
  if (filters.vaultId !== "all" && project.vaultId !== filters.vaultId) return false;

  const viewingArchive =
    filters.vaultId !== "all" && vault.kind === "archive" && filters.status === "all";

  if (filters.status === "archived") {
    if (!project.archived) return false;
  } else if (filters.status === "all") {
    if (project.archived && !viewingArchive) return false;
  } else if (project.archived || project.status !== filters.status) {
    return false;
  }

  if (filters.assigneeId !== "all" && !project.assigneeIds.includes(filters.assigneeId)) {
    return false;
  }
  if (filters.typeId !== "all" && project.typeId !== filters.typeId) return false;

  const updated = new Date(project.updatedAt);
  if (filters.dateFrom) {
    const from = new Date(`${filters.dateFrom}T00:00:00`);
    if (updated < from) return false;
  }
  if (filters.dateTo) {
    const to = new Date(`${filters.dateTo}T23:59:59`);
    if (updated > to) return false;
  }

  const query = filters.query.trim();
  const hashed = query.startsWith("#");
  const needle = (hashed ? query.slice(1) : query).trim().toLocaleLowerCase("ru");
  if (!needle) return true;
  const tags = project.tags ?? [];
  if (hashed) return tags.some((tag) => tag.toLocaleLowerCase("ru").includes(needle));
  const typeName = types.find((item) => item.id === project.typeId)?.name ?? "";
  const names = project.assigneeIds
    .map((id) => people.find((person) => person.id === id)?.name ?? "")
    .join(" ");
  const hay = [
    project.name,
    project.folderName,
    typeName,
    names,
    statusLabel(project.archived ? "archived" : project.status),
    formatDay(project.createdAt),
    formatDay(project.updatedAt),
    formatSmart(project.updatedAt),
    ...tags,
  ]
    .join(" ")
    .toLocaleLowerCase("ru");
  return hay.includes(needle);
}

export function sortProjects(projects: Project[], sort: Filters["sort"]) {
  return [...projects].sort((a, b) => {
    if (sort === "name") return compareChars(a.name, b.name);
    if (sort === "created") return +new Date(b.createdAt) - +new Date(a.createdAt);
    if (sort === "updatedAsc") return +new Date(a.updatedAt) - +new Date(b.updatedAt);
    if (sort === "due") {
      const left = a.dueAt?.slice(0, 10) || "9999-99-99";
      const right = b.dueAt?.slice(0, 10) || "9999-99-99";
      return left < right ? -1 : left > right ? 1 : compareChars(a.name, b.name);
    }
    return +new Date(b.updatedAt) - +new Date(a.updatedAt);
  });
}

function compareChars(left: string, right: string) {
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const delta = left.charCodeAt(index) - right.charCodeAt(index);
    if (delta) return delta;
  }
  return left.length - right.length;
}

export function cleanTag(value: string) {
  return value.replace(/^#+/, "").replace(/\s+/g, " ").trim().slice(0, 32);
}

export function collectTags(projects: { tags?: string[] }[], catalog: string[] = []) {
  const seen = new Map<string, string>();
  for (const tag of [...catalog, ...projects.flatMap((project) => project.tags ?? [])]) {
    const key = tag.toLocaleLowerCase("ru");
    if (!tag || seen.has(key)) continue;
    seen.set(key, tag);
  }
  return [...seen.values()].sort((left, right) => left.localeCompare(right, "ru"));
}

export const COVER_SOURCES: { id: CoverSourceId; label: string }[] = [
  { id: "video", label: "Видео" },
  { id: "psd", label: "Превью PSD" },
  { id: "shell", label: "Эскиз рабочего файла" },
  { id: "image", label: "Картинка из папки" },
];

export function defaultCoverRules(): CoverRule[] {
  return [
    { id: "rule-video", source: "video", apps: ["premiere", "aftereffects"] },
    { id: "rule-psd", source: "psd", apps: ["photoshop"] },
    { id: "rule-shell", source: "shell", apps: [] },
    { id: "rule-image", source: "image", apps: [] },
  ];
}

export function coverRulesOf(rules: CoverRule[] | undefined | null) {
  if (!Array.isArray(rules)) return defaultCoverRules();
  return rules.filter((rule) => COVER_SOURCES.some((item) => item.id === rule?.source));
}

export function suggestTags(needle: string, known: string[], current: string[]) {
  const query = cleanTag(needle).toLocaleLowerCase("ru");
  const have = new Set(current.map((tag) => tag.toLocaleLowerCase("ru")));
  const pool = known.filter((tag) => !have.has(tag.toLocaleLowerCase("ru")));
  if (!query) return pool.slice(0, 8);
  return pool
    .map((tag) => {
      const value = tag.toLocaleLowerCase("ru");
      const score = value === query ? 3 : value.startsWith(query) ? 2 : value.includes(query) ? 1 : 0;
      return { tag, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.tag.length - b.tag.length)
    .slice(0, 8)
    .map((item) => item.tag);
}

export function projectsCount(count: number) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  const word =
    mod10 === 1 && mod100 !== 11
      ? "проект"
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? "проекта"
        : "проектов";
  return `${count} ${word}`;
}

export function roleLabel(role: string, roles?: { id: string; name: string }[]) {
  if (role === "admin") return "Администратор";
  if (role === "user") return "Участник";
  return roles?.find((item) => item.id === role)?.name ?? role;
}
