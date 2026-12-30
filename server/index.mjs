import { createReadStream, createWriteStream } from "node:fs";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile, copyFile, cp } from "node:fs/promises";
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
    notes: [],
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

async function findInstruction() {
  const folders = [path.join(filesRoot(), "instruction"), path.join(dir, "instruction")];
  for (const folder of folders) {
    try {
      const info = await stat(path.join(folder, "file"));
      if (!info.isFile() || info.size <= 0) continue;
      let meta = { name: "instruction", size: info.size, at: "" };
      try {
        const parsed = JSON.parse(await readFile(path.join(folder, "meta.json"), "utf8"));
        meta = {
          name: String(parsed.name || "instruction").slice(0, 120),
          size: Number(parsed.size) || info.size,
          at: String(parsed.at || ""),
        };
      } catch {
        /* meta is optional */
      }
      return { file: path.join(folder, "file"), meta };
    } catch {
      /* next folder */
    }
  }
  return null;
}

async function readInstructionMeta() {
  const found = await findInstruction();
  return found?.meta ?? { name: "", size: 0, at: "" };
}

function chatBundle(files, chat) {
  if (chat) return { message: path.join(chat, "messages.json"), files: path.join(chat, "files") };
  const root = files || dir;
  return { message: path.join(root, "chat", "messages.json"), files: path.join(root, "chat-files") };
}

function chatFile() {
  return chatBundle(storagePathOf(db.settings?.filesPath), storagePathOf(db.settings?.chatPath)).message;
}

function chatFilesDir() {
  return chatBundle(storagePathOf(db.settings?.filesPath), storagePathOf(db.settings?.chatPath)).files;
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
  await moveAside(chatBundle(prevFiles, prevChat).message, chatFile());
  await moveAside(chatBundle(prevFiles, prevChat).files, chatFilesDir());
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
    if (!Array.isArray(db.notes)) {
      db.notes = [];
      dirty = true;
    }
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
    notes: Array.isArray(db.notes) ? db.notes : [],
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
    "access-control-allow-headers": "content-type, authorization, x-app-version, x-file-name, x-type-id",
    "access-control-allow-methods": "GET, POST, PUT, OPTIONS",
    "access-control-allow-private-network": "true",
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

async function writeStream(req, file, limit) {
  const out = createWriteStream(file);
  let size = 0;
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) {
        const error = new Error("Файл слишком большой");
        error.status = 413;
        throw error;
      }
      if (!out.write(chunk)) await new Promise((resolve) => out.once("drain", resolve));
    }
    await new Promise((resolve, reject) => {
      out.on("error", reject);
      out.end(resolve);
    });
  } catch (error) {
    out.destroy();
    await rm(file, { force: true });
    throw error;
  }
  return size;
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

    if (req.method === "GET" && url.pathname.startsWith("/api/templates/")) {
      if (!user) return send(res, 401, { error: "Нужен вход" });
      const name = path.basename(url.pathname);
      if (!/^[\w-]+\.[a-z0-9]+$/i.test(name)) return send(res, 404, { error: "Образец не найден" });
      const data = await readFirst([path.join(filesRoot(), "templates", name), path.join(dir, "templates", name)]);
      if (!data) return send(res, 404, { error: "Образец не найден" });
      res.writeHead(200, {
        "content-type": "application/octet-stream",
        "content-length": data.length,
        "access-control-allow-origin": "*",
      });
      res.end(data);
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/update/file") {
      if (!user) return send(res, 401, { error: "Нужен вход" });
      const candidates = [path.join(filesRoot(), "updates", "ManagerCM.exe"), path.join(dir, "updates", "ManagerCM.exe")];
      let file = "";
      for (const candidate of candidates) {
        try {
          const info = await stat(candidate);
          if (info.isFile() && info.size > 0) {
            file = candidate;
            break;
          }
        } catch {
          /* next */
        }
      }
      if (!file) return send(res, 404, { error: "Обновление не загружено" });
      const info = await stat(file);
      res.writeHead(200, {
        "content-type": "application/octet-stream",
        "content-length": info.size,
        "access-control-allow-origin": "*",
      });
      createReadStream(file).pipe(res);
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

    if (req.method === "POST" && url.pathname === "/api/chat-files") {
      let rawName = "file";
      try {
        rawName = decodeURIComponent(String(req.headers["x-file-name"] || "file"));
      } catch {
        rawName = "file";
      }
      const name = rawName.replace(/[\\/:*?"<>|]/g, "_").slice(0, 120) || "file";
      const mime = String(req.headers["content-type"] || "application/octet-stream").split(";")[0].slice(0, 80);
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 32 * 1024 * 1024) return send(res, 413, { error: "Файл больше 32 МБ" });
        chunks.push(chunk);
      }
      if (!size) return send(res, 400, { error: "Пустой файл" });
      const id = randomBytes(12).toString("hex");
      const ext = path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 8);
      const stored = `${id}${ext}`;
      const folder = chatFilesDir();
      await mkdir(folder, { recursive: true });
      await writeFile(path.join(folder, stored), Buffer.concat(chunks));
      return send(res, 200, { id: stored, name, mime, size, path: `/api/chat-files/${stored}` });
    }

    if (req.method === "GET" && url.pathname.startsWith("/api/chat-files/")) {
      const stored = path.basename(url.pathname);
      if (!/^[a-f0-9]{8,}(\.[a-z0-9]+)?$/i.test(stored)) return send(res, 404, { error: "Файл не найден" });
      const data = await readFirst([
        path.join(chatFilesDir(), stored),
        path.join(dir, "chat-files", stored),
        path.join(filesRoot(), "chat-files", stored),
      ]);
      if (!data) return send(res, 404, { error: "Файл не найден" });
      const ext = path.extname(stored).toLowerCase();
      const image = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"].includes(ext);
      const types = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".gif": "image/gif",
        ".webp": "image/webp",
        ".bmp": "image/bmp",
        ".pdf": "application/pdf",
        ".txt": "text/plain",
      };
      const downloadName = String(url.searchParams.get("name") || stored).replace(/[\r\n"]/g, "");
      res.writeHead(200, {
        "content-type": types[ext] || "application/octet-stream",
        "content-length": data.length,
        "content-disposition": `${image ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
        "access-control-allow-origin": "*",
        "cache-control": "private, max-age=3600",
      });
      res.end(data);
      return;
    }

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
      if (!allows(user, "update.upload")) return send(res, 403, { error: "Нет права загружать обновление" });
      const version = String(req.headers["x-app-version"] || "").trim();
      if (!version) return send(res, 400, { error: "Нет версии" });
      let folder = path.join(filesRoot(), "updates");
      try {
        await mkdir(folder, { recursive: true });
      } catch (error) {
        console.error("Папка обновлений недоступна, пишу рядом с сервером", error);
        folder = path.join(dir, "updates");
        await mkdir(folder, { recursive: true });
      }
      const dest = path.join(folder, "ManagerCM.exe");
      const part = `${dest}.part`;
      const size = await writeStream(req, part, 800 * 1024 * 1024);
      if (!size) {
        await rm(part, { force: true });
        return send(res, 400, { error: "Пустой файл" });
      }
      try {
        await rename(part, dest);
      } catch {
        await copyFile(part, dest);
        await rm(part, { force: true });
      }
      const meta = { version, size, at: new Date().toISOString() };
      await writeFile(path.join(folder, "version.json"), JSON.stringify(meta));
      console.log(`Обновление ${version}: ${size} байт → ${dest}`);
      return send(res, 200, meta);
    }

    if (req.method === "GET" && url.pathname === "/api/instruction") {
      const meta = await readInstructionMeta();
      return send(res, 200, meta);
    }

    if (req.method === "GET" && url.pathname === "/api/instruction/file") {
      const found = await findInstruction();
      if (!found) return send(res, 404, { error: "Инструкция ещё не загружена" });
      const info = await stat(found.file);
      const name = found.meta.name || "instruction";
      res.writeHead(200, {
        "content-type": "application/octet-stream",
        "content-length": info.size,
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
        "access-control-allow-origin": "*",
        "access-control-expose-headers": "content-disposition",
      });
      createReadStream(found.file).pipe(res);
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/instruction") {
      if (!allows(user, "instruction.upload")) return send(res, 403, { error: "Нет права загружать инструкцию" });
      let rawName = "instruction";
      try {
        rawName = decodeURIComponent(String(req.headers["x-file-name"] || "instruction"));
      } catch {
        rawName = "instruction";
      }
      const name = rawName.replace(/[\\/:*?"<>|]/g, "_").replace(/[\r\n]/g, "").slice(0, 120) || "instruction";
      let folder = path.join(filesRoot(), "instruction");
      try {
        await mkdir(folder, { recursive: true });
      } catch (error) {
        console.error("Папка инструкции недоступна, пишу рядом с сервером", error);
        folder = path.join(dir, "instruction");
        await mkdir(folder, { recursive: true });
      }
      const dest = path.join(folder, "file");
      const part = `${dest}.part`;
      const size = await writeStream(req, part, 40 * 1024 * 1024);
      if (!size) {
        await rm(part, { force: true });
        return send(res, 400, { error: "Пустой файл" });
      }
      try {
        await rename(part, dest);
      } catch {
        await copyFile(part, dest);
        await rm(part, { force: true });
      }
      const meta = { name, size, at: new Date().toISOString() };
      await writeFile(path.join(folder, "meta.json"), JSON.stringify(meta));
      return send(res, 200, meta);
    }

    if (req.method === "POST" && url.pathname === "/api/templates") {
      if (!allows(user, "type.edit")) return send(res, 403, { error: "Нет права менять типы" });
      const id = String(req.headers["x-type-id"] || "").replace(/[^\w-]/g, "").slice(0, 80);
      if (!id) return send(res, 400, { error: "Нет типа" });
      let rawName = "file";
      try {
        rawName = decodeURIComponent(String(req.headers["x-file-name"] || "file"));
      } catch {
        rawName = "file";
      }
      const ext = path.extname(rawName).toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 8) || ".bin";
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 200 * 1024 * 1024) return send(res, 413, { error: "Образец больше 200 МБ" });
        chunks.push(chunk);
      }
      if (!size) return send(res, 400, { error: "Пустой файл" });
      const folder = path.join(filesRoot(), "templates");
      await mkdir(folder, { recursive: true });
      const stored = `${id}${ext}`;
      const names = await readdir(folder).catch(() => []);
      for (const name of names) {
        if (name.startsWith(`${id}.`) && name !== stored) await rm(path.join(folder, name), { force: true });
      }
      await writeFile(path.join(folder, stored), Buffer.concat(chunks));
      return send(res, 200, { path: `/api/templates/${stored}` });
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
      if (allows(user, "settings.edit")) {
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
    const message = status === 413 ? "Запрос слишком большой" : error instanceof Error && error.message ? error.message : "Ошибка сервера";
    console.error(error);
    if (!res.headersSent) send(res, status, { error: message });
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

function cleanAttachments(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const file = String(item.path || "");
    if (!/^\/api\/chat-files\/[a-z0-9]+(?:\.[a-z0-9]+)?$/i.test(file)) continue;
    out.push({
      id: String(item.id || path.basename(file)).slice(0, 80),
      name: String(item.name || "файл").slice(0, 120),
      path: file,
      mime: String(item.mime || "").slice(0, 80),
      size: Number(item.size) || 0,
    });
    if (out.length >= 8) break;
  }
  return out;
}

const USER_ACCESS = [
  "tab.home",
  "tab.projects",
  "tab.files",
  "tab.chat",
  "tab.storage",
  "tab.settings",
  "project.create",
  "project.edit",
  "project.archive",
  "comment.write",
  "chat.send",
  "board.team",
];

const ACCESS_KEYS = [
  "tab.home", "tab.projects", "tab.files", "tab.chat", "tab.storage", "tab.settings",
  "project.create", "project.edit", "project.type", "project.groups", "project.working", "project.cover", "project.version", "project.duplicate",
  "project.archive", "project.move", "project.delete", "comment.write", "comment.delete",
  "chat.send", "chat.moderate", "board.team", "board.moderate",
  "vault.edit", "vault.import", "vault.delete",
  "settings.folders", "settings.programs", "program.add", "settings.covers", "settings.tags", "settings.icons", "settings.canvas",
  "type.edit", "user.edit", "role.edit", "update.upload", "instruction.upload", "settings.edit",
];

const IMPLIED = {
  "settings.edit": ["settings.folders", "settings.programs", "program.add", "settings.covers", "settings.tags", "settings.icons", "settings.canvas", "instruction.upload", "role.edit"],
  "project.edit": ["project.type", "project.groups", "project.working", "project.cover", "project.version"],
  "project.create": ["project.duplicate"],
  "vault.edit": ["vault.import", "vault.delete"],
  "user.edit": ["role.edit"],
};

function allows(tokenUser, key) {
  if (!tokenUser) return false;
  const person = (db.people || []).find((item) => item && item.id === tokenUser.id) || tokenUser;
  if (person.role === "admin") return true;
  const roles = Array.isArray(db.settings?.roles) ? db.settings.roles : [];
  const custom = roles.find((item) => item && item.id === person.role);
  const list = Array.isArray(custom?.access) ? custom.access : person.role === "user" ? USER_ACCESS : [];
  if (list.includes(key)) return true;
  return Object.entries(IMPLIED).some(([parent, kids]) => kids.includes(key) && list.includes(parent));
}

function cleanRoles(list) {
  if (!Array.isArray(list)) return [];
  const keys = new Set(ACCESS_KEYS);
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const id = String(item.id || "").replace(/[^\w.-]/g, "").slice(0, 40);
    if (!id || id === "admin") continue;
    const name = String(item.name || id).trim().slice(0, 40);
    const access = [...new Set((Array.isArray(item.access) ? item.access : []).map(String).filter((key) => keys.has(key)))];
    out.push({ id, name, access });
    if (out.length >= 40) break;
  }
  return out;
}

function cleanGroups(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const id = String(item.id || "").replace(/[^\w.-]/g, "").slice(0, 40);
    if (!id) continue;
    const name = String(item.name || "Группа").trim().slice(0, 40) || "Группа";
    const memberIds = [...new Set((Array.isArray(item.memberIds) ? item.memberIds : []).map((memberId) => String(memberId || "")).filter(Boolean))].slice(0, 80);
    out.push({ id, name, memberIds });
    if (out.length >= 40) break;
  }
  return out;
}

function applyOp(op, user) {
  if (op?.bucket === "settings") {
    if (!op.value || typeof op.value !== "object") return null;
    const previous = db.settings || {};
    const keepLocal = {
      appPaths: previous.appPaths,
      theme: previous.theme,
      accent: previous.accent,
      customAccent: previous.customAccent,
    };
    if (!allows(user, "settings.edit")) {
      const next = { ...previous, ...keepLocal };
      let changed = false;
      const mark = () => {
        changed = true;
      };
      if (allows(user, "settings.folders")) {
        if (typeof op.value.folderPattern === "string") {
          next.folderPattern = op.value.folderPattern;
          mark();
        }
        if (typeof op.value.archivePath === "string") {
          next.archivePath = op.value.archivePath.trim();
          mark();
        }
        if (typeof op.value.filesPath === "string" && op.value.filesPath.trim()) {
          next.filesPath = op.value.filesPath.trim();
          mark();
        }
        if (typeof op.value.chatPath === "string" && op.value.chatPath.trim()) {
          next.chatPath = op.value.chatPath.trim();
          mark();
        }
        if (typeof op.value.openOnCreate === "boolean") {
          next.openOnCreate = op.value.openOnCreate;
          mark();
        }
      }
      if (allows(user, "settings.programs")) {
        if (op.value.appEnabled && typeof op.value.appEnabled === "object") {
          next.appEnabled = op.value.appEnabled;
          mark();
        }
        if (Array.isArray(op.value.workExtOrder)) {
          next.workExtOrder = op.value.workExtOrder;
          mark();
        }
      }
      if (allows(user, "program.add") && Array.isArray(op.value.extraPrograms)) {
        next.extraPrograms = op.value.extraPrograms;
        mark();
      }
      if (allows(user, "settings.covers") && Array.isArray(op.value.coverRules)) {
        next.coverRules = op.value.coverRules;
        mark();
      }
      if (allows(user, "settings.icons")) {
        if (Array.isArray(op.value.icons)) {
          next.icons = op.value.icons;
          mark();
        }
        if (op.value.fileIcons && typeof op.value.fileIcons === "object") {
          next.fileIcons = op.value.fileIcons;
          mark();
        }
      }
      if (allows(user, "settings.canvas")) {
        if (Array.isArray(op.value.canvasPresets)) {
          next.canvasPresets = op.value.canvasPresets;
          mark();
        }
        if (typeof op.value.canvasPresetId === "string") {
          next.canvasPresetId = op.value.canvasPresetId;
          mark();
        }
      }
      if (Array.isArray(op.value.tagCatalog)) {
        next.tagCatalog = allows(user, "settings.tags")
          ? cleanTagList(op.value.tagCatalog)
          : cleanTagList([...(previous.tagCatalog || []), ...op.value.tagCatalog]);
        mark();
      }
      if ((allows(user, "role.edit") || allows(user, "user.edit")) && Array.isArray(op.value.roles)) {
        next.roles = cleanRoles(op.value.roles);
        mark();
      }
      if (allows(user, "user.edit") && Array.isArray(op.value.groups)) {
        next.groups = cleanGroups(op.value.groups);
        mark();
      }
      if (!changed) return null;
      if (!allows(user, "settings.folders")) {
        next.archivePath = previous.archivePath || "";
        next.filesPath = previous.filesPath || "";
        next.chatPath = previous.chatPath || "";
      }
      db.settings = next;
      return { kind: "put", bucket: "settings", id: "settings", value: sharedSettings(db.settings) };
    }
    const next = {
      ...previous,
      ...op.value,
      ...keepLocal,
    };
    if (typeof op.value.archivePath === "string" && op.value.archivePath.trim()) next.archivePath = op.value.archivePath.trim();
    else next.archivePath = previous.archivePath || "";
    if (typeof op.value.filesPath === "string" && op.value.filesPath.trim()) next.filesPath = op.value.filesPath.trim();
    else if (previous.filesPath) next.filesPath = previous.filesPath;
    if (typeof op.value.chatPath === "string" && op.value.chatPath.trim()) next.chatPath = op.value.chatPath.trim();
    else if (previous.chatPath) next.chatPath = previous.chatPath;
    if (Array.isArray(op.value.tagCatalog)) next.tagCatalog = cleanTagList(op.value.tagCatalog);
    if (Array.isArray(op.value.coverRules)) next.coverRules = op.value.coverRules;
    if (Array.isArray(op.value.extraPrograms)) next.extraPrograms = op.value.extraPrograms;
    if (Array.isArray(op.value.icons)) next.icons = op.value.icons;
    if (op.value.fileIcons && typeof op.value.fileIcons === "object") next.fileIcons = op.value.fileIcons;
    if (Array.isArray(op.value.roles)) next.roles = cleanRoles(op.value.roles);
    if (Array.isArray(op.value.groups)) next.groups = cleanGroups(op.value.groups);
    db.settings = next;
    return { kind: "put", bucket: "settings", id: "settings", value: sharedSettings(db.settings) };
  }
  const buckets = ["people", "vaults", "types", "projects", "messages", "notes"];
  if (!op || !buckets.includes(op.bucket) || (op.kind !== "put" && op.kind !== "del")) return null;
  if (op.bucket === "messages") return null;
  if (op.bucket === "types" && !allows(user, "type.edit")) return null;
  if (op.bucket === "vaults") {
    const key = op.kind === "del" ? "vault.delete" : "vault.edit";
    if (!allows(user, key)) return null;
  }
  if (op.bucket === "messages" && !allows(user, "chat.send")) return null;
  const id = String(op.id || "");
  if (!id) return null;
  if (op.bucket === "projects") {
    const prevProject = (db.projects || []).find((item) => item && item.id === id);
    const allowed = op.kind === "del"
      ? allows(user, "project.delete")
      : prevProject
        ? allows(user, "project.edit") || allows(user, "project.archive") || allows(user, "project.move") || allows(user, "comment.write") || allows(user, "comment.delete")
        : allows(user, "project.create");
    if (!allowed) return null;
  }
  if (!Array.isArray(db[op.bucket])) db[op.bucket] = [];
  if (op.kind === "del") {
    if (op.bucket === "messages") {
      const prev = db.messages.find((item) => item && item.id === id);
      if (prev && prev.fromId !== user.id && user.role !== "admin") return null;
    }
    if (op.bucket === "notes") {
      const prev = db.notes.find((item) => item && item.id === id);
      if (!prev && !allows(user, "board.team")) return null;
      if (prev && prev.userId !== user.id && !allows(user, "board.moderate")) return null;
    }
    db[op.bucket] = db[op.bucket].filter((item) => item && item.id !== id);
    return { kind: "del", bucket: op.bucket, id };
  }
  let value = op.value && typeof op.value === "object" ? { ...op.value, id } : { id };
  if (op.bucket === "projects") value = withoutEmbeddedCovers([value])[0];
  if (op.bucket === "messages") {
    if (!String(db.settings?.chatPath || "").trim()) return null;
    const prev = db.messages.find((item) => item && item.id === id);
    const attachments = cleanAttachments(value.attachments);
    if (prev) {
      if (prev.fromId !== user.id && user.role !== "admin") return null;
      const text = String(value.text ?? prev.text ?? "").slice(0, 2000);
      if (!text.trim() && !(prev.attachments || []).length && !prev.projectId) return null;
      value = { ...prev, id, text, editedAt: new Date().toISOString() };
    } else {
      value = {
        id,
        fromId: user.id,
        toId: String(value.toId || ""),
        text: String(value.text || "").slice(0, 2000),
        projectId: value.projectId ? String(value.projectId) : null,
        createdAt: String(value.createdAt || new Date().toISOString()),
        editedAt: null,
        replyTo: value.replyTo ? String(value.replyTo) : null,
        attachments,
      };
      if (!value.toId || value.toId === user.id || (!value.text && !value.projectId && attachments.length === 0)) return null;
    }
  }
  if (op.bucket === "notes") {
    const prev = (db.notes || []).find((item) => item && item.id === id);
    if (!prev && !allows(user, "board.team")) return null;
    if (prev && prev.userId !== user.id && !allows(user, "board.moderate")) return null;
    const text = String(value.text || "").trim().slice(0, 280);
    const day = String(value.day || "").slice(0, 10);
    if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    const allowed = new Set((Array.isArray(db.settings?.groups) ? db.settings.groups : []).map((group) => group && group.id).filter(Boolean));
    const groupIds = [...new Set((Array.isArray(value.groupIds) ? value.groupIds : []).map((item) => String(item || "")).filter((item) => allowed.has(item)))].slice(0, 12);
    const repeat = value.repeat === "day" || value.repeat === "week" || value.repeat === "month" || value.repeat === "year" ? value.repeat : "";
    const every = Math.min(99, Math.max(1, Math.round(Number(value.every) || 1)));
    const weekdays = [...new Set((Array.isArray(value.weekdays) ? value.weekdays : []).map((item) => Number(item)).filter((item) => item >= 0 && item <= 6))].slice(0, 7);
    const monthMode = value.monthMode === "weekday" ? "weekday" : "date";
    const until = /^\d{4}-\d{2}-\d{2}$/.test(String(value.until || "")) ? String(value.until).slice(0, 10) : "";
    const count = Math.min(999, Math.max(0, Math.round(Number(value.count) || 0)));
    const doneDays = [...new Set((Array.isArray(value.doneDays) ? value.doneDays : []).map((item) => String(item || "").slice(0, 10)).filter((item) => /^\d{4}-\d{2}-\d{2}$/.test(item)))].slice(0, 2000);
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value.time || "")) ? String(value.time) : "";
    const reminders = (Array.isArray(value.reminders) ? value.reminders : [])
      .map((item) => {
        const amount = Math.min(999, Math.max(1, Math.round(Number(item && item.amount) || 0)));
        const unit = item && (item.unit === "minute" || item.unit === "hour" || item.unit === "day") ? item.unit : "";
        return amount && unit ? { amount, unit } : null;
      })
      .filter(Boolean)
      .slice(0, 8);
    value = {
      id,
      day,
      kind: value.kind === "note" ? "note" : "task",
      text,
      done: Boolean(value.done),
      time,
      reminders,
      repeat,
      every: repeat ? every : 1,
      weekdays: repeat === "week" ? weekdays : [],
      monthMode: repeat === "month" ? monthMode : "date",
      until: repeat ? until : "",
      count: repeat ? count : 0,
      doneDays: repeat ? doneDays : [],
      scope: "team",
      groupIds,
      userId: prev?.userId || user.id,
      createdAt: String(prev?.createdAt || value.createdAt || new Date().toISOString()),
    };
  }
  if (op.bucket === "people") {
    const prev = db.people.find((item) => item.id === id);
    if (!allows(user, "user.edit") && prev?.id !== user.id) return null;
    const nextPassword = String(value.password || prev?.password || "");
    if (!prev && nextPassword.length < 4) return null;
    if (!nextPassword) return null;
    value.email = String(value.email || prev?.email || "").trim().toLowerCase();
    value.password = nextPassword;
    if (!allows(user, "user.edit") && prev) {
      value.name = prev.name;
      value.role = prev.role;
      value.title = prev.title;
      value.tone = prev.tone;
    }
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
server.requestTimeout = 0;
server.headersTimeout = 0;
server.timeout = 0;
server.listen(port, "0.0.0.0", () => {
  console.log(`Менеджер ЦМ сервер: http://0.0.0.0:${port}`);
  console.log(`Данные: ${dataFile}`);
  console.log("Вход: admin / admin");
});
