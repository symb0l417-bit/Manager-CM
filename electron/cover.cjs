const path = require("node:path");
const fs = require("node:fs/promises");
const { spawn } = require("node:child_process");

const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"]);
const VIDEO_EXT = new Set([".mp4", ".mov", ".webm", ".mkv", ".m4v"]);
const PSD_EXT = new Set([".psd", ".psb"]);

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
      if (!IMAGE_EXT.has(ext) && !VIDEO_EXT.has(ext) && !PSD_EXT.has(ext)) continue;
      let stat;
      try {
        stat = await fs.stat(path.join(current, entry.name));
      } catch {
        continue;
      }
      const item = { relative: nextRel, name: entry.name, size: stat.size, mtime: stat.mtimeMs, depth };
      if (IMAGE_EXT.has(ext) && stat.size > 0 && stat.size <= 12_000_000) images.push(item);
      else if (VIDEO_EXT.has(ext) && stat.size > 0 && stat.size <= 2_000_000_000) videos.push(item);
      else if (PSD_EXT.has(ext) && stat.size > 26 && stat.size <= 800_000_000) psds.push(item);
    }
  }
  await walk(dir, "", 0);
  return { images, videos, psds };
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

function slim(item) {
  if (!item) return null;
  return { relative: item.relative, name: item.name };
}

async function coverSources(dir) {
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
  const args = (stamp) => ["-y", "-ss", stamp, "-i", file, "-frames:v", "1", "-q:v", "3", out];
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

async function autoCover(dir) {
  const sources = await coverSources(dir);
  if (sources.image) {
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
      /* try the next source */
    }
  }
  if (sources.video && sources.ffmpeg) {
    const frame = await videoFrame(path.join(dir, sources.video.relative));
    if (frame.ok && frame.dataUrl) return { ok: true, kind: "video", dataUrl: frame.dataUrl };
  }
  if (sources.psd) {
    const thumb = await psdPreview(path.join(dir, sources.psd.relative));
    if (thumb.ok && thumb.dataUrl) return { ok: true, kind: "psd", dataUrl: thumb.dataUrl };
  }
  return { ok: true, kind: "none", dataUrl: "" };
}

module.exports = { coverSources, videoFrame, psdPreview, autoCover, extractPsdThumbnail };
