import { useEffect, useState } from "react";
import type { ChatMessage } from "@/lib/types";

const KEY = "cm-chat-read";

function book() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || "{}") as Record<string, string>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function slot(userId: string, peerId: string) {
  return `${userId}:${peerId}`;
}

export function seedReadCursors(userId: string, messages: ChatMessage[]) {
  const data = book();
  let changed = false;
  const peers = new Set<string>();
  for (const item of messages) {
    if (item.fromId === userId) peers.add(item.toId);
    else if (item.toId === userId) peers.add(item.fromId);
  }
  for (const peerId of peers) {
    const key = slot(userId, peerId);
    if (key in data) continue;
    const latest = messages
      .filter((item) => (item.fromId === userId && item.toId === peerId) || (item.fromId === peerId && item.toId === userId))
      .map((item) => item.createdAt)
      .sort()
      .at(-1);
    if (!latest) continue;
    data[key] = latest;
    changed = true;
  }
  if (!changed) return;
  localStorage.setItem(KEY, JSON.stringify(data));
  window.dispatchEvent(new Event("cm-chat-read"));
}

export function markChatRead(userId: string, peerId: string, iso: string) {
  if (!userId || !peerId || !iso) return false;
  const data = book();
  const key = slot(userId, peerId);
  if ((data[key] || "") >= iso) return false;
  data[key] = iso;
  localStorage.setItem(KEY, JSON.stringify(data));
  window.dispatchEvent(new Event("cm-chat-read"));
  return true;
}

export function unreadFrom(userId: string, peerId: string, messages: ChatMessage[]) {
  const cursor = book()[slot(userId, peerId)] || "";
  return messages.filter((item) => item.fromId === peerId && item.toId === userId && item.createdAt > cursor).length;
}

export function unreadTotal(userId: string, messages: ChatMessage[]) {
  const peers = new Set(messages.filter((item) => item.toId === userId).map((item) => item.fromId));
  let total = 0;
  for (const peerId of peers) total += unreadFrom(userId, peerId, messages);
  return total;
}

export function useChatRead() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((value) => value + 1);
    window.addEventListener("cm-chat-read", bump);
    window.addEventListener("storage", bump);
    return () => {
      window.removeEventListener("cm-chat-read", bump);
      window.removeEventListener("storage", bump);
    };
  }, []);
  return tick;
}
