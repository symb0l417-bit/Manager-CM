import { connectionLog } from "@/lib/log";

const URL_KEY = "cm-server-url";
const TOKEN_KEY = "cm-token";

export type RemoteState = {
  revision: number;
  people: unknown[];
  vaults: unknown[];
  types: unknown[];
  projects: unknown[];
  settings: unknown;
  messages?: unknown[];
  notes?: unknown[];
};

export function getServerUrl() {
  if (typeof localStorage === "undefined") return "";
  return localStorage.getItem(URL_KEY) || "";
}

export function setServerUrl(url: string) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(URL_KEY, url.trim().replace(/\/$/, ""));
}

export function getToken() {
  if (typeof localStorage === "undefined") return "";
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token: string) {
  if (typeof localStorage === "undefined") return;
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request(path: string, init: RequestInit = {}) {
  const method = (init.method || "GET").toUpperCase();
  const base = getServerUrl();
  const started = Date.now();
  if (!base) {
    connectionLog(`${method} ${path}: адрес сервера не задан`);
    throw new Error("Адрес сервера не задан");
  }
  let logged = false;
  try {
    const token = getToken();
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(init.headers || {}),
      },
    });
    const body = await response.json().catch(() => ({}));
    const ms = Date.now() - started;
    if (!response.ok) {
      const error = body.error || "Сервер не ответил";
      logged = true;
      connectionLog(`${method} ${base}${path}: ${response.status} ${error} (${ms} мс)`);
      throw new Error(error);
    }
    if (path !== "/api/sync") connectionLog(`${method} ${base}${path}: ${response.status} (${ms} мс)`);
    return body;
  } catch (error) {
    if (!logged) {
      const message = error instanceof Error ? error.message : "Нет соединения";
      connectionLog(`${method} ${base}${path}: нет соединения — ${message} (${Date.now() - started} мс)`);
    }
    throw error instanceof Error ? error : new Error("Нет соединения");
  }
}

export async function pingServer(url: string, quiet = false) {
  const base = url.trim().replace(/\/$/, "");
  if (!base) throw new Error("Впишите адрес сервера");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  const started = Date.now();
  try {
    const response = await fetch(`${base}/api/update`, { signal: controller.signal });
    if (response.ok || response.status === 401) {
      if (!quiet) connectionLog(`проверка ${base}: ответ ${response.status} (${Date.now() - started} мс)`);
      return;
    }
    if (!quiet) connectionLog(`проверка ${base}: ответ ${response.status} (${Date.now() - started} мс)`);
    throw new Error("Сервер ответил ошибкой");
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      if (!quiet) connectionLog(`проверка ${base}: сервер не ответил за 5 с`);
      throw new Error("Сервер не ответил");
    }
    if (error instanceof Error && /Сервер ответил/.test(error.message)) throw error;
    if (!quiet) connectionLog(`проверка ${base}: нет соединения — ${error instanceof Error ? error.message : "ошибка"}`);
    throw new Error("Нет соединения");
  } finally {
    clearTimeout(timer);
  }
}

export async function remoteLogin(login: string, password: string) {
  const body = await request("/api/login", {
    method: "POST",
    body: JSON.stringify({ login, password }),
  });
  setToken(body.token);
  return body as { token: string; user: { id: string }; state: RemoteState };
}

export async function pullState() {
  return (await request("/api/state")) as RemoteState;
}

export type SyncBucket = "people" | "vaults" | "types" | "projects" | "messages" | "notes" | "settings";

export type SyncOp = {
  kind: "put" | "del";
  bucket: SyncBucket;
  id: string;
  value?: unknown;
};

export async function syncChanges(revision: number, ops: SyncOp[]) {
  return (await request("/api/sync", {
    method: "POST",
    body: JSON.stringify({ revision, ops }),
  })) as { revision: number; ops?: SyncOp[]; reset?: boolean; state?: RemoteState };
}

export function coverSrc(cover: string | null | undefined) {
  if (!cover) return "";
  if (!cover.startsWith("/api/")) return cover;
  const base = getServerUrl();
  const token = getToken();
  if (!base) return cover;
  return `${base}${cover}${token ? `?token=${encodeURIComponent(token)}` : ""}`;
}

export async function uploadCover(projectId: string, dataUrl: string) {
  const body = await request("/api/covers", {
    method: "POST",
    body: JSON.stringify({ projectId, dataUrl }),
  });
  return String(body.path || "");
}

export async function removeCover(projectId: string) {
  await request(`/api/covers/${encodeURIComponent(projectId)}`, { method: "DELETE" });
}

export async function fetchUpdateInfo() {
  return (await request("/api/update")) as { version: string; size: number };
}

export function updateFileUrl() {
  const base = getServerUrl();
  const token = getToken();
  return `${base}/api/update/file${token ? `?token=${encodeURIComponent(token)}` : ""}`;
}

export function chatFileSrc(filePath: string, name?: string) {
  const src = coverSrc(filePath);
  if (!name) return src;
  return `${src}${src.includes("?") ? "&" : "?"}name=${encodeURIComponent(name)}`;
}

export async function uploadChatFile(file: File) {
  const base = getServerUrl();
  const token = getToken();
  if (!base) throw new Error("Адрес сервера не задан");
  const response = await fetch(`${base}/api/chat-files`, {
    method: "POST",
    headers: {
      authorization: token ? `Bearer ${token}` : "",
      "content-type": file.type || "application/octet-stream",
      "x-file-name": encodeURIComponent(file.name),
    },
    body: file,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Не удалось отправить файл");
  return {
    id: String(body.id || ""),
    name: String(body.name || file.name),
    path: String(body.path || ""),
    mime: String(body.mime || file.type || ""),
    size: Number(body.size) || file.size,
  };
}

export async function uploadUpdate(file: File, version: string) {
  const base = getServerUrl();
  const token = getToken();
  if (!base) throw new Error("Адрес сервера не задан");
  const response = await fetch(`${base}/api/update`, {
    method: "POST",
    headers: {
      authorization: token ? `Bearer ${token}` : "",
      "content-type": "application/octet-stream",
      "x-app-version": version,
    },
    body: file,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Не удалось загрузить обновление");
  return body as { version: string };
}

export async function fetchInstruction() {
  const body = (await request("/api/instruction")) as { name?: string; size?: number; at?: string };
  return { name: String(body.name || ""), size: Number(body.size) || 0, at: String(body.at || "") };
}

export async function uploadInstruction(file: File) {
  const base = getServerUrl();
  if (!base) throw new Error("Адрес сервера не задан");
  const token = getToken();
  const response = await fetch(`${base}/api/instruction`, {
    method: "POST",
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      "content-type": "application/octet-stream",
      "x-file-name": encodeURIComponent(file.name || "instruction"),
    },
    body: file,
  });
  const body = (await response.json().catch(() => ({}))) as { error?: string; name?: string; size?: number; at?: string };
  if (!response.ok) throw new Error(body.error || "Сервер не принял файл");
  return { name: String(body.name || file.name), size: Number(body.size) || file.size, at: String(body.at || "") };
}

export async function downloadInstruction() {
  const base = getServerUrl();
  if (!base) throw new Error("Адрес сервера не задан");
  const token = getToken();
  const response = await fetch(`${base}/api/instruction/file`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || "Не удалось скачать");
  }
  const blob = await response.blob();
  const header = response.headers.get("content-disposition") || "";
  const match = header.match(/filename\*=UTF-8''([^;]+)/i);
  const name = match ? decodeURIComponent(match[1]) : "instruction";
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}
