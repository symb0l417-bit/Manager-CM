import type { BoardItem } from "@/lib/types";

export function dayKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function parseDay(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function shiftDay(key: string, days: number) {
  const date = parseDay(key);
  date.setDate(date.getDate() + days);
  return dayKey(date);
}

export function autoUntil(day: string) {
  return shiftDay(day, 90);
}

export function occursOn(item: BoardItem, key: string) {
  if (!hits(item, key)) return false;
  const count = item.count || 0;
  if (!count) return true;
  let seen = 0;
  const cursor = parseDay(item.day);
  const target = parseDay(key).getTime();
  for (let step = 0; step < 20000 && cursor.getTime() <= target; step += 1) {
    const stamp = dayKey(cursor);
    if (hits(item, stamp)) {
      seen += 1;
      if (stamp === key) return seen <= count;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return false;
}

function hits(item: BoardItem, key: string) {
  if (!key || key < item.day || !item.repeat) return Boolean(key) && item.day === key;
  const until = item.until && item.until !== autoUntil(item.day) ? item.until : "";
  if (until && key > until) return false;
  const every = Math.max(1, item.every || 1);
  const diff = Math.round((parseDay(key).getTime() - parseDay(item.day).getTime()) / 86400000);
  if (diff < 0) return false;
  if (item.repeat === "day") return diff % every === 0;
  if (item.repeat === "week") {
    const wanted = item.weekdays?.length ? item.weekdays : [parseDay(item.day).getDay()];
    if (!wanted.includes(parseDay(key).getDay())) return false;
    return weekIndex(item.day, key) % every === 0;
  }
  if (item.repeat === "year") {
    const from = parseDay(item.day);
    const to = parseDay(key);
    const years = to.getFullYear() - from.getFullYear();
    if (years < 0 || years % every !== 0) return false;
    const last = new Date(to.getFullYear(), from.getMonth() + 1, 0).getDate();
    return to.getMonth() === from.getMonth() && to.getDate() === Math.min(from.getDate(), last);
  }
  const from = parseDay(item.day);
  const to = parseDay(key);
  const months = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  if (months < 0 || months % every !== 0) return false;
  if (item.monthMode === "weekday") {
    return to.getDay() === from.getDay() && Math.floor((to.getDate() - 1) / 7) === Math.floor((from.getDate() - 1) / 7);
  }
  const last = new Date(to.getFullYear(), to.getMonth() + 1, 0).getDate();
  return to.getDate() === Math.min(from.getDate(), last);
}

function weekIndex(from: string, to: string) {
  const monday = (date: Date) => {
    const copy = new Date(date);
    copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
    copy.setHours(0, 0, 0, 0);
    return copy;
  };
  return Math.round((monday(parseDay(to)).getTime() - monday(parseDay(from)).getTime()) / (7 * 86400000));
}

export function taskDone(item: BoardItem, key: string) {
  if (item.kind !== "task") return false;
  if (item.repeat) return (item.doneDays ?? []).includes(key);
  return Boolean(item.done);
}
