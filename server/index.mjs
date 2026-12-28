import { createReadStream } from "node:fs";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile, copyFile, cp } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = process.env.DATA_DIR || path.dirname(fileURLToPath(import.meta.url));
const dataFile = path.join(dir, "data.json");
const port = Number(process.env.PORT || 8787);
const MAX_BODY = 16 * 1024 * 1024;

function seed() {
  return {
    revision: 1,
    people: [
      { id: "u-admin", name: "Администратор", email: "admin", role: "admin", password: "admin", tone: "sky", title: "Администратор" },
    ],
    vaults: [],
    types: [],
    projects: [],
    messages: [],
    settings: {
      theme: "light",
      accent: "sky",
      folderPattern: "{date}_{name}",
      archivePath: "",
      filesPath: "",
      chatPath: "",
      openOnCreate: true,
      appPaths: { photoshop: "", premiere: "", aftereffects: "", blender: "", vscode: "" },
      appEnabled: { photoshop: true, premiere: true, aftereffects: true, blender: true, vscode: true },
      canvasPresets: [{ id: "ig", name: "Квадрат", width: 1080, height: 1080 }],
      canvasPresetId: "ig",
    },
    log: [],
  };
}

let db = seed();
const tokens = new Map();

function storagePathOf(value) {
  const raw = String(value || "").trim();
  if (!raw || !path.isAbsolute(raw)) return "";
  const resolved = path.resolve(raw);
  if (resolved === path.parse(resolved).root) return "";
  return resolved;
}

function filesRoot() {
  return storagePathOf(db.settings?.filesPath) || dir;
}

function chatFileAt(files, chat) {
  if (chat) return path.join(chat, "messages.json");
  return path.join(files || dir, "chat", "messages.json");
}

function chatFile() {
  return chatFileAt(storagePathOf(db.settings?.filesPath), storagePathOf(db.settings?.chatPath));
}

async function readJsonFile(file) {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8"));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function readChat() {
  const files = [chatFile(), path.join(filesRoot(), "chat", "messages.json"), path.join(dir, "chat", "messages.json")];
  for (const file of files) {
    const parsed = await readJsonFile(file);
    if (parsed) return parsed;
  }
  return null;
}

async function writeChat(messages) {
  const file = chatFile();
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(messages));
  try {
    await rename(tmp, file);
  } catch {
    await copyFile(tmp, file);
    await rm(tmp, { force: true });
  }
}

async function moveAside(src, dest) {
  if (path.resolve(src) === path.resolve(dest)) return;
  try {
    await stat(src);
  } catch {
    return;
  }
  try {
    await stat(dest);
    return;
  } catch {
    /* dest is free */
  }
  await mkdir(path.dirname(dest), { recursive: true });
  try {
    await rename(src, dest);
  } catch {
    await cp(src, dest, { recursive: true });
    await rm(src, { recursive: true, force: true });
  }
}

async function relocateStorage(prevFiles, prevChat) {
  const nextFiles = filesRoot();
  const oldFiles = prevFiles || dir;
  if (path.resolve(oldFiles) !== path.resolve(nextFiles)) {
    await moveAside(path.join(oldFiles, "covers"), path.join(nextFiles, "covers"));
    await moveAside(path.join(oldFiles, "updates"), path.join(nextFiles, "updates"));
  }
  await moveAside(chatFileAt(prevFiles, prevChat), chatFile());
}

async function readFirst(paths) {
  for (const file of paths) {
    try {
      return await readFile(file);
    } catch {
      /* try the next place */
    }
  }
  return null;
}

function withoutEmbeddedCovers(projects) {
  if (!Array.isArray(projects)) return [];
  return projects.map((project) => {
    if (project && typeof project.cover === "string" && project.cover.startsWith("data:")) {
      return { ...project, cover: null, coverSource: null };
    }
    return project;
  });
}

async function slimHugeFile() {
  let info;
  try {
    info = await stat(dataFile);
  } catch {
    return;
  }
  if (info.size < 2 * 1024 * 1024) return;
  const chunks = [];
  for await (const chunk of createReadStream(dataFile)) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  const slim = raw.replace(/"cover"\s*:\s*"data:[^"]*"/g, '"cover":null');
  if (slim !== raw) await writeFile(dataFile, slim);
}

async function load() {
  try {
    await slimHugeFile();
    db = JSON.parse(await readFile(dataFile, "utf8"));
    const slim = withoutEmbeddedCovers(db.projects);
    let dirty = JSON.stringify(slim) !== JSON.stringify(db.projects);
    db.projects = slim;
    if (!Array.isArray(db.log)) db.log = [];
    if (!Array.isArray(db.vaults)) db.vaults = [];
    if (!Array.isArray(db.types)) db.types = [];
    if (!Array.isArray(db.people)) db.people = seed().people;
    const embeddedMessages = Array.isArray(db.messages) ? db.messages : [];
    const storedMessages = await readChat();
    db.messages = storedMessages ?? embeddedMessages;
    if (!storedMessages && embeddedMessages.length) dirty = true;
    if (upgradeDefaultAdmin()) dirty = true;
    if (dirty) await save();
  } catch (error) {
    let existed = false;
    try {
      await stat(dataFile);
      existed = true;
      await rename(dataFile, `${dataFile}.broken-${Date.now()}`);
    } catch {
      existed = false;
    }
    db = seed();
    await save();
    if (existed) console.error("data.json повреждён, старый файл переименован, создан новый.", error);
  }
}

function upgradeDefaultAdmin() {
  if (!Array.isArray(db.people)) return false;
  let changed = false;
  db.people = db.people.map((person) => {
    if (!person || person.email !== "alina" || person.password !== "atelier") return person;
    changed = true;
    return { ...person, name: "Администратор", email: "admin", password: "admin", title: "Администратор" };
  });
  return changed;
}

async function save() {
  await mkdir(dir, { recursive: true });
  db.projects = withoutEmbeddedCovers(db.projects);
  const messages = Array.isArray(db.messages) ? db.messages : [];
  await writeChat(messages);
  const payload = JSON.stringify({ ...db, messages: [] });
  const tmp = `${dataFile}.tmp`;
  await writeFile(tmp, payload);
  try {
    await rename(tmp, dataFile);
  } catch {
    // Windows не заменяет существующий файл через rename и роняет синхронизацию.
    await copyFile(tmp, dataFile);
    await rm(tmp, { force: true });
  }
}

function publicState() {
  return {
    revision: db.revision,
    people: db.people.map(({ password, ...person }) => person),
    vaults: db.vaults,
    types: db.types,
    projects: db.projects,
    messages: Array.isArray(db.messages) ? db.messages : [],
    settings: db.settings,
  };
}

function userFromToken(token) {
  return tokens.get(token) || null;
}

function auth(req, url) {
  const header = req.headers.authorization || "";
  const headerToken = header.startsWith("Bearer ") ? header.slice(7) : "";
  const queryToken = url?.searchParams?.get("token") || "";
  return userFromToken(headerToken || queryToken);
}

function send(res, status, body) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type, authorization",
    "access-control-allow-methods": "GET, POST, PUT, OPTIONS",
  });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) {
      const error = new Error("Слишком большой запрос");
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") return send(res, 204, {});
    const url = new URL(req.url || "/", "http://localhost");
    const user = auth(req, url);

    if (req.method === "GET" && url.pathname.startsWith("/api/covers/")) {
      if (!user) return send(res, 401, { error: "Нужен вход" });
      const name = path.basename(url.pathname);
      const data = await readFirst([path.join(filesRoot(), "covers", name), path.join(dir, "covers", name)]);
      if (!data) return send(res, 404, { error: "Обложка не найдена" });
      res.writeHead(200, {
        "content-type": "image/jpeg",
        "cache-control": "no-cache",
        "access-control-allow-origin": "*",
      });
      res.end(data);
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/update/file") {
      if (!user) return send(res, 401, { error: "Нужен вход" });
      const file = path.join(filesRoot(), "updates", "ManagerCM.exe");
      const legacy = path.join(dir, "updates", "ManagerCM.exe");
      const data = await readFirst([file, legacy]);
      if (!data) return send(res, 404, { error: "Обновление не загружено" });
        res.writeHead(200, {
          "content-type": "application/octet-stream",
          "content-length": data.length,
          "access-control-allow-origin": "*",
        });
        res.end(data);
        return;
    }

    if (req.method === "POST" && url.pathname === "/api/login") {
      const body = await readJson(req);
      const login = String(body.login || "").trim().toLowerCase();
      const person = db.people.find((item) => item.email.toLowerCase() === login && item.password === body.password);
      if (!person) return send(res, 401, { error: "Неверный логин или пароль" });
      const token = randomBytes(24).toString("hex");
      tokens.set(token, { id: person.id, role: person.role });
      return send(res, 200, { token, user: { ...person, password: "" }, state: publicState() });
    }

    if (!user) return send(res, 401, { error: "Нужен вход" });

    if (req.method === "POST" && url.pathname === "/api/covers") {
      const body = await readJson(req);
      const id = String(body.projectId || "").replace(/[^\w-]/g, "");
      const match = String(body.dataUrl || "").match(/^data:image\/[\w+.-]+;base64,(.+)$/);
      if (!id || !match) return send(res, 400, { error: "Нет изображения" });
      const bytes = Buffer.from(match[1], "base64");
      if (bytes.length > 6_000_000) return send(res, 413, { error: "Обложка слишком большая" });
      const folder = path.join(filesRoot(), "covers");
      await mkdir(folder, { recursive: true });
      await writeFile(path.join(folder, `${id}.jpg`), bytes);
      return send(res, 200, { path: `/api/covers/${id}.jpg` });
    }

    if (req.method === "DELETE" && url.pathname.startsWith("/api/covers/")) {
      const id = path.basename(url.pathname).replace(/\.jpg$/i, "").replace(/[^\w-]/g, "");
      if (id) {
        await rm(path.join(filesRoot(), "covers", `${id}.jpg`), { force: true });
        await rm(path.join(dir, "covers", `${id}.jpg`), { force: true });
      }
      return send(res, 200, { ok: true });
    }

    if (req.method === "GET" && url.pathname === "/api/update") {
      try {
        return send(res, 200, JSON.parse(await readFile(path.join(filesRoot(), "updates", "version.json"), "utf8")));
      } catch {
        try {
          return send(res, 200, JSON.parse(await readFile(path.join(dir, "updates", "version.json"), "utf8")));
        } catch {
          return send(res, 200, { version: "", size: 0 });
        }
      }
    }

    if (req.method === "POST" && url.pathname === "/api/update") {
      if (user.role !== "admin") return send(res, 403, { error: "Только администратор" });
      const version = String(req.headers["x-app-version"] || "").trim();
      if (!version) return send(res, 400, { error: "Нет версии" });
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 400 * 1024 * 1024) return send(res, 413, { error: "Файл больше 400 МБ" });
        chunks.push(chunk);
      }
      const folder = path.join(filesRoot(), "updates");
      await mkdir(folder, { recursive: true });
      await writeFile(path.join(folder, "ManagerCM.exe"), Buffer.concat(chunks));
      const meta = { version, size, at: new Date().toISOString() };
      await writeFile(path.join(folder, "version.json"), JSON.stringify(meta));
      return send(res, 200, meta);
    }

    if (req.method === "GET" && url.pathname === "/api/state") {
      return send(res, 200, publicState());
    }

    if (req.method === "PUT" && url.pathname === "/api/state") {
      const body = await readJson(req);
      const nextPeople = Array.isArray(body.people) ? body.people : db.people;
      db.people = nextPeople.map((person) => {
        const prev = db.people.find((item) => item.id === person.id);
        return { ...person, password: person.password || prev?.password || "admin" };
      });
      if (user.role === "admin") {
        db.vaults = body.vaults ?? db.vaults;
        db.types = body.types ?? db.types;
        db.settings = body.settings ?? db.settings;
      }
      db.projects = withoutEmbeddedCovers(body.projects ?? db.projects);
      db.revision += 1;
      await save();
      return send(res, 200, publicState());
    }

    if (req.method === "POST" && url.pathname === "/api/sync") {
      const body = await readJson(req);
      const missed = changesSince(body.revision);
      const prevFiles = storagePathOf(db.settings?.filesPath);
      const prevChat = storagePathOf(db.settings?.chatPath);
      const applied = [];
      for (const op of Array.isArray(body.ops) ? body.ops.slice(0, 500) : []) {
        const clean = applyOp(op, user);
        if (clean) applied.push(clean);
      }
      if (applied.length) {
        db.revision += 1;
        if (!Array.isArray(db.log)) db.log = [];
        db.log.push({ revision: db.revision, ops: applied });
        if (db.log.length > 400) db.log = db.log.slice(-400);
        await relocateStorage(prevFiles, prevChat);
        await save();
      }
      if (missed === null) return send(res, 200, { revision: db.revision, reset: true, state: publicState() });
      return send(res, 200, { revision: db.revision, ops: missed });
    }

    send(res, 404, { error: "Не найдено" });
  } catch (error) {
    const status = error && error.status === 413 ? 413 : 500;
    if (!res.headersSent) send(res, status, { error: status === 413 ? "Запрос слишком большой" : "Ошибка сервера" });
  }
});

function changesSince(revision) {
  const current = Number(revision) || 0;
  if (current === db.revision) return [];
  if (!Array.isArray(db.log) || db.log.length === 0) return null;
  const oldest = db.log[0].revision;
  if (current < oldest - 1) return null;
  return db.log.filter((entry) => entry.revision > current).flatMap((entry) => entry.ops);
}

function cleanTagList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const text = String(item || "").replace(/^#+/, "").replace(/\s+/g, " ").trim().slice(0, 32);
    const key = text.toLocaleLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= 400) break;
  }
  return out;
}

function applyOp(op, user) {
  if (op?.bucket === "settings") {
    if (!op.value || typeof op.value !== "object") return null;
    const previous = db.settings || {};
    if (user.role !== "admin") {
      if (!Array.isArray(op.value.tagCatalog)) return null;
      db.settings = {
        ...previous,
        tagCatalog: cleanTagList([...(previous.tagCatalog || []), ...op.value.tagCatalog]),
        appPaths: previous.appPaths,
        theme: previous.theme,
        accent: previous.accent,
        customAccent: previous.customAccent,
        archivePath: previous.archivePath,
        filesPath: previous.filesPath,
        chatPath: previous.chatPath,
      };
      return { kind: "put", bucket: "settings", id: "settings", value: sharedSettings(db.settings) };
    }
    const next = {
      ...previous,
      ...op.value,
      appPaths: previous.appPaths,
      theme: previous.theme,
      accent: previous.accent,
      customAccent: previous.customAccent,
    };
    if (typeof op.value.archivePath === "string") next.archivePath = op.value.archivePath.trim();
    if (typeof op.value.filesPath === "string") next.filesPath = op.value.filesPath.trim();
    if (typeof op.value.chatPath === "string") next.chatPath = op.value.chatPath.trim();
    if (Array.isArray(op.value.tagCatalog)) next.tagCatalog = cleanTagList(op.value.tagCatalog);
    if (Array.isArray(op.value.coverRules)) next.coverRules = op.value.coverRules;
    if (Array.isArray(op.value.extraPrograms)) next.extraPrograms = op.value.extraPrograms;
    if (Array.isArray(op.value.icons)) next.icons = op.value.icons;
    if (op.value.fileIcons && typeof op.value.fileIcons === "object") next.fileIcons = op.value.fileIcons;
    db.settings = next;
    return { kind: "put", bucket: "settings", id: "settings", value: sharedSettings(db.settings) };
  }
  const buckets = ["people", "vaults", "types", "projects", "messages"];
  if (!op || !buckets.includes(op.bucket) || (op.kind !== "put" && op.kind !== "del")) return null;
  if (op.bucket === "types" && user.role !== "admin") return null;
  const id = String(op.id || "");
  if (!id) return null;
  if (!Array.isArray(db[op.bucket])) db[op.bucket] = [];
  if (op.kind === "del") {
    if (op.bucket === "messages") {
      const prev = db.messages.find((item) => item && item.id === id);
      if (prev && prev.fromId !== user.id && user.role !== "admin") return null;
    }
    db[op.bucket] = db[op.bucket].filter((item) => item && item.id !== id);
    return { kind: "del", bucket: op.bucket, id };
  }
  let value = op.value && typeof op.value === "object" ? { ...op.value, id } : { id };
  if (op.bucket === "projects") value = withoutEmbeddedCovers([value])[0];
  if (op.bucket === "messages") {
    value.fromId = user.id;
    value.toId = String(value.toId || "");
    value.text = String(value.text || "").slice(0, 2000);
    value.projectId = value.projectId ? String(value.projectId) : null;
    value.createdAt = String(value.createdAt || new Date().toISOString());
    if (!value.toId || value.toId === user.id || (!value.text && !value.projectId)) return null;
  }
  if (op.bucket === "people") {
    const prev = db.people.find((item) => item.id === id);
    value.password = value.password || prev?.password || "admin";
  }
  const index = db[op.bucket].findIndex((item) => item && item.id === id);
  if (index >= 0) db[op.bucket][index] = value;
  else db[op.bucket].push(value);
  const clean = { ...value };
  delete clean.password;
  return { kind: "put", bucket: op.bucket, id, value: clean };
}

function sharedSettings(settings) {
  const source = settings || {};
  const { appPaths, theme, accent, customAccent, ...rest } = source;
  return rest;
}

await load();
await relocateStorage("", "");
server.listen(port, "0.0.0.0", () => {
  console.log(`Менеджер ЦМ сервер: http://0.0.0.0:${port}`);
  console.log(`Данные: ${dataFile}`);
  console.log("Вход: admin / admin");
});
