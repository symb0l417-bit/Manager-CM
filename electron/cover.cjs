const path = require("node:path");
const fs = require("node:fs/promises");
const { spawn } = require("node:child_process");

const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"]);
const VIDEO_EXT = new Set([".mp4", ".mov", ".webm", ".mkv", ".m4v"]);
const PSD_EXT = new Set([".psd", ".psb"]);
const SHELL_EXT = new Set([
  ".psd", ".psb", ".mp4", ".mov", ".webm", ".mkv", ".m4v",
  ".aep", ".aet", ".prproj", ".ai", ".pdf", ".tif", ".tiff", ".indd", ".indt",
]);
const SHELL_RANK = {
  ".aep": 0,
  ".aet": 1,
  ".prproj": 2,
  ".psd": 3,
  ".psb": 3,
  ".ai": 4,
  ".pdf": 5,
  ".tif": 6,
  ".tiff": 6,
  ".indd": 7,
  ".indt": 7,
  ".mp4": 8,
  ".mov": 8,
  ".webm": 8,
  ".mkv": 8,
  ".m4v": 8,
};

function run(cmd, args, timeout) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish({ code: -1 });
    }, timeout);
    child.on("error", () => finish({ code: -1 }));
    child.on("close", (code) => finish({ code: code ?? -1 }));
  });
}

let ffmpegKnown = null;
async function ffmpegAvailable() {
  if (ffmpegKnown !== null) return ffmpegKnown;
  const result = await run("ffmpeg", ["-version"], 5000);
  ffmpegKnown = result.code === 0;
  return ffmpegKnown;
}

async function collect(dir) {
  const images = [];
  const videos = [];
  const psds = [];
  const shells = [];
  let seen = 0;
  async function walk(current, rel, depth) {
    if (depth > 8 || seen > 5000) return;
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.name || entry.name.startsWith(".")) continue;
      const nextRel = rel ? path.join(rel, entry.name) : entry.name;
      if (entry.isDirectory()) {
        const lower = entry.name.toLowerCase();
        if (lower === "node_modules" || lower === ".git") continue;
        await walk(path.join(current, entry.name), nextRel, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;
      seen += 1;
      const ext = path.extname(entry.name).toLowerCase();
      const wanted = IMAGE_EXT.has(ext) || VIDEO_EXT.has(ext) || PSD_EXT.has(ext) || SHELL_EXT.has(ext);
      if (!wanted) continue;
      let stat;
      try {
        stat = await fs.stat(path.join(current, entry.name));
      } catch {
        continue;
      }
      const item = { relative: nextRel, name: entry.name, size: stat.size, mtime: stat.mtimeMs, depth };
      if (IMAGE_EXT.has(ext) && stat.size > 0 && stat.size <= 12_000_000) images.push(item);
      if (VIDEO_EXT.has(ext) && stat.size > 0 && stat.size <= 2_000_000_000) videos.push(item);
      if (PSD_EXT.has(ext) && stat.size > 26 && stat.size <= 800_000_000) psds.push(item);
      if (SHELL_EXT.has(ext) && stat.size > 0 && stat.size <= 2_000_000_000) shells.push(item);
    }
  }
  await walk(dir, "", 0);
  return { images, videos, psds, shells };
}

function rank(list) {
  return [...list].sort((left, right) => left.depth - right.depth || right.mtime - left.mtime);
}

function pickImage(list) {
  const ranked = rank(list);
  return ranked.find((item) => item.size >= 8000) || ranked[0] || null;
}

function pickFirst(list) {
  return rank(list)[0] || null;
}

function normalizeRel(value) {
  return String(value || "").replace(/[\\/]+/g, "/").replace(/^\/+/, "").toLowerCase();
}

function pickShell(list, workingFile) {
  const hint = normalizeRel(workingFile);
  if (hint) {
    const exact = list.find((item) => normalizeRel(item.relative) === hint);
    if (exact) return exact;
    const byName = list.filter((item) => normalizeRel(item.name) === hint || normalizeRel(item.name) === hint.split("/").pop());
    if (byName.length === 1) return byName[0];
  }
  return [...list].sort((left, right) => {
    const leftRank = SHELL_RANK[path.extname(left.name).toLowerCase()] ?? 50;
    const rightRank = SHELL_RANK[path.extname(right.name).toLowerCase()] ?? 50;
    return leftRank - rightRank || left.depth - right.depth || right.mtime - left.mtime;
  })[0] || null;
}

function runCapture(cmd, args, timeout) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let settled = false;
    let stderr = "";
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish({ code: -1, stderr });
    }, timeout);
    child.stderr.on("data", (chunk) => {
      if (stderr.length < 4000) stderr += chunk.toString();
    });
    child.on("error", () => finish({ code: -1, stderr }));
    child.on("close", (code) => finish({ code: code ?? -1, stderr }));
  });
}

function tidyShellError(text) {
  const line = String(text || "")
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter((item) => item && !item.startsWith("#") && !item.startsWith("<") && !item.includes("FullyQualifiedErrorId"))
    .pop();
  if (!line || line.length > 160 || /no-thumb|tiny-thumb|no-jpeg/i.test(line)) {
    return "Проводник не дал эскиз этого файла";
  }
  return line;
}

function jpegLargeEnough(data) {
  if (!data || data.length < 1500 || data[0] !== 0xff || data[1] !== 0xd8) return false;
  let offset = 2;
  while (offset + 9 < data.length) {
    if (data[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = data[offset + 1];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = data.readUInt16BE(offset + 5);
      const width = data.readUInt16BE(offset + 7);
      return width >= 48 && height >= 48;
    }
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01) {
      offset += 2;
      continue;
    }
    const size = data.readUInt16BE(offset + 2);
    if (size < 2) break;
    offset += 2 + size;
  }
  return data.length >= 8000;
}

const SHELL_SCRIPT = [
  "param(",
  "  [Parameter(Mandatory = $true)][string]$Source,",
  "  [Parameter(Mandatory = $true)][string]$Dest",
  ")",
  "$ErrorActionPreference = 'Stop'",
  "$dll = Join-Path $env:TEMP 'cm-shellthumb-2.dll'",
  "if (-not (Test-Path -LiteralPath $dll)) {",
  "  $code = @'",
  "using System;",
  "using System.Drawing;",
  "using System.Drawing.Imaging;",
  "using System.Runtime.InteropServices;",
  "public static class CmShellThumb {",
  "    [StructLayout(LayoutKind.Sequential)]",
  "    struct SIZE { public int cx; public int cy; }",
  "    [ComImport, Guid(\"bcc18b79-ba16-442f-80c4-8a59c30c463b\"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]",
  "    interface IShellItemImageFactory {",
  "        void GetImage([In, MarshalAs(UnmanagedType.Struct)] SIZE size, [In] int flags, out IntPtr phbm);",
  "    }",
  "    [DllImport(\"shell32.dll\", CharSet = CharSet.Unicode, PreserveSig = false)]",
  "    static extern void SHCreateItemFromParsingName(string pszPath, IntPtr pbc, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory ppv);",
  "    [DllImport(\"gdi32.dll\")]",
  "    static extern bool DeleteObject(IntPtr hObject);",
  "    public static void Save(string path, string dest) {",
  "        IShellItemImageFactory factory;",
  "        SHCreateItemFromParsingName(path, IntPtr.Zero, typeof(IShellItemImageFactory).GUID, out factory);",
  "        IntPtr hbmp;",
  "        SIZE size = new SIZE();",
  "        size.cx = 1920;",
  "        size.cy = 1440;",
  "        factory.GetImage(size, 0x1 | 0x8, out hbmp);",
  "        if (hbmp == IntPtr.Zero) throw new InvalidOperationException(\"no-thumb\");",
  "        try {",
  "            using (Bitmap src = Bitmap.FromHbitmap(hbmp)) {",
  "                if (src.Width < 48 || src.Height < 48) throw new InvalidOperationException(\"tiny-thumb\");",
  "                using (Bitmap copy = new Bitmap(src.Width, src.Height, PixelFormat.Format24bppRgb)) {",
  "                    using (Graphics g = Graphics.FromImage(copy)) {",
  "                        g.DrawImage(src, 0, 0, src.Width, src.Height);",
  "                    }",
  "                    ImageCodecInfo jpeg = null;",
  "                    foreach (ImageCodecInfo enc in ImageCodecInfo.GetImageEncoders()) {",
  "                        if (enc.MimeType == \"image/jpeg\") { jpeg = enc; break; }",
  "                    }",
  "                    if (jpeg == null) throw new InvalidOperationException(\"no-jpeg\");",
  "                    EncoderParameters ep = new EncoderParameters(1);",
  "                    ep.Param[0] = new EncoderParameter(Encoder.Quality, 85L);",
  "                    copy.Save(dest, jpeg, ep);",
  "                }",
  "            }",
  "        } finally {",
  "            DeleteObject(hbmp);",
  "        }",
  "    }",
  "}",
  "'@",
  "  Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing -OutputAssembly $dll -OutputType Library",
  "}",
  "if (-not ([System.Management.Automation.PSTypeName]'CmShellThumb').Type) { Add-Type -Path $dll }",
  "[CmShellThumb]::Save($Source, $Dest)",
  "",
].join("\r\n");

async function shellScriptPath() {
  const os = require("node:os");
  const file = path.join(os.tmpdir(), "cm-shellthumb-2.ps1");
  try {
    const current = await fs.readFile(file, "utf8");
    if (current === SHELL_SCRIPT) return file;
  } catch {
    /* rewrite */
  }
  await fs.writeFile(file, SHELL_SCRIPT, "utf8");
  return file;
}

async function shellThumb(file) {
  if (process.platform !== "win32") return { ok: false, error: "Эскиз Windows доступен только на Windows" };
  const os = require("node:os");
  const out = path.join(os.tmpdir(), `cm-shell-${Date.now()}-${Math.random().toString(16).slice(2)}.jpg`);
  const systemRoot = process.env.SystemRoot || "C:\\Windows";
  const powershell = path.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  try {
    const script = await shellScriptPath();
    const result = await runCapture(powershell, [
      "-NoProfile",
      "-NonInteractive",
      "-STA",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      script,
      "-Source",
      file,
      "-Dest",
      out,
    ], 25000);
    if (result.code !== 0) return { ok: false, error: tidyShellError(result.stderr) };
    const data = await fs.readFile(out);
    if (!jpegLargeEnough(data)) return { ok: false, error: "Проводник не дал эскиз этого файла" };
    return { ok: true, dataUrl: `data:image/jpeg;base64,${data.toString("base64")}` };
  } catch {
    return { ok: false, error: "Не удалось запросить эскиз Windows" };
  } finally {
    await fs.rm(out, { force: true }).catch(() => undefined);
  }
}

function slim(item) {
  if (!item) return null;
  return { relative: item.relative, name: item.name };
}

async function coverSources(dir, workingFile) {
  const found = await collect(dir);
  return {
    ok: true,
    image: slim(pickImage(found.images)),
    imageCount: found.images.length,
    video: slim(pickFirst(found.videos)),
    videoCount: found.videos.length,
    psd: slim(pickFirst(found.psds)),
    psdCount: found.psds.length,
    ffmpeg: await ffmpegAvailable(),
    shell: process.platform === "win32",
    shellFile: slim(pickShell(found.shells, workingFile)),
  };
}

function extractPsdThumbnail(resources) {
  let offset = 0;
  const end = resources.length;
  while (offset + 12 <= end) {
    const sig = resources.toString("ascii", offset, offset + 4);
    if (sig !== "8BIM" && sig !== "8B64") break;
    offset += 4;
    const id = resources.readUInt16BE(offset);
    offset += 2;
    if (offset >= end) break;
    const nameLen = resources[offset];
    const nameField = 1 + nameLen;
    offset += nameField + (nameField % 2);
    if (offset + 4 > end) break;
    const size = resources.readUInt32BE(offset);
    offset += 4;
    if (size < 0 || offset + size > end) break;
    if ((id === 1036 || id === 1033) && size > 28) {
      const payload = resources.subarray(offset + 28, offset + size);
      const start = payload.indexOf(Buffer.from([0xff, 0xd8]));
      if (start >= 0) return payload.subarray(start);
    }
    offset += size + (size % 2);
  }
  return null;
}

async function psdPreview(file) {
  const handle = await fs.open(file, "r");
  try {
    const head = Buffer.alloc(30);
    const headRead = await handle.read(head, 0, 30, 0);
    if (headRead.bytesRead < 30 || head.toString("ascii", 0, 4) !== "8BPS") {
      return { ok: false, error: "Это не PSD" };
    }
    const colorLen = head.readUInt32BE(26);
    if (colorLen < 0 || colorLen > 20_000_000) return { ok: false, error: "В PSD нет встроенного превью" };
    const resLenPos = 30 + colorLen;
    const resLenBuf = Buffer.alloc(4);
    const lenRead = await handle.read(resLenBuf, 0, 4, resLenPos);
    if (lenRead.bytesRead < 4) return { ok: false, error: "В PSD нет встроенного превью" };
    const resLen = resLenBuf.readUInt32BE(0);
    if (resLen <= 0 || resLen > 20_000_000) return { ok: false, error: "В PSD нет встроенного превью" };
    const resources = Buffer.alloc(resLen);
    const resRead = await handle.read(resources, 0, resLen, resLenPos + 4);
    if (resRead.bytesRead < resLen) return { ok: false, error: "В PSD нет встроенного превью" };
    const jpeg = extractPsdThumbnail(resources);
    if (!jpeg || jpeg.length < 4) return { ok: false, error: "В PSD нет встроенного превью" };
    return { ok: true, dataUrl: `data:image/jpeg;base64,${jpeg.toString("base64")}` };
  } catch {
    return { ok: false, error: "Не удалось прочитать PSD" };
  } finally {
    await handle.close();
  }
}

async function videoFrame(file) {
  if (!(await ffmpegAvailable())) return { ok: false, error: "ffmpeg не установлен" };
  const os = require("node:os");
  const out = path.join(os.tmpdir(), `cm-video-${Date.now()}-${Math.random().toString(16).slice(2)}.jpg`);
  const args = (stamp) => [
    "-y",
    "-ss",
    stamp,
    "-i",
    file,
    "-frames:v",
    "1",
    "-vf",
    "scale='min(1920,iw)':-2",
    "-q:v",
    "2",
    out,
  ];
  let result = await run("ffmpeg", args("1"), 30000);
  if (result.code !== 0) result = await run("ffmpeg", args("0"), 30000);
  if (result.code !== 0) return { ok: false, error: "Не удалось снять кадр из видео" };
  try {
    const data = await fs.readFile(out);
    if (data.length < 32) return { ok: false, error: "Не удалось снять кадр из видео" };
    return { ok: true, dataUrl: `data:image/jpeg;base64,${data.toString("base64")}` };
  } catch {
    return { ok: false, error: "Не удалось снять кадр из видео" };
  } finally {
    await fs.rm(out, { force: true }).catch(() => undefined);
  }
}

function mimeOf(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  if (ext === ".bmp") return "image/bmp";
  return "image/jpeg";
}

const COVER_SOURCES = new Set(["video", "psd", "shell", "image"]);
const DEFAULT_RULES = [
  { source: "video", apps: ["premiere", "aftereffects"] },
  { source: "psd", apps: ["photoshop"] },
  { source: "shell", apps: [] },
  { source: "image", apps: [] },
];

function normalizeRules(rules) {
  if (!Array.isArray(rules)) return DEFAULT_RULES;
  const clean = [];
  for (const rule of rules) {
    const source = String(rule?.source || "");
    if (!COVER_SOURCES.has(source)) continue;
    const apps = Array.isArray(rule?.apps) ? rule.apps.map((item) => String(item || "")).filter(Boolean) : [];
    clean.push({ source, apps });
  }
  return clean;
}

function ruleMatches(rule, appId) {
  if (!rule.apps.length) return true;
  return rule.apps.includes(appId);
}

async function takeSource(sources, dir, source) {
  if (source === "image" && sources.image) {
    try {
      const data = await fs.readFile(path.join(dir, sources.image.relative));
      if (data.length > 32 && data.length <= 12_000_000) {
        return {
          ok: true,
          kind: "image",
          dataUrl: `data:${mimeOf(sources.image.name)};base64,${data.toString("base64")}`,
        };
      }
    } catch {
      /* next rule */
    }
  }
  if (source === "video" && sources.video && sources.ffmpeg) {
    const frame = await videoFrame(path.join(dir, sources.video.relative));
    if (frame.ok && frame.dataUrl) return { ok: true, kind: "video", dataUrl: frame.dataUrl };
  }
  if (source === "psd" && sources.psd) {
    const thumb = await psdPreview(path.join(dir, sources.psd.relative));
    if (thumb.ok && thumb.dataUrl) return { ok: true, kind: "psd", dataUrl: thumb.dataUrl };
  }
  if (source === "shell" && sources.shell && sources.shellFile) {
    const shot = await shellThumb(path.join(dir, sources.shellFile.relative));
    if (shot.ok && shot.dataUrl) return { ok: true, kind: "shell", dataUrl: shot.dataUrl };
  }
  return null;
}

async function autoCover(dir, workingFile, options) {
  const sources = await coverSources(dir, workingFile);
  const appId = String(options?.appId || "");
  for (const rule of normalizeRules(options?.rules)) {
    if (!ruleMatches(rule, appId)) continue;
    const shot = await takeSource(sources, dir, rule.source);
    if (shot) return shot;
  }
  return { ok: true, kind: "none", dataUrl: "" };
}

module.exports = { coverSources, videoFrame, psdPreview, shellThumb, autoCover, extractPsdThumbnail };
