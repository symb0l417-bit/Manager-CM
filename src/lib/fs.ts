import { getServerUrl, getToken } from "@/lib/remote";
import type { ChatMessage, ChatRead } from "@/lib/types";

export type TreeFile = { relative: string; content: string; copyFrom?: string; downloadUrl?: string };

export type MaterializeResult = {
  ok: boolean;
  where: string;
  mode: "electron" | "browser" | "download";
  error?: string;
};

type ElectronFs = {
  writeTree?: (input: { root: string; folder: string; files: TreeFile[]; canvas?: { width: number; height: number; dpi?: number } }) => Promise<string>;
  uploadTemplate?: (input: { file: string; typeId: string; url: string; token: string }) => Promise<{ ok: boolean; path?: string; error?: string }>;
  copyVersion?: (input: {
    root: string;
    folder: string;
    label: string;
    files: string[];
  }) => Promise<{ ok: boolean; files?: string[]; error?: string }>;
  moveFolder?: (input: { root: string; folder: string; archive: string }) => Promise<{ ok: boolean; error?: string }>;
  listDir?: (input: { root: string; folder: string }) => Promise<{ ok: boolean; error?: string; entries?: DirEntry[] }>;
  scanProjects?: (input: string | { root: string; mode?: "flat" | "nested" }) => Promise<{
    ok: boolean;
    error?: string;
    folders?: Array<{
      name: string;
      files: string[];
      images?: string[];
      versions: { label: string; files: string[] }[];
      updatedAt: string;
    }>;
  }>;
  onScanProgress?: (callback: (seen: number) => void) => () => void;
  takeFolders?: (input: { root: string; paths: string[] }) => Promise<{ ok: boolean; names?: string[]; error?: string }>;
  readImage?: (file: string) => Promise<{ ok: boolean; dataUrl?: string; error?: string }>;
  coverSources?: (input: { root: string; folder: string; workingFile?: string }) => Promise<CoverSources>;
  coverGrab?: (input: { root: string; folder: string; relative: string; kind: "video" | "psd" | "shell" }) => Promise<{
    ok: boolean;
    dataUrl?: string;
    error?: string;
  }>;
  autoCover?: (input: { root: string; folder: string; workingFile?: string; appId?: string; rules?: { source: string; apps?: string[] }[] }) => Promise<{
    ok: boolean;
    kind?: "image" | "video" | "psd" | "shell" | "none";
    dataUrl?: string;
    error?: string;
  }>;
  onMoveProgress?: (callback: (data: { percent: number; label: string }) => void) => () => void;
  getVersion?: () => Promise<string>;
  installUpdate?: (input: { url: string; token: string }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateProgress?: (callback: (percent: number) => void) => () => void;
  uploadUpdate?: (input: { file: string; url: string; token: string; version: string }) => Promise<{ ok: boolean; version?: string; size?: number; error?: string }>;
  pickFiles?: () => Promise<string[]>;
  assetOrigin?: () => Promise<string>;
  filePath?: (file: File) => string;
  removeDir?: (input: { root: string; folder: string }) => Promise<{ ok: boolean; error?: string }>;
  loadChat?: (root: string) => Promise<{ ok: boolean; error?: string; messages: ChatMessage[]; reads?: ChatRead[] }>;
  saveChat?: (input: {
    root: string;
    folder: string;
    message: ChatMessage;
    files?: { name?: string; mime?: string; sourcePath?: string; downloadUrl?: string; bytes?: Uint8Array }[];
  }) => Promise<{ ok: boolean; error?: string; message?: ChatMessage }>;
  deleteChat?: (input: { root: string; folder: string; id: string }) => Promise<{ ok: boolean; error?: string }>;
  markChatRead?: (input: { root: string; folder: string; userId: string; at: string }) => Promise<{ ok: boolean; error?: string }>;
  openChatFile?: (input: { root: string; folder: string; name: string }) => Promise<{ ok: boolean; error?: string }>;
  openChatDir?: (input: { root: string; folder: string }) => Promise<{ ok: boolean; error?: string }>;
  saveChatFile?: (input: { root: string; folder: string; name: string; downloadName?: string }) => Promise<{ ok: boolean; canceled?: boolean; error?: string }>;
  exportFrame?: (input: { program: string; kind: string }) => Promise<{ ok: boolean; dataUrl?: string; error?: string }>;
  pickDirectory?: () => Promise<string | null>;
  checkDirectory?: (path: string) => Promise<{ ok: boolean; error?: string }>;
  pickProgram?: () => Promise<string | null>;
  installedPrograms?: () => Promise<{ ok: boolean; error?: string; programs: { name: string; path: string }[] }>;
  openFolder?: (folder: string) => Promise<{ ok: boolean; error?: string }>;
  notify?: (input: { title: string; body: string }) => Promise<{ ok: boolean }>;
  duplicateFolder?: (input: { root: string; from: string; to: string }) => Promise<{ ok: boolean; error?: string }>;
  pickFile?: () => Promise<string | null>;
  openInApp?: (input: { program: string; file?: string }) => Promise<{ ok: boolean; error?: string }>;
  openDefault?: (file: string) => Promise<{ ok: boolean; error?: string }>;
  exportPhotoshop?: (program: string) => Promise<{ ok: boolean; dataUrl?: string; error?: string }>;
};

function electron(): ElectronFs | undefined {
  return (window as Window & { electronAPI?: ElectronFs }).electronAPI;
}

const handles = new Map<string, FileSystemDirectoryHandle>();

function rememberHandle(name: string, handle: FileSystemDirectoryHandle) {
  handles.set(name, handle);
}

export async function pickRoot(): Promise<string | null> {
  const api = electron();
  if (api?.pickDirectory) return api.pickDirectory();
  const picker = (window as Window & { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> })
    .showDirectoryPicker;
  if (!picker) return null;
  try {
    const handle = await picker();
    rememberHandle(handle.name, handle);
    return handle.name;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return null;
    throw error;
  }
}

export async function pickFile(): Promise<string | null> {
  const api = electron();
  if (api?.pickFile) return api.pickFile();
  return null;
}

export async function uploadTemplate(file: string, typeId: string) {
  const api = electron();
  const base = getServerUrl();
  if (!api?.uploadTemplate) return { ok: false as const, error: "Загрузка образца работает в десктопной версии" };
  if (!base) return { ok: false as const, error: "Адрес сервера не задан" };
  return api.uploadTemplate({ file, typeId, url: `${base}/api/templates`, token: getToken() });
}

export async function pickProgram(): Promise<string | null> {
  const api = electron();
  if (api?.pickProgram) return api.pickProgram();
  return null;
}

export async function installedPrograms() {
  const api = electron();
  if (!api?.installedPrograms) return { ok: false as const, error: "Список программ доступен в десктопной версии", programs: [] };
  return api.installedPrograms();
}

export async function openFolder(folder: string) {
  const api = electron();
  if (!api?.openFolder) return { ok: false, error: "Проводник доступен в десктопной версии" };
  return api.openFolder(folder);
}

export function droppedPath(file: File) {
  return electron()?.filePath?.(file) || "";
}

export async function notifyDesktop(title: string, body: string) {
  const api = electron();
  if (!api?.notify) return { ok: false };
  return api.notify({ title, body });
}

export async function duplicateFolder(root: string, from: string, to: string) {
  const api = electron();
  if (!api?.duplicateFolder) return { ok: false, error: "Копирование папки работает в десктопной версии" };
  return api.duplicateFolder({ root, from, to });
}

export async function exportPhotoshopFrame(program: string) {
  const api = electron();
  if (!api?.exportPhotoshop) return { ok: false, error: "Экспорт кадра работает в десктопной версии" };
  return api.exportPhotoshop(program);
}

export async function exportAppFrame(program: string, kind: string) {
  const api = electron();
  if (kind === "photoshop") return exportPhotoshopFrame(program);
  if (!api?.exportFrame) return { ok: false, error: "Экспорт кадра работает в десктопной версии" };
  return api.exportFrame({ program, kind });
}

export async function readImageFile(file: string) {
  const api = electron();
  if (!api?.readImage) return { ok: false, error: "Чтение файла доступно в десктопной версии" };
  return api.readImage(file);
}

export type CoverSources = {
  ok: boolean;
  error?: string;
  image: { relative: string; name: string } | null;
  imageCount: number;
  video: { relative: string; name: string } | null;
  videoCount: number;
  psd: { relative: string; name: string } | null;
  psdCount: number;
  ffmpeg: boolean;
  shell: boolean;
  shellFile: { relative: string; name: string } | null;
};

const emptySources = {
  image: null,
  imageCount: 0,
  video: null,
  videoCount: 0,
  psd: null,
  psdCount: 0,
  ffmpeg: false,
  shell: false,
  shellFile: null,
};

export async function coverSources(root: string, folder: string, workingFile = ""): Promise<CoverSources> {
  const api = electron();
  if (!api?.coverSources) {
    return { ok: false, error: "Источники обложки доступны в десктопной версии", ...emptySources };
  }
  return api.coverSources({ root, folder, workingFile });
}

export async function grabCover(root: string, folder: string, relative: string, kind: "video" | "psd" | "shell") {
  const api = electron();
  if (!api?.coverGrab) return { ok: false, error: "Превью доступно в десктопной версии" };
  return api.coverGrab({ root, folder, relative, kind });
}

export async function autoProjectCover(
  root: string,
  folder: string,
  workingFile = "",
  appId = "",
  rules?: { source: string; apps?: string[] }[],
) {
  const api = electron();
  if (!api?.autoCover) return { ok: false as const, error: "Автообложка доступна в десктопной версии" };
  return api.autoCover({ root, folder, workingFile, appId, rules });
}

export function watchMoveProgress(callback: (data: { percent: number; label: string }) => void) {
  return electron()?.onMoveProgress?.(callback) ?? (() => undefined);
}

export async function appVersion() {
  return (await electron()?.getVersion?.()) || "";
}

export function onUpdateProgress(callback: (percent: number) => void) {
  return electron()?.onUpdateProgress?.(callback) ?? (() => undefined);
}

export async function installUpdate(url: string, token: string) {
  const api = electron();
  if (!api?.installUpdate) return { ok: false, error: "Установка доступна в десктопной версии" };
  return api.installUpdate({ url, token });
}

export async function uploadUpdateFile(file: string, version: string) {
  const api = electron();
  if (!api?.uploadUpdate) return { ok: false as const, error: "Загрузка доступна в десктопной версии" };
  const base = getServerUrl();
  if (!base) return { ok: false as const, error: "Адрес сервера не задан" };
  return api.uploadUpdate({ file, version, url: `${base}/api/update`, token: getToken() });
}

export async function pickAnyFile() {
  const api = electron();
  if (!api?.pickFile) return null;
  return api.pickFile();
}

export async function pickChatFiles() {
  const api = electron();
  if (!api?.pickFiles) return [] as string[];
  return api.pickFiles();
}

export function chatFolder(a: string, b: string) {
  const slug = (value: string) =>
    value
      .trim()
      .toLocaleLowerCase("ru")
      .replace(/[\\/:*?"<>|]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || "чат";
  return [slug(a), slug(b)].sort((left, right) => left.localeCompare(right, "ru")).join("-");
}

export function localFilePath(file: File) {
  const api = electron();
  if (api?.filePath) {
    const value = api.filePath(file);
    if (value) return value;
  }
  return (file as File & { path?: string }).path || "";
}

let assetOrigin = "";

export async function chatAssetUrl(root: string, folder: string, name: string) {
  if (!assetOrigin) assetOrigin = (await electron()?.assetOrigin?.()) || "http://127.0.0.1:47321";
  const query = new URLSearchParams({ root, folder, name });
  return `${assetOrigin}/chat-asset?${query.toString()}`;
}

export async function loadChat(root: string) {
  const api = electron();
  if (!api?.loadChat) return { ok: false as const, error: "Чат читается в десктопной версии", messages: [] as ChatMessage[], reads: [] as ChatRead[] };
  return api.loadChat(root);
}

export async function saveChat(input: {
  root: string;
  folder: string;
  message: ChatMessage;
  files?: { name?: string; mime?: string; sourcePath?: string; downloadUrl?: string; bytes?: Uint8Array }[];
}) {
  const api = electron();
  if (!api?.saveChat) return { ok: false as const, error: "Чат пишется в десктопной версии" };
  return api.saveChat(input);
}

export async function deleteChat(input: { root: string; folder: string; id: string }) {
  const api = electron();
  if (!api?.deleteChat) return { ok: false as const, error: "Удаление доступно в десктопной версии" };
  return api.deleteChat(input);
}

export async function saveChatRead(root: string, folder: string, userId: string, at: string) {
  const api = electron();
  if (!api?.markChatRead) return { ok: false as const, error: "Отметка доступна в десктопной версии" };
  return api.markChatRead({ root, folder, userId, at });
}

export async function openChatFile(root: string, folder: string, name: string) {
  const api = electron();
  if (!api?.openChatFile) return { ok: false, error: "Открытие файла доступно в десктопной версии" };
  return api.openChatFile({ root, folder, name });
}

export async function openChatDir(root: string, folder: string) {
  const api = electron();
  if (!api?.openChatDir) return { ok: false, error: "Папка открывается в десктопной версии" };
  return api.openChatDir({ root, folder });
}

export async function saveChatFile(root: string, folder: string, name: string, downloadName?: string) {
  const api = electron();
  if (!api?.saveChatFile) return { ok: false as const, canceled: false, error: "Сохранение доступно в десктопной версии" };
  return api.saveChatFile({ root, folder, name, downloadName });
}

export async function removeProjectDir(root: string, folder: string) {
  const api = electron();
  if (!api?.removeDir) return { ok: false, error: "Удаление папки доступно в десктопной версии" };
  return api.removeDir({ root, folder });
}

export async function openInApp(program: string, file?: string) {
  const api = electron();
  if (!api?.openInApp) return { ok: false, error: "Запуск работает в десктопной версии" };
  return api.openInApp({ program, file });
}

export async function openDefault(file: string) {
  const api = electron();
  if (!api?.openDefault) return { ok: false, error: "Открытие по системе работает в десктопной версии" };
  return api.openDefault(file);
}

export async function checkRoot(path: string): Promise<{ ok: boolean; error?: string }> {
  const api = electron();
  if (api?.checkDirectory) return api.checkDirectory(path);
  if (!path.trim()) return { ok: false, error: "Выберите папку" };
  return { ok: true };
}

export type DirEntry = {
  name: string;
  relative: string;
  kind: "file" | "dir";
  size?: number;
  children?: DirEntry[];
};

export function onScanProgress(callback: (seen: number) => void) {
  return electron()?.onScanProgress?.(callback) ?? (() => undefined);
}

export async function takeFolders(root: string, paths: string[]) {
  const api = electron();
  if (!api?.takeFolders) return { ok: false as const, error: "Перенос папок работает в десктопной версии", names: [] as string[] };
  return api.takeFolders({ root, paths });
}

export async function scanProjects(root: string, mode: "flat" | "nested" = "flat") {
  const api = electron();
  if (!api?.scanProjects) return { ok: false as const, error: "Импорт работает в десктопной версии" };
  return api.scanProjects({ root, mode });
}

export async function listDir(root: string, folder: string) {
  const api = electron();
  if (!api?.listDir) return { ok: false as const, error: "Список файлов работает в десктопной версии" };
  return api.listDir({ root, folder }) as Promise<{ ok: boolean; error?: string; entries?: DirEntry[] }>;
}

export async function copyVersion(input: {
  root: string;
  folder: string;
  label: string;
  files: string[];
}) {
  const api = electron();
  if (!api?.copyVersion) return { ok: false, error: "Копирование версий работает в десктопной версии" };
  return api.copyVersion(input);
}

export async function moveFolder(input: { root: string; folder: string; archive: string }) {
  const api = electron();
  if (!api?.moveFolder) return { ok: false, error: "Перенос работает в десктопной версии" };
  return api.moveFolder(input);
}

export async function materializeProject(input: {
  root: string;
  folder: string;
  files: TreeFile[];
  canvas?: { width: number; height: number; dpi?: number };
}): Promise<MaterializeResult> {
  const api = electron();
  if (api?.writeTree) {
    try {
      const where = await api.writeTree(input);
      return { ok: true, where, mode: "electron" };
    } catch (error) {
      return {
        ok: false,
        where: input.root,
        mode: "electron",
        error: error instanceof Error ? error.message : "Не удалось создать папку",
      };
    }
  }

  const picker = (window as Window & { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> })
    .showDirectoryPicker;
  if (picker) {
    try {
      const root = await picker();
      const folder = await root.getDirectoryHandle(input.folder, { create: true });
      for (const file of input.files) {
        const parts = file.relative.split("/").filter(Boolean);
        let dir = folder;
        for (const part of parts.slice(0, -1)) {
          dir = await dir.getDirectoryHandle(part, { create: true });
        }
        const handle = await dir.getFileHandle(parts.at(-1) ?? "file.txt", { create: true });
        const writable = await handle.createWritable();
        await writable.write(file.content);
        await writable.close();
      }
      return { ok: true, where: `${input.root}/${input.folder}`, mode: "browser" };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return { ok: false, where: input.root, mode: "browser", error: "Выбор папки отменён" };
      }
    }
  }

  downloadZip(`${safeName(input.folder)}.zip`, input.folder, input.files);
  return { ok: true, where: input.root, mode: "download" };
}

export function projectFiles(name: string, template: string, versioning: boolean): TreeFile[] {
  const isPsd = template.toLowerCase().endsWith(".psd");
  const files: TreeFile[] = [
    {
      relative: template,
      content: isPsd
        ? "PSD"
        : `# ${name}\n\nСоздано в Менеджер ЦМ.\nШаблон: ${template}\n`,
    },
    {
      relative: "README.txt",
      content: `Проект: ${name}\nПапка собрана в Менеджер ЦМ.\n`,
    },
  ];
  if (versioning) {
    files.push({
      relative: "versions/v01/note.txt",
      content: "Первая версия.\n",
    });
  }
  return files;
}

function safeName(value: string) {
  return value.replace(/[<>:"/\\|?*]/g, "-").trim() || "project";
}

function downloadZip(filename: string, folder: string, files: TreeFile[]) {
  const entries = files.map((file) => ({
    name: `${folder}/${file.relative}`.replaceAll("\\", "/"),
    data: new TextEncoder().encode(file.content),
  }));
  const blob = new Blob([zipStore(entries)], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function zipStore(entries: { name: string; data: Uint8Array }[]) {
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const crcTable = makeCrcTable();

  for (const entry of entries) {
    const name = new TextEncoder().encode(entry.name);
    const crc = crc32(entry.data, crcTable);
    const local = new Uint8Array(30 + name.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(8, 0, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, entry.data.length, true);
    view.setUint32(22, entry.data.length, true);
    view.setUint16(26, name.length, true);
    local.set(name, 30);
    chunks.push(local, entry.data);

    const cen = new Uint8Array(46 + name.length);
    const cenView = new DataView(cen.buffer);
    cenView.setUint32(0, 0x02014b50, true);
    cenView.setUint16(8, 0, true);
    cenView.setUint32(16, crc, true);
    cenView.setUint32(20, entry.data.length, true);
    cenView.setUint32(24, entry.data.length, true);
    cenView.setUint16(28, name.length, true);
    cenView.setUint32(42, offset, true);
    cen.set(name, 46);
    central.push(cen);
    offset += local.length + entry.data.length;
  }

  const centralSize = central.reduce((sum, item) => sum + item.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  return concat([...chunks, ...central, end]);
}

function concat(parts: Uint8Array[]) {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let cursor = 0;
  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

function makeCrcTable() {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
}

function crc32(data: Uint8Array, table: Uint32Array) {
  let crc = 0xffffffff;
  for (const byte of data) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
