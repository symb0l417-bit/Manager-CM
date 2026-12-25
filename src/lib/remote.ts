const URL_KEY = "cm-server-url";
const TOKEN_KEY = "cm-token";

export type RemoteState = {
  revision: number;
  people: unknown[];
  vaults: unknown[];
  types: unknown[];
  projects: unknown[];
  settings: unknown;
};

export function getServerUrl() {
  return localStorage.getItem(URL_KEY) || "";
}

export function setServerUrl(url: string) {
  localStorage.setItem(URL_KEY, url.trim().replace(/\/$/, ""));
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token: string) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request(path: string, init: RequestInit = {}) {
  const base = getServerUrl();
  if (!base) throw new Error("Адрес сервера не задан");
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
  if (!response.ok) throw new Error(body.error || "Сервер не ответил");
  return body;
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

export type SyncBucket = "people" | "vaults" | "types" | "projects";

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
