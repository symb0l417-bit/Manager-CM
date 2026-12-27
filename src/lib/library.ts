export type Glyph = { id: string; name: string; svg: string };

function icon(body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

export const TYPE_ICONS: Glyph[] = [
  { id: "folder", name: "Папка", svg: icon('<path d="M3 7h6l2 2h10v10H3z"/>') },
  { id: "image", name: "Кадр", svg: icon('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m21 15-4.5-4.5L7 19"/>') },
  { id: "clapper", name: "Ролик", svg: icon('<path d="M4 8h16v11H4z"/><path d="m4 8 3-4h4L8 8m4 0 3-4h4l-3 4"/>') },
  { id: "layers", name: "Слои", svg: icon('<path d="m12 3 9 5-9 5L3 8z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>') },
  { id: "box", name: "Объём", svg: icon('<path d="M12 3 3 8v8l9 5 9-5V8z"/><path d="M12 13V3M3 8l9 5 9-5"/>') },
  { id: "pen", name: "Перо", svg: icon('<path d="M4 20h4L20 8l-4-4L4 16z"/><path d="m14 6 4 4"/>') },
  { id: "type", name: "Текст", svg: icon('<path d="M5 6h14M12 6v12M8 18h8"/>') },
  { id: "star", name: "Звезда", svg: icon('<path d="m12 3 2.6 5.4L20 9.2l-4 3.9.9 5.7L12 16.2 7.1 18.8 8 13.1 4 9.2l5.4-.8z"/>') },
  { id: "camera", name: "Камера", svg: icon('<path d="M4 8h4l2-2h4l2 2h4v10H4z"/><circle cx="12" cy="13" r="3"/>') },
  { id: "music", name: "Звук", svg: icon('<path d="M9 18a3 3 0 1 1-2-2.8V6l12-2v10"/><circle cx="17" cy="14" r="2"/>') },
  { id: "layout", name: "Макет", svg: icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>') },
  { id: "spark", name: "Акцент", svg: icon('<path d="M12 2v6M12 16v6M2 12h6M16 12h6M5 5l4 4M15 15l4 4M19 5l-4 4M9 15l-4 4"/>') },
  { id: "flag", name: "Флаг", svg: icon('<path d="M5 21V4"/><path d="M5 5h11l-2 4 2 4H5"/>') },
  { id: "heart", name: "Метка", svg: icon('<path d="M12 19s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9z"/>') },
  { id: "hex", name: "Знак", svg: icon('<path d="M8 4h8l4 8-4 8H8L4 12z"/>') },
];

export const FILE_ICONS: { ext: string; name: string; svg: string }[] = [
  { ext: "psd", name: "Photoshop", svg: icon('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 16c2-4 2-8 0-8 3 0 6 2 6 4s-2 4-6 4z"/>') },
  { ext: "ai", name: "Illustrator", svg: icon('<path d="M5 19 12 4l7 15"/><path d="M8 13h8"/>') },
  { ext: "png", name: "PNG", svg: icon('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8" cy="10" r="1.4"/><path d="m21 15-5-5-9 9"/>') },
  { ext: "jpg", name: "JPEG", svg: icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m7 15 3-3 3 2 2-2 4 3"/>') },
  { ext: "aep", name: "After Effects", svg: icon('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>') },
  { ext: "prproj", name: "Premiere", svg: icon('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="m10 9 5 3-5 3z"/>') },
  { ext: "blend", name: "Blender", svg: icon('<circle cx="12" cy="12" r="8"/><path d="M8 14c2-6 6-6 8 0"/>') },
  { ext: "mp4", name: "Видео", svg: icon('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="m10 9 5 3-5 3z"/>') },
  { ext: "pdf", name: "PDF", svg: icon('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M8 13h8M8 17h5"/>') },
  { ext: "txt", name: "Текст", svg: icon('<path d="M6 3h12v18H6z"/><path d="M9 8h6M9 12h6M9 16h4"/>') },
];

export function defaultFileIcons() {
  return Object.fromEntries(FILE_ICONS.map((item) => [item.ext, `file-${item.ext}`]));
}

export function glyphFor(id: string | undefined, custom: Glyph[] = []) {
  if (!id) return undefined;
  return (
    TYPE_ICONS.find((item) => item.id === id) ??
    FILE_ICONS.map((item) => ({ id: `file-${item.ext}`, name: item.name, svg: item.svg })).find((item) => item.id === id) ??
    custom.find((item) => item.id === id)
  );
}

export function fileGlyph(name: string, assigned: Record<string, string> | undefined, custom: Glyph[] = []) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const id = assigned?.[ext] ?? (FILE_ICONS.some((item) => item.ext === ext) ? `file-${ext}` : "");
  return glyphFor(id, custom);
}

export function safeSvg(source: string) {
  const text = source.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "").replace(/on\w+="[^"]*"/gi, "");
  if (!text.includes("<svg")) throw new Error("Нужен файл SVG");
  if (text.length > 80_000) throw new Error("SVG больше 80 КБ");
  return text;
}
