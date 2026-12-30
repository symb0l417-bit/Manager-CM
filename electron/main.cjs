const { app, BrowserWindow, shell, ipcMain, dialog, Notification } = require("electron");
const path = require("node:path");
const http = require("node:http");
const fsSync = require("node:fs");
const fs = require("node:fs/promises");
const { spawn, execFile } = require("node:child_process");
const cover = require("./cover.cjs");

const isDev = process.env.ELECTRON_DEV === "1";

let mainWindow = null;
let staticServer = null;

function appIcon() {
  const candidates = [
    path.join(process.resourcesPath, "icon.png"),
    path.join(__dirname, "../public/icon.png"),
  ];
  return candidates.find((file) => fsSync.existsSync(file));
}

function logFolder() {
  return process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(process.execPath);
}

function writeLog(message) {
  const folder = logFolder();
  const file = path.join(folder, "connection.log");
  const line = `${new Date().toISOString()}  ${String(message ?? "").replace(/[\r\n]+/g, " ").slice(0, 500)}\n`;
  try {
    if (fsSync.existsSync(file) && fsSync.statSync(file).size > 2 * 1024 * 1024) {
      fsSync.renameSync(file, path.join(folder, "connection.old.log"));
    }
    fsSync.appendFileSync(file, line);
  } catch (error) {
    console.error("Не удалось записать connection.log", error);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 720,
    title: "Менеджер ЦМ",
    icon: appIcon(),
    backgroundColor: "#f3efe8",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });
  setTimeout(() => {
    if (mainWindow && !mainWindow.isVisible()) mainWindow.show();
  }, 1500);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http")) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  if (isDev) {
    const devUrl = process.env.VELLUM_DEV_URL || "http://127.0.0.1:8090";
    mainWindow.loadURL(devUrl).catch((err) => {
      console.error("Failed to load dev server:", err);
    });
  } else if (staticServer) {
    mainWindow.loadURL(`http://127.0.0.1:${staticServer.address().port}/`).catch((err) => {
      console.error("Failed to load app:", err);
    });
  }

  mainWindow.webContents.on("did-fail-load", (_event, code, description) => {
    writeLog(`интерфейс не открылся  ${description} (${code})`);
    const html = `<body style="font-family:sans-serif;padding:32px;background:#f3efe8">
      <h1>Не удалось открыть интерфейс</h1>
      <p>${description} (${code})</p>
    </body>`;
    mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function safeJoin(root, ...parts) {
  const base = path.resolve(String(root || ""));
  const clean = parts
    .flatMap((part) => String(part).split(/[\\/]+/))
    .filter((part) => part && part !== "." && part !== "..");
  const target = path.resolve(base, ...clean);
  const prefix = base.endsWith(path.sep) ? base : base + path.sep;
  if (target !== base && !target.startsWith(prefix)) {
    throw new Error("Путь выходит за корень хранилища");
  }
  return target;
}

ipcMain.handle("fs:pick-directory", async () => {
  const result = await dialog.showOpenDialog({
    title: "Выберите папку хранилища",
    properties: ["openDirectory", "createDirectory"],
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle("fs:check-directory", async (_event, input) => {
  const target = String(input || "");
  if (!target) return { ok: false, error: "Путь пустой" };
  try {
    const stat = await fs.stat(target);
    if (!stat.isDirectory()) return { ok: false, error: "Это не папка" };
    return { ok: true };
  } catch (error) {
    const code = error && error.code;
    if (code === "ENOENT") return { ok: false, error: "Папка не найдена" };
    if (code === "EACCES" || code === "EPERM") return { ok: false, error: "Нет прав на эту папку" };
    return { ok: false, error: "Не удалось открыть папку" };
  }
});

function blankPsd(width = 1080, height = 1080, dpi = 72) {
  const w = Math.max(1, Math.min(8000, Number(width) || 1080));
  const h = Math.max(1, Math.min(8000, Number(height) || 1080));
  const density = Math.max(1, Math.min(2400, Number(dpi) || 72));
  const fixed = Math.round(density * 65536);
  const resolution = Buffer.alloc(16);
  resolution.writeUInt32BE(fixed, 0);
  resolution.writeUInt16BE(1, 4);
  resolution.writeUInt16BE(1, 6);
  resolution.writeUInt32BE(fixed, 8);
  resolution.writeUInt16BE(1, 12);
  resolution.writeUInt16BE(1, 14);
  const resource = Buffer.alloc(28);
  resource.write("8BIM", 0, "ascii");
  resource.writeUInt16BE(1005, 4);
  resource.writeUInt32BE(16, 8);
  resolution.copy(resource, 12);
  const header = Buffer.alloc(26);
  header.write("8BPS", 0, "ascii");
  header.writeUInt16BE(1, 4);
  header.writeUInt16BE(3, 12);
  header.writeUInt32BE(h, 14);
  header.writeUInt32BE(w, 18);
  header.writeUInt16BE(8, 22);
  header.writeUInt16BE(3, 24);
  const colorLength = Buffer.alloc(4);
  const resourceLength = Buffer.alloc(4);
  resourceLength.writeUInt32BE(resource.length, 0);
  const layerLength = Buffer.alloc(4);
  const compression = Buffer.alloc(2);
  const pixels = Buffer.alloc(w * h * 3, 255);
  return Buffer.concat([header, colorLength, resourceLength, resource, layerLength, compression, pixels]);
}

async function writeProjectFile(target, content, canvas) {
  if (target.toLowerCase().endsWith(".psd")) {
    await fs.writeFile(target, blankPsd(canvas?.width, canvas?.height, canvas?.dpi));
    return;
  }
  await fs.writeFile(target, String(content ?? ""), "utf8");
}

async function repairIfFakePsd(file) {
  if (!file.toLowerCase().endsWith(".psd")) return;
  const stat = await fs.stat(file);
  if (stat.size > 200) return;
  const head = Buffer.alloc(4);
  const handle = await fs.open(file, "r");
  await handle.read(head, 0, 4, 0);
  await handle.close();
  if (head.toString("ascii") === "8BPS") return;
  await fs.writeFile(file, blankPsd());
}

ipcMain.handle("fs:scan-projects", async (event, input) => {
  const root = typeof input === "string" ? input : String(input?.root || "");
  const mode = input && input.mode === "nested" ? "nested" : "flat";
  const dir = path.normalize(root.trim());
  const progress = (seen) => {
    try {
      event.sender.send("fs:scan-progress", seen);
    } catch {
      /* окно закрыто */
    }
  };
  async function readLevel(folder) {
    const names = await fs.readdir(folder);
    const files = [];
    const dirs = [];
    for (const name of names) {
      if (!name || name.startsWith(".")) continue;
      const full = path.join(folder, name);
      let stat;
      try {
        stat = await fs.stat(full);
      } catch {
        continue;
      }
      if (stat.isDirectory()) dirs.push({ name, full, stat });
      else if (stat.isFile()) files.push(name);
    }
    return { files, dirs };
  }
  async function versionsOf(dirs) {
    const versions = [];
    const rest = [];
    for (const sub of dirs) {
      if (/^v\d+/i.test(sub.name)) {
        const versionFiles = (await fs.readdir(sub.full)).filter((name) => name && !name.startsWith("."));
        versions.push({ label: sub.name, files: versionFiles.map((name) => path.join(sub.name, name)) });
      } else rest.push(sub);
    }
    return { versions, rest };
  }
  const imageExt = [".png", ".jpg", ".jpeg", ".webp", ".gif"];
  const imagesOf = (names) => names.filter((name) => imageExt.some((ext) => name.toLowerCase().endsWith(ext)));
  async function describe(entry, name) {
    const inner = await readLevel(entry.full);
    const { versions } = await versionsOf(inner.dirs);
    return {
      name,
      files: inner.files,
      images: imagesOf(inner.files),
      versions,
      updatedAt: entry.stat.mtime.toISOString(),
    };
  }
  try {
    const top = await readLevel(dir);
    const folders = [];
    for (const entry of top.dirs) {
      if (mode === "nested") {
        const inner = await readLevel(entry.full);
        const { versions, rest } = await versionsOf(inner.dirs);
        if (rest.length) {
          for (const sub of rest) {
            folders.push(await describe(sub, path.join(entry.name, sub.name)));
            progress(folders.length);
          }
          continue;
        }
        folders.push({
          name: entry.name,
          files: inner.files,
          images: imagesOf(inner.files),
          versions,
          updatedAt: entry.stat.mtime.toISOString(),
        });
        progress(folders.length);
        continue;
      }
      folders.push(await describe(entry, entry.name));
      progress(folders.length);
    }
    folders.sort((a, b) => a.name.localeCompare(b.name, "ru"));
    return { ok: true, folders };
  } catch (error) {
    const code = error && error.code;
    if (code === "ENOENT") return { ok: false, error: "Папка не найдена: " + dir };
    if (code === "EACCES" || code === "EPERM") return { ok: false, error: "Нет прав на папку: " + dir };
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось прочитать папку" };
  }
});

ipcMain.handle("fs:take-folders", async (_event, input) => {
  const root = path.resolve(String(input?.root || ""));
  const sources = Array.isArray(input?.paths) ? input.paths : [];
  if (!root) return { ok: false, error: "Не указано хранилище" };
  const names = [];
  try {
    await fs.mkdir(root, { recursive: true });
    for (const raw of sources) {
      const source = path.resolve(String(raw || ""));
      if (!source || source === root) continue;
      let stat;
      try {
        stat = await fs.stat(source);
      } catch {
        continue;
      }
      if (!stat.isDirectory()) continue;
      if (root.startsWith(source + path.sep)) continue;
      const rel = path.relative(root, source);
      const inside = Boolean(rel) && !rel.startsWith("..") && !path.isAbsolute(rel);
      if (inside) {
        names.push(rel);
        continue;
      }
      const leaf = path.basename(source);
      let base = leaf;
      let dest = path.join(root, base);
      let index = 2;
      while (true) {
        try {
          await fs.access(dest);
          base = `${leaf}-${index}`;
          dest = path.join(root, base);
          index += 1;
        } catch {
          break;
        }
      }
      await fs.cp(source, dest, { recursive: true });
      names.push(base);
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось скопировать папки" };
  }
  if (!names.length) return { ok: false, error: "Нужны папки" };
  return { ok: true, names };
});

ipcMain.handle("fs:list-dir", async (_event, input) => {
  const dir = safeJoin(String(input?.root || ""), String(input?.folder || ""));
  async function walk(current, rel) {
    const entries = await fs.readdir(current, { withFileTypes: true });
    const out = [];
    for (const entry of entries) {
      const nextRel = rel ? path.join(rel, entry.name) : entry.name;
      if (entry.isDirectory()) {
        out.push({
          name: entry.name,
          relative: nextRel,
          kind: "dir",
          children: await walk(path.join(current, entry.name), nextRel),
        });
      } else {
        const stat = await fs.stat(path.join(current, entry.name));
        out.push({ name: entry.name, relative: nextRel, kind: "file", size: stat.size });
      }
    }
    out.sort((a, b) => Number(a.kind === "file") - Number(b.kind === "file") || a.name.localeCompare(b.name));
    return out;
  }
  try {
    return { ok: true, entries: await walk(dir, "") };
  } catch {
    return { ok: false, error: "Папка проекта не найдена на диске" };
  }
});

ipcMain.handle("fs:copy-version", async (_event, input) => {
  const root = String(input?.root || "");
  const folder = String(input?.folder || "");
  const label = String(input?.label || "v01");
  const files = Array.isArray(input?.files) ? input.files : [];
  const copied = [];
  for (const file of files) {
    const relative = String(file || "");
    const base = path.basename(relative.replace(/\\/g, "/"));
    if (!base || base === "." || base === "..") continue;
    const src = safeJoin(root, folder, relative);
    const dest = safeJoin(root, folder, label, base);
    try {
      await fs.access(src);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.copyFile(src, dest);
      copied.push(path.join(label, base));
    } catch {
      return { ok: false, error: `Исходный файл не найден: ${base}`, files: copied };
    }
  }
  if (copied.length === 0) return { ok: false, error: "Нечего копировать" };
  return { ok: true, files: copied };
});

ipcMain.handle("fs:move-folder", async (event, input) => {
  const send = (percent, label) => {
    if (!event.sender.isDestroyed()) event.sender.send("fs:move-progress", { percent, label });
  };
  const folder = String(input?.folder || "");
  const toRoot = String(input?.archive || "");
  if (!toRoot) return { ok: false, error: "Укажите папку архива в настройках" };
  if (!folder) return { ok: false, error: "У проекта нет имени папки" };
  let from;
  try {
    from = safeJoin(String(input?.root || ""), folder);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Некорректный путь проекта" };
  }
  const to = path.join(toRoot, folder);
  await fs.mkdir(toRoot, { recursive: true });
  try {
    await fs.access(to);
    return { ok: false, error: "В месте назначения уже есть папка с таким именем" };
  } catch {
    /* free */
  }
  try {
    await fs.access(from);
  } catch {
    await fs.mkdir(to, { recursive: true });
    send(100, folder);
    return { ok: true, created: true };
  }
  send(5, folder);
  try {
    await fs.rename(from, to);
    send(100, folder);
    return { ok: true };
  } catch (error) {
    const code = error && error.code;
    if (code === "EXDEV" || code === "EPERM" || code === "EBUSY") {
      const files = [];
      async function walk(current, rel) {
        const entries = await fs.readdir(current, { withFileTypes: true });
        for (const entry of entries) {
          const next = rel ? path.join(rel, entry.name) : entry.name;
          if (entry.isDirectory()) await walk(path.join(current, entry.name), next);
          else files.push(next);
        }
      }
      await walk(from, "");
      let done = 0;
      for (const relative of files) {
        const source = path.join(from, relative);
        const target = path.join(to, relative);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.copyFile(source, target);
        done += 1;
        send(Math.round((done / Math.max(files.length, 1)) * 90), relative);
      }
      try {
        await fs.rm(from, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
      } catch (removeError) {
        await fs.rm(to, { recursive: true, force: true }).catch(() => undefined);
        return {
          ok: false,
          error: removeError instanceof Error ? removeError.message : "Исходная папка не удалилась, копирование отменено",
        };
      }
      try {
        await fs.access(from);
        await fs.rm(to, { recursive: true, force: true }).catch(() => undefined);
        return { ok: false, error: "Исходная папка осталась на месте, перенос отменён" };
      } catch {
        send(100, folder);
        return { ok: true };
      }
    }
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось перенести папку" };
  }
});

async function writeSample(target, file) {
  const copyFrom = String(file?.copyFrom || "");
  const downloadUrl = String(file?.downloadUrl || "");
  if (!copyFrom && !downloadUrl) return false;
  let downloadError = "";
  if (downloadUrl) {
    try {
      const response = await fetch(downloadUrl);
      if (!response.ok) throw new Error("Не удалось скачать образец");
      const data = Buffer.from(await response.arrayBuffer());
      if (!data.length) throw new Error("Образец пустой");
      await fs.writeFile(target, data);
      return true;
    } catch (error) {
      downloadError = error instanceof Error ? error.message : "Не удалось скачать образец";
      if (!copyFrom) throw new Error(downloadError);
    }
  }
  try {
    await fs.copyFile(copyFrom, target);
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не удалось скопировать образец";
    throw new Error(downloadError ? `${downloadError}. ${message}` : message);
  }
}

ipcMain.handle("fs:write-tree", async (_event, input) => {
  const root = String(input?.root || "");
  const folder = String(input?.folder || "project");
  const files = Array.isArray(input?.files) ? input.files : [];
  const dir = safeJoin(root, folder);
  await fs.mkdir(dir, { recursive: true });
  for (const file of files) {
    const relative = String(file?.relative || "file.txt");
    const target = safeJoin(dir, relative);
    await fs.mkdir(path.dirname(target), { recursive: true });
    const copied = await writeSample(target, file);
    if (!copied) await writeProjectFile(target, file?.content, input?.canvas);
  }
  return dir;
});

function rendererRoot() {
  const candidates = [
    path.join(process.resourcesPath, "renderer"),
    path.join(__dirname, "../dist-electron"),
  ];
  for (const dir of candidates) {
    if (fsSync.existsSync(path.join(dir, "index.html"))) return dir;
  }
  return candidates[0];
}

function serveChatAsset(url, res) {
  if (url.pathname !== "/chat-asset") return false;
  try {
    const root = url.searchParams.get("root") || "";
    const folder = url.searchParams.get("folder") || "";
    const name = path.basename(url.searchParams.get("name") || "");
    if (!root || !folder || !name || name === "messages.json" || name.startsWith(".")) {
      res.writeHead(404);
      res.end();
      return true;
    }
    const file = safeJoin(safeJoin(root, folder), name);
    const info = fsSync.statSync(file);
    if (!info.isFile()) {
      res.writeHead(404);
      res.end();
      return true;
    }
    const ext = path.extname(file).toLowerCase();
    const kinds = {
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".gif": "image/gif",
      ".webp": "image/webp",
      ".bmp": "image/bmp",
      ".pdf": "application/pdf",
      ".txt": "text/plain; charset=utf-8",
    };
    res.writeHead(200, {
      "content-type": kinds[ext] || "application/octet-stream",
      "content-length": info.size,
      "access-control-allow-origin": "*",
      "cache-control": "no-cache",
    });
    fsSync.createReadStream(file).pipe(res);
  } catch {
    if (!res.headersSent) {
      res.writeHead(404);
      res.end();
    }
  }
  return true;
}

function startStatic() {
  const root = rendererRoot();
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".json": "application/json",
    ".woff2": "font/woff2",
  };
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      if (serveChatAsset(url, res)) return;
      let pathname = decodeURIComponent(url.pathname);
      if (pathname === "/") pathname = "/index.html";
      pathname = pathname.replace(/^[/\\]+/, "");
      const filePath = path.normalize(path.join(root, pathname));
      const prefix = root.endsWith(path.sep) ? root : root + path.sep;
      if (filePath !== root && !filePath.startsWith(prefix)) {
        res.writeHead(403);
        res.end("forbidden");
        return;
      }
      fsSync.readFile(filePath, (error, data) => {
        if (error) {
          res.writeHead(404);
          res.end("not found");
          return;
        }
        res.writeHead(200, { "content-type": types[path.extname(filePath).toLowerCase()] || "application/octet-stream" });
        res.end(data);
      });
    });
    server.once("error", reject);
    server.listen(47321, "127.0.0.1", () => resolve(server));
  });
}

app.whenReady().then(async () => {
  writeLog(`старт  версия ${app.getVersion()}  лог ${path.join(logFolder(), "connection.log")}`);
  if (!isDev) staticServer = await startStatic();
  else {
    await new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        const url = new URL(req.url || "/", "http://127.0.0.1");
        if (serveChatAsset(url, res)) return;
        res.writeHead(404);
        res.end();
      });
      server.once("error", reject);
      server.listen(47321, "127.0.0.1", () => resolve());
    });
  }
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

ipcMain.handle("app:pick-file", async () => {
  const result = await dialog.showOpenDialog({
    title: "Выберите файл",
    properties: ["openFile"],
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle("app:notify", (_event, input) => {
  if (!Notification.isSupported()) return { ok: false };
  const title = String(input?.title || "Менеджер ЦМ").slice(0, 80);
  const body = String(input?.body || "").slice(0, 180);
  const note = new Notification({ title, body });
  note.on("click", () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });
  note.show();
  return { ok: true };
});

ipcMain.handle("fs:duplicate-folder", async (_event, input) => {
  const root = String(input?.root || "");
  const fromName = String(input?.from || "");
  const toName = String(input?.to || "");
  let from;
  let to;
  try {
    from = safeJoin(root, fromName);
    to = safeJoin(root, toName);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Некорректный путь" };
  }
  try {
    await fs.access(from);
  } catch {
    return { ok: false, error: "Папка проекта не найдена" };
  }
  try {
    await fs.access(to);
    return { ok: false, error: "Такая папка уже есть" };
  } catch {
    /* free */
  }
  try {
    await fs.cp(from, to, { recursive: true, errorOnExist: true });
    return { ok: true };
  } catch (error) {
    await fs.rm(to, { recursive: true, force: true }).catch(() => undefined);
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось скопировать папку" };
  }
});

ipcMain.handle("app:open-folder", async (_event, folder) => {
  const target = String(folder || "");
  if (!target) return { ok: false, error: "Папка не указана" };
  try {
    const info = await fs.stat(target);
    if (!info.isDirectory()) return { ok: false, error: "Это не папка" };
  } catch {
    return { ok: false, error: "Папка не найдена" };
  }
  const result = await shell.openPath(target);
  return result ? { ok: false, error: result } : { ok: true };
});

let installedCache = null;

ipcMain.handle("app:installed-programs", async () => {
  if (process.platform !== "win32") return { ok: false, error: "Список программ доступен в Windows", programs: [] };
  if (installedCache) return { ok: true, programs: installedCache };
  const script = `
$ProgressPreference = 'SilentlyContinue'
$OutputEncoding = [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$ErrorActionPreference = 'SilentlyContinue'
$out = @{}
$keys = @(
  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
Get-ItemProperty $keys | ForEach-Object {
  $name = [string]$_.DisplayName
  if (-not $name) { return }
  $icon = [string]$_.DisplayIcon
  $exe = ''
  if ($icon) {
    $exe = $icon.Trim().Trim('"')
    $exe = ($exe -split ',')[0].Trim().Trim('"')
  }
  if ($exe -notmatch '\\.exe$') { return }
  if (-not (Test-Path -LiteralPath $exe)) { return }
  $out[$exe.ToLower()] = @{ name = $name; path = $exe }
}
$menus = @(
  "$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs",
  "$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs"
)
$shell = New-Object -ComObject WScript.Shell
foreach ($menu in $menus) {
  if (-not (Test-Path -LiteralPath $menu)) { continue }
  Get-ChildItem -LiteralPath $menu -Filter *.lnk -Recurse | ForEach-Object {
    try {
      $target = [string]$shell.CreateShortcut($_.FullName).TargetPath
      if ($target -match '\\.exe$' -and (Test-Path -LiteralPath $target)) {
        $key = $target.ToLower()
        if (-not $out.ContainsKey($key)) { $out[$key] = @{ name = $_.BaseName; path = $target } }
      }
    } catch {}
  }
}
@($out.Values | Sort-Object name) | ConvertTo-Json -Compress
`;
  return await new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { timeout: 25000, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
      (error, stdout) => {
        if (error) {
          resolve({ ok: false, error: "Не удалось прочитать список программ", programs: [] });
          return;
        }
        try {
          const raw = String(stdout || "").replace(/^\uFEFF/, "").trim();
          const parsed = raw ? JSON.parse(raw) : [];
          const list = (Array.isArray(parsed) ? parsed : [parsed])
            .map((item) => ({ name: String(item?.name || "").trim().slice(0, 80), path: String(item?.path || "").trim() }))
            .filter((item) => item.name && item.path);
          installedCache = list;
          resolve({ ok: true, programs: list });
        } catch {
          resolve({ ok: false, error: "Не удалось прочитать список программ", programs: [] });
        }
      },
    );
  });
});

ipcMain.handle("app:pick-program", async () => {
  const result = await dialog.showOpenDialog({
    title: "Выберите программу",
    properties: ["openFile"],
    filters: [{ name: "Программа", extensions: ["exe", "app", "bat", "cmd"] }],
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle("app:open-default", async (_event, file) => {
  const target = String(file || "");
  if (!target) return { ok: false, error: "Файл не указан" };
  try {
    await fs.access(target);
  } catch {
    return { ok: false, error: "Файл не найден на диске" };
  }
  const result = await shell.openPath(target);
  return result ? { ok: false, error: result } : { ok: true };
});

ipcMain.handle("app:open", async (_event, input) => {
  const program = String(input?.program || "");
  const file = String(input?.file || "");
  if (!program) return { ok: false, error: "Укажите путь к программе в настройках" };
  try {
    await fs.access(program);
  } catch {
    return { ok: false, error: "Программа по этому пути не найдена" };
  }
  if (file) {
    try {
      await fs.access(file);
    } catch {
      return { ok: false, error: "Файл проекта ещё не создан на диске. Сначала создайте папку." };
    }
    try {
      await repairIfFakePsd(file);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Не удалось подготовить PSD" };
    }
  }
  return await new Promise((resolve) => {
    const child = spawn(program, file ? [file] : [], {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
    });
    let settled = false;
    child.once("error", (error) => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, error: error.message || "Не удалось запустить программу" });
    });
    child.once("spawn", () => {
      if (settled) return;
      settled = true;
      child.unref();
      resolve({ ok: true });
    });
  });
});
ipcMain.handle("ps:export", async (_event, program) => {
  const exe = String(program || "");
  if (!exe) return { ok: false, error: "Укажите путь к Photoshop в настройках" };
  try {
    await fs.access(exe);
  } catch {
    return { ok: false, error: "Photoshop по этому пути не найден" };
  }
  const os = require("node:os");
  const stamp = Date.now();
  const out = path.join(os.tmpdir(), `vellum-frame-${stamp}.png`);
  const script = path.join(os.tmpdir(), `vellum-export-${stamp}.jsx`);
  const jsOut = out.replace(/\\/g, "/");
  const jsx = [
    "#target photoshop",
    "app.displayDialogs = DialogModes.NO;",
    "if (app.documents.length === 0) { throw new Error('Нет открытого документа'); }",
    "var src = app.activeDocument;",
    "var dup = src.duplicate();",
    "dup.flatten();",
    `var file = new File(${JSON.stringify(jsOut)});`,
    "var opts = new PNGSaveOptions();",
    "dup.saveAs(file, opts, true);",
    "dup.close(SaveOptions.DONOTSAVECHANGES);",
  ].join("\n");
  await fs.writeFile(script, jsx, "utf8");
  await new Promise((resolve, reject) => {
    const child = spawn(exe, ["-r", script], { detached: true, stdio: "ignore", windowsHide: false });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  }).catch((error) => ({ failed: error }));
  const started = Date.now();
  while (Date.now() - started < 20000) {
    try {
      const stat = await fs.stat(out);
      if (stat.size > 32) {
        const data = await fs.readFile(out);
        return { ok: true, dataUrl: `data:image/png;base64,${data.toString("base64")}` };
      }
    } catch {
      /* file not ready */
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return { ok: false, error: "Photoshop не отдал кадр. Откройте документ и попробуйте снова." };
});

ipcMain.handle("fs:cover-sources", async (_event, input) => {
  try {
    const dir = safeJoin(String(input?.root || ""), String(input?.folder || ""));
    return await cover.coverSources(dir, String(input?.workingFile || ""));
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось прочитать папку" };
  }
});

ipcMain.handle("fs:cover-grab", async (_event, input) => {
  try {
    const file = safeJoin(String(input?.root || ""), String(input?.folder || ""), String(input?.relative || ""));
    const kind = String(input?.kind || "");
    if (kind === "video") return cover.videoFrame(file);
    if (kind === "psd") return cover.psdPreview(file);
    if (kind === "shell") return cover.shellThumb(file);
    return { ok: false, error: "Неизвестный источник" };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось сделать превью" };
  }
});

ipcMain.handle("fs:auto-cover", async (_event, input) => {
  try {
    const dir = safeJoin(String(input?.root || ""), String(input?.folder || ""));
    return await cover.autoCover(dir, String(input?.workingFile || ""), {
      appId: String(input?.appId || ""),
      rules: input?.rules,
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось сделать превью" };
  }
});

ipcMain.handle("fs:read-image", async (_event, file) => {
  const target = String(file || "");
  try {
    const data = await fs.readFile(target);
    if (data.length > 12_000_000) return { ok: false, error: "Файл больше 12 МБ" };
    const ext = path.extname(target).toLowerCase();
    const mime =
      ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : ext === ".gif" ? "image/gif" : ext === ".bmp" ? "image/bmp" : "image/jpeg";
    return { ok: true, dataUrl: `data:${mime};base64,${data.toString("base64")}` };
  } catch {
    return { ok: false, error: "Не удалось прочитать изображение" };
  }
});

ipcMain.handle("app:export-frame", async (_event, input) => {
  const exe = String(input?.program || "");
  const kind = String(input?.kind || "");
  if (!exe) return { ok: false, error: "Укажите путь к программе в настройках" };
  try {
    await fs.access(exe);
  } catch {
    return { ok: false, error: "Программа по этому пути не найдена" };
  }
  const os = require("node:os");
  const stamp = Date.now();
  const out = path.join(os.tmpdir(), `cm-frame-${stamp}.png`);
  const err = path.join(os.tmpdir(), `cm-frame-${stamp}.txt`);
  const script = path.join(os.tmpdir(), `cm-export-${stamp}.jsx`);
  const jsOut = out.replace(/\\/g, "/");
  const jsErr = err.replace(/\\/g, "/");
  const jsx =
    kind === "aftereffects"
      ? [
          "#target aftereffects",
          "var errFile = new File(" + JSON.stringify(jsErr) + ");",
          "function fail(message) {",
          "  errFile.open('w'); errFile.write(String(message)); errFile.close();",
          "}",
          "try {",
          "  app.beginSuppressDialogs();",
          "  var comp = null;",
          "  if (app.project && app.project.activeItem && app.project.activeItem instanceof CompItem) comp = app.project.activeItem;",
          "  if (!comp && app.project) {",
          "    for (var i = 1; i <= app.project.numItems; i++) {",
          "      var item = app.project.item(i);",
          "      if (item instanceof CompItem && item.selected) { comp = item; break; }",
          "    }",
          "  }",
          "  if (!comp) throw new Error('Откройте композицию в After Effects');",
          "  var frame = new File(" + JSON.stringify(jsOut) + ");",
          "  comp.saveFrameToPng(comp.time, frame);",
          "  app.endSuppressDialogs(false);",
          "} catch (e) {",
          "  try { app.endSuppressDialogs(false); } catch (ignore) {}",
          "  fail(e);",
          "}",
        ].join("\n")
      : [
          "#target premierepro",
          "var errFile = new File(" + JSON.stringify(jsErr) + ");",
          "function fail(message) {",
          "  errFile.open('w'); errFile.write(String(message)); errFile.close();",
          "}",
          "try {",
          "  app.enableQE();",
          "  var seq = qe.project.getActiveSequence();",
          "  if (!seq) throw new Error('Нет активной секвенции. Откройте её в Premiere.');",
          "  var time = '00:00:00:00';",
          "  try { if (seq.CTI && seq.CTI.timecode) time = seq.CTI.timecode; } catch (ignore) {}",
          "  seq.exportFramePNG(time, " + JSON.stringify(jsOut) + ");",
          "} catch (e) {",
          "  fail(e);",
          "}",
        ].join("\n");
  await fs.writeFile(script, jsx, "utf8");
  const spawned = await new Promise((resolve) => {
    const child = spawn(exe, ["-r", script], { detached: true, stdio: "ignore", windowsHide: false });
    child.once("error", () => resolve(false));
    child.once("spawn", () => {
      child.unref();
      resolve(true);
    });
  });
  if (!spawned) return { ok: false, error: "Не удалось запустить программу" };
  const started = Date.now();
  while (Date.now() - started < 25000) {
    try {
      const stat = await fs.stat(out);
      if (stat.size > 32) {
        const data = await fs.readFile(out);
        return { ok: true, dataUrl: `data:image/png;base64,${data.toString("base64")}` };
      }
    } catch {
      /* file not ready */
    }
    if (Date.now() - started > 1200) {
      try {
        const note = (await fs.readFile(err, "utf8")).trim();
        if (note) return { ok: false, error: note };
      } catch {
        /* script still running */
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  let detail = "";
  try {
    detail = (await fs.readFile(err, "utf8")).trim();
  } catch {
    /* no error file */
  }
  return {
    ok: false,
    error:
      detail ||
      (kind === "aftereffects"
        ? "After Effects не отдал кадр. Откройте композицию и повторите."
        : "Premiere не отдал кадр. Откройте секвенцию и повторите."),
  };
});

ipcMain.handle("app:log", (_event, message) => {
  writeLog(message);
  return true;
});

ipcMain.handle("app:version", () => app.getVersion());

ipcMain.handle("app:asset-origin", () => "http://127.0.0.1:47321");

ipcMain.handle("fs:remove-dir", async (_event, input) => {
  const root = String(input?.root || "");
  const folder = String(input?.folder || "").trim();
  if (!root || !folder || folder === "." || folder === "..") return { ok: false, error: "Не указана папка" };
  try {
    const target = safeJoin(root, folder);
    if (path.resolve(target) === path.resolve(root)) return { ok: false, error: "Нельзя удалить корень хранилища" };
    await fs.rm(target, { recursive: true, force: true });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось удалить папку" };
  }
});

const chatQueues = new Map();

function queueChat(key, job) {
  const prev = chatQueues.get(key) || Promise.resolve();
  const next = prev.then(job, job);
  chatQueues.set(key, next.then(() => undefined, () => undefined));
  return next;
}

async function writeAtomic(file, text) {
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, text, "utf8");
  try {
    await fs.rename(tmp, file);
  } catch {
    await fs.copyFile(tmp, file);
    await fs.rm(tmp, { force: true });
  }
}

function safeFileName(name) {
  const clean = String(name || "файл").replace(/[\\/:*?"<>|]/g, "_").replace(/\s+/g, " ").trim().slice(0, 80);
  return clean || "файл";
}

ipcMain.handle("chat:load", async (_event, root) => {
  const base = String(root || "");
  if (!base) return { ok: false, error: "Папка чата не задана", messages: [] };
  let entries = [];
  try {
    entries = await fs.readdir(base, { withFileTypes: true });
  } catch {
    return { ok: true, messages: [] };
  }
  const messages = [];
  const reads = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      const parsed = JSON.parse(await fs.readFile(path.join(base, entry.name, "messages.json"), "utf8"));
      if (!Array.isArray(parsed)) continue;
      for (const item of parsed) {
        if (item && item.id) messages.push(item);
      }
    } catch {
      /* пустая переписка */
    }
    try {
      const parsed = JSON.parse(await fs.readFile(path.join(base, entry.name, "reads.json"), "utf8"));
      if (parsed && typeof parsed === "object") {
        for (const [userId, at] of Object.entries(parsed)) {
          if (userId && at) reads.push({ folder: entry.name, userId, at: String(at) });
        }
      }
    } catch {
      /* нет отметок */
    }
  }
  messages.sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
  return { ok: true, messages, reads };
});

ipcMain.handle("chat:save", async (_event, input) => {
  const root = String(input?.root || "");
  const folder = String(input?.folder || "");
  const message = input?.message;
  if (!root || !folder || !message?.id) return { ok: false, error: "Не указан чат" };
  try {
    return await queueChat(path.join(root, folder), async () => {
      const dir = safeJoin(root, folder);
      await fs.mkdir(dir, { recursive: true });
      const copies = [];
      for (const file of Array.isArray(input?.files) ? input.files : []) {
        const original = safeFileName(file?.name);
        const stored = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}-${original}`;
        const target = safeJoin(dir, stored);
        if (file?.sourcePath) {
          await fs.copyFile(String(file.sourcePath), target);
        } else if (file?.downloadUrl) {
          const response = await fetch(String(file.downloadUrl));
          if (!response.ok) throw new Error("Не удалось забрать вложение");
          await fs.writeFile(target, Buffer.from(await response.arrayBuffer()));
        } else if (file?.bytes) {
          const data = Buffer.isBuffer(file.bytes) ? file.bytes : Buffer.from(file.bytes);
          if (!data.length) continue;
          await fs.writeFile(target, data);
        } else {
          continue;
        }
        const info = await fs.stat(target);
        copies.push({
          id: stored,
          name: original,
          path: stored,
          mime: String(file?.mime || ""),
          size: info.size,
        });
      }
      const storeFile = path.join(dir, "messages.json");
      let list = [];
      try {
        const parsed = JSON.parse(await fs.readFile(storeFile, "utf8"));
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = [];
      }
      const storedMessage = {
        ...message,
        attachments: [...(Array.isArray(message.attachments) ? message.attachments : []), ...copies],
      };
      const index = list.findIndex((item) => item && item.id === storedMessage.id);
      if (index >= 0) list[index] = storedMessage;
      else list.push(storedMessage);
      await writeAtomic(storeFile, JSON.stringify(list));
      return { ok: true, message: storedMessage };
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось записать чат" };
  }
});

ipcMain.handle("chat:delete", async (_event, input) => {
  const root = String(input?.root || "");
  const folder = String(input?.folder || "");
  const id = String(input?.id || "");
  if (!root || !folder || !id) return { ok: false, error: "Не указан чат" };
  try {
    return await queueChat(path.join(root, folder), async () => {
      const dir = safeJoin(root, folder);
      const storeFile = path.join(dir, "messages.json");
      let list = [];
      try {
        const parsed = JSON.parse(await fs.readFile(storeFile, "utf8"));
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = [];
      }
      await writeAtomic(storeFile, JSON.stringify(list.filter((item) => item && item.id !== id)));
      return { ok: true };
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось удалить сообщение" };
  }
});

ipcMain.handle("chat:read", async (_event, input) => {
  const root = String(input?.root || "");
  const folder = String(input?.folder || "");
  const userId = String(input?.userId || "");
  const at = String(input?.at || "");
  if (!root || !folder || !userId || !at) return { ok: false, error: "Не указан чат" };
  try {
    return await queueChat(path.join(root, folder), async () => {
      const dir = safeJoin(root, folder);
      await fs.mkdir(dir, { recursive: true });
      const file = path.join(dir, "reads.json");
      let data = {};
      try {
        const parsed = JSON.parse(await fs.readFile(file, "utf8"));
        if (parsed && typeof parsed === "object") data = parsed;
      } catch {
        data = {};
      }
      if (String(data[userId] || "") >= at) return { ok: true };
      data[userId] = at;
      await writeAtomic(file, JSON.stringify(data));
      return { ok: true };
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось отметить прочтение" };
  }
});

ipcMain.handle("chat:open", async (_event, input) => {
  try {
    const name = path.basename(String(input?.name || ""));
    const file = safeJoin(safeJoin(String(input?.root || ""), String(input?.folder || "")), name);
    const result = await shell.openPath(file);
    return result ? { ok: false, error: result } : { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось открыть" };
  }
});

ipcMain.handle("chat:open-dir", async (_event, input) => {
  try {
    const dir = safeJoin(String(input?.root || ""), String(input?.folder || ""));
    await fs.mkdir(dir, { recursive: true });
    const result = await shell.openPath(dir);
    return result ? { ok: false, error: result } : { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось открыть папку" };
  }
});

ipcMain.handle("chat:save-as", async (_event, input) => {
  try {
    const stored = path.basename(String(input?.name || ""));
    if (!stored || stored === "messages.json" || stored.startsWith(".")) return { ok: false, error: "Нельзя сохранить этот файл" };
    const file = safeJoin(safeJoin(String(input?.root || ""), String(input?.folder || "")), stored);
    await fs.access(file);
    const downloadName = path.basename(String(input?.downloadName || stored));
    const result = await dialog.showSaveDialog({ title: "Сохранить", defaultPath: downloadName });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    await fs.copyFile(file, result.filePath);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось сохранить" };
  }
});

ipcMain.handle("fs:upload-template", async (_event, input) => {
  const file = String(input?.file || "");
  const url = String(input?.url || "");
  const token = String(input?.token || "");
  const typeId = String(input?.typeId || "");
  if (!file || !url || !typeId) return { ok: false, error: "Не указан образец" };
  try {
    const data = await fs.readFile(file);
    const response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: token ? `Bearer ${token}` : "",
        "content-type": "application/octet-stream",
        "x-file-name": encodeURIComponent(path.basename(file)),
        "x-type-id": typeId,
      },
      body: data,
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return { ok: false, error: body.error || "Сервер не принял образец" };
    return { ok: true, path: String(body.path || "") };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось загрузить образец" };
  }
});

ipcMain.handle("app:pick-files", async () => {
  const result = await dialog.showOpenDialog({
    title: "Вложения",
    properties: ["openFile", "multiSelections"],
  });
  return result.canceled ? [] : result.filePaths;
});

ipcMain.handle("app:upload-update", async (_event, input) => {
  const file = String(input?.file || "");
  const url = String(input?.url || "");
  const token = String(input?.token || "");
  const version = String(input?.version || "");
  if (!file || !url || !version) return { ok: false, error: "Не указан файл" };
  let info;
  try {
    info = await fs.stat(file);
  } catch {
    return { ok: false, error: "Файл не найден" };
  }
  if (!info.isFile() || info.size < 100000) return { ok: false, error: "Это не похоже на программу" };
  writeLog(`Обновление: отправляю ${file} (${info.size} байт), версия ${version}`);
  try {
    const target = new URL(url);
    const mod = target.protocol === "https:" ? require("node:https") : require("node:http");
    const result = await new Promise((resolve, reject) => {
      const req = mod.request(
        {
          protocol: target.protocol,
          hostname: target.hostname,
          port: target.port,
          path: `${target.pathname}${target.search}`,
          method: "POST",
          headers: {
            authorization: token ? `Bearer ${token}` : "",
            "content-type": "application/octet-stream",
            "content-length": info.size,
            "x-app-version": version,
          },
        },
        (res) => {
          const chunks = [];
          res.on("data", (chunk) => chunks.push(chunk));
          res.on("end", () => {
            const text = Buffer.concat(chunks).toString("utf8");
            let body = {};
            try {
              body = JSON.parse(text);
            } catch {
              body = {};
            }
            resolve({ status: res.statusCode || 0, body });
          });
        },
      );
      req.on("error", reject);
      fsSync.createReadStream(file).on("error", reject).pipe(req);
    });
    if (result.status < 200 || result.status >= 300) {
      const reason = result.body.error || `Сервер ответил ${result.status}`;
      writeLog(`Обновление: ${reason}`);
      return { ok: false, error: reason };
    }
    writeLog(`Обновление на сервере: ${result.body.version || version}`);
    return { ok: true, version: String(result.body.version || version), size: Number(result.body.size) || info.size };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не удалось загрузить";
    writeLog(`Обновление: ${message}`);
    return { ok: false, error: message };
  }
});

ipcMain.handle("app:install-update", async (event, input) => {
  const fileUrl = String(input?.url || "");
  const token = String(input?.token || "");
  if (!fileUrl) return { ok: false, error: "Нет адреса обновления" };
  const current = process.env.PORTABLE_EXECUTABLE_FILE || "";
  writeLog(`Обновление: portable=${current || "нет"} exec=${process.execPath}`);
  if (!current) return { ok: false, error: "Запустите программу файлом ManagerCM.exe" };
  const folder = path.dirname(current);
  const dest = path.join(folder, "ManagerCM.update.exe");
  const previous = path.join(folder, "ManagerCM.previous.exe");
  const sendProgress = (percent) => {
    const value = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
    if (!event.sender.isDestroyed()) event.sender.send("app:update-progress", value);
  };
  writeLog(`Обновление: скачиваю в ${dest}`);
  try {
    sendProgress(0);
    const response = await fetch(fileUrl, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    if (!response.ok) {
      writeLog(`Обновление: сервер ответил ${response.status}`);
      return { ok: false, error: "Не удалось скачать обновление" };
    }
    const total = Number(response.headers.get("content-length")) || 0;
    let received = 0;
    const out = fsSync.createWriteStream(dest);
    if (response.body) {
      const { Readable, Transform } = require("node:stream");
      const { pipeline } = require("node:stream/promises");
      const counter = new Transform({
        transform(chunk, _encoding, callback) {
          received += chunk.length;
          sendProgress(total ? (received / total) * 100 : 0);
          callback(null, chunk);
        },
      });
      await pipeline(Readable.fromWeb(response.body), counter, out);
    } else {
      await fs.writeFile(dest, Buffer.from(await response.arrayBuffer()));
    }
    sendProgress(100);
    const info = await fs.stat(dest);
    if (info.size < 100000) {
      writeLog(`Обновление: файл слишком маленький (${info.size})`);
      return { ok: false, error: "Файл обновления повреждён" };
    }
    let swapped = false;
    try {
      await fs.rm(previous, { force: true });
      await fs.rename(current, previous);
      await fs.copyFile(dest, current);
      swapped = true;
      writeLog("Обновление: новый файл уже на месте запуска");
    } catch (error) {
      writeLog(`Обновление: сразу заменить не вышло (${error instanceof Error ? error.message : error})`);
      try {
        await fs.access(previous);
        await fs.rename(previous, current);
      } catch {
        /* старое имя свободно или предыдущий файл уже на месте */
      }
    }
    const launch = swapped ? current : "";
    if (launch) startUpdatedExe(launch);
    const bat = path.join(require("node:os").tmpdir(), "cm-update.bat");
    const log = path.join(folder, "connection.log");
    const script = swapped
      ? [
          "@echo off",
          "chcp 65001 >nul",
          "ping 127.0.0.1 -n 8 >nul",
          `del /f /q "${previous}"`,
          `del /f /q "${dest}"`,
          `echo %date% %time%  Обновление установлено: ${current} >> "${log}"`,
        ].join("\r\n")
      : [
          "@echo off",
          "chcp 65001 >nul",
          "setlocal enabledelayedexpansion",
          "set tries=0",
          ":again",
          "ping 127.0.0.1 -n 3 >nul",
          `copy /y "${dest}" "${current}" >> "${log}" 2>&1`,
          "if not errorlevel 1 goto done",
          "set /a tries+=1",
          "if !tries! lss 40 goto again",
          `echo %date% %time%  Обновление: не удалось заменить ${current} >> "${log}"`,
          "exit /b 1",
          ":done",
          `del /f /q "${dest}"`,
          `echo %date% %time%  Обновление установлено: ${current} >> "${log}"`,
          `start "" "${current}"`,
        ].join("\r\n");
    await fs.writeFile(bat, `\uFEFF${script}`, "utf8");
    const vbs = path.join(require("node:os").tmpdir(), "cm-update.vbs");
    await fs.writeFile(vbs, `CreateObject("Wscript.Shell").Run "cmd /c ""${bat.replace(/"/g, '""')}""", 0, False\r\n`, "utf8");
    const helper = spawn("wscript.exe", ["//B", vbs], { detached: true, stdio: "ignore", windowsHide: true });
    helper.on("error", () => {
      spawn("cmd.exe", ["/d", "/c", "start", "", "/min", "cmd.exe", "/c", bat], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      }).unref();
    });
    helper.unref();
    writeLog("Обновление скачано, программа закроется");
    setTimeout(() => app.quit(), 1500);
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не удалось установить";
    writeLog(`Обновление: ${message}`);
    return { ok: false, error: message };
  }
});

function startUpdatedExe(exe) {
  const vbs = path.join(require("node:os").tmpdir(), "cm-launch.vbs");
  const quoted = String(exe).replace(/"/g, '""');
  fsSync.writeFileSync(vbs, `CreateObject("Wscript.Shell").Run """${quoted}""", 1, False\r\n`, "utf8");
  const child = spawn("wscript.exe", ["//B", vbs], { detached: true, stdio: "ignore", windowsHide: true });
  child.on("error", () => {
    spawn("cmd.exe", ["/d", "/c", "start", "", exe], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  });
  child.unref();
  writeLog(`Обновление: запускаю ${exe}`);
}
