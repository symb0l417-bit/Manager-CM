import type { Tone } from "@/lib/types";

const TONE_HEX: Record<Tone, string> = {
  sky: "#5e97c8",
  lilac: "#a78bc4",
  peach: "#e09a72",
  mint: "#6eae96",
};

export function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    if (/^https?:/i.test(src)) image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Не удалось прочитать изображение"));
    image.src = src;
  });
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number,
  jitter = 0,
) {
  const scale = Math.max(width / image.width, height / image.height);
  const dw = image.width * scale;
  const dh = image.height * scale;
  ctx.drawImage(image, (width - dw) / 2 + jitter, (height - dh) / 2 + jitter * 0.35, dw, dh);
}

function paintFallback(ctx: CanvasRenderingContext2D, tone: Tone) {
  const hex = TONE_HEX[tone];
  const sx = COVER_W / 400;
  const sy = COVER_H / 300;
  ctx.fillStyle = "#f7f3ed";
  ctx.fillRect(0, 0, COVER_W, COVER_H);
  ctx.fillStyle = hex;
  ctx.fillRect(24 * sx, 44 * sy, 140 * sx, 200 * sy);
  ctx.fillStyle = "#fffdf8";
  ctx.fillRect(128 * sx, 28 * sy, 240 * sx, 140 * sy);
  ctx.beginPath();
  ctx.fillStyle = hex;
  ctx.arc(300 * sx, 224 * sy, 44 * sx, 0, Math.PI * 2);
  ctx.fill();
}

const COVER_W = 1600;
const COVER_H = 1200;

export async function fitCover(src: string) {
  if (!src.startsWith("data:")) return src;
  const image = await loadImage(src);
  const scale = Math.min(COVER_W / image.width, COVER_H / image.height, 1);
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  if (scale === 1 && src.startsWith("data:image/jpeg")) return src;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return src;
  ctx.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", 0.92);
}

export async function fileToCover(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Нужен файл изображения");
  if (file.size > 12_000_000) throw new Error("Файл больше 12 МБ");
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
    reader.readAsDataURL(file);
  });
  return fitCover(data);
}

export async function renderAutoExport(src: string | null, tone: Tone) {
  const canvas = document.createElement("canvas");
  canvas.width = COVER_W;
  canvas.height = COVER_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Холст недоступен");
  ctx.fillStyle = "#f3efe8";
  ctx.fillRect(0, 0, COVER_W, COVER_H);
  const jitter = (Date.now() % 8) - 4;
  if (src) {
    try {
      const image = await loadImage(src);
      drawCover(ctx, image, COVER_W, COVER_H, jitter);
    } catch {
      paintFallback(ctx, tone);
    }
  } else {
    paintFallback(ctx, tone);
  }
  return canvas.toDataURL("image/jpeg", 0.92);
}

export function cropToJpeg(
  source: HTMLCanvasElement,
  rect: { x: number; y: number; w: number; h: number },
) {
  const canvas = document.createElement("canvas");
  const width = Math.max(1, Math.round(rect.w));
  const height = Math.max(1, Math.round(rect.h));
  canvas.width = COVER_W;
  canvas.height = COVER_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return source.toDataURL("image/jpeg", 0.92);
  const scale = Math.max(COVER_W / width, COVER_H / height);
  const dw = width * scale;
  const dh = height * scale;
  ctx.drawImage(source, rect.x, rect.y, width, height, (COVER_W - dw) / 2, (COVER_H - dh) / 2, dw, dh);
  return canvas.toDataURL("image/jpeg", 0.92);
}

export function paintNameCover(name: string, tone: Tone) {
  const canvas = document.createElement("canvas");
  canvas.width = COVER_W;
  canvas.height = COVER_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Холст недоступен");
  paintFallback(ctx, tone);
  const sx = COVER_W / 400;
  const sy = COVER_H / 300;
  ctx.fillStyle = "rgba(28, 25, 23, 0.72)";
  ctx.fillRect(24 * sx, 210 * sy, 352 * sx, 66 * sy);
  ctx.fillStyle = "#fffdf8";
  ctx.font = `600 ${Math.round(22 * sx)}px sans-serif`;
  const label = name.trim() || "Проект";
  const text = label.length > 28 ? `${label.slice(0, 27)}…` : label;
  ctx.fillText(text, 36 * sx, 250 * sy);
  return canvas.toDataURL("image/jpeg", 0.92);
}
