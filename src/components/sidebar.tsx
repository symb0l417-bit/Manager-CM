import { useState } from "react";
import {
  FolderKanban,
  FolderTree,
  HardDrive,
  House,
  LogOut,
  MessageCircle,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { can, type AccessKey } from "@/lib/access";
import { unreadTotal, useChatRead } from "@/lib/chat-read";
import { roleLabel } from "@/lib/format";
import { useSessionUser, useStudio } from "@/lib/store";
import type { ViewId } from "@/lib/types";
import { Avatar, Mark } from "@/components/ui";

const NAV: { id: ViewId; label: string; icon: LucideIcon }[] = [
  { id: "home", label: "Главная", icon: House },
  { id: "projects", label: "Проекты", icon: FolderKanban },
  { id: "files", label: "Файлы", icon: FolderTree },
  { id: "chat", label: "Чат", icon: MessageCircle },
  { id: "storage", label: "Хранилища", icon: HardDrive },
  { id: "settings", label: "Настройки", icon: Settings },
];

export function Sidebar() {
  const view = useStudio((state) => state.view);
  const setView = useStudio((state) => state.setView);
  const logout = useStudio((state) => state.logout);
  const user = useSessionUser();
  const roles = useStudio((state) => state.settings.roles);
  const messages = useStudio((state) => state.messages);
  useChatRead();
  const [open, setOpen] = useState(false);
  if (!user) return null;
  const items = NAV.filter((item) => can(user, roles, `tab.${item.id}` as AccessKey));
  const unread = unreadTotal(user.id, messages);

  return (
    <aside className="hidden w-24 shrink-0 flex-col items-center border-r border-line bg-surface py-4 md:flex">
      <Mark />
      <span className="mt-2 text-xs font-semibold">Менеджер ЦМ</span>
      <nav className="mt-6 flex w-full flex-1 flex-col items-center gap-1 overflow-y-auto px-2">
        {items.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "nav-item relative flex w-full flex-col items-center gap-1 rounded-2xl px-1 py-2 text-xs font-medium",
                active ? "bg-sky-soft text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
              )}
            >
              <Icon className="nav-icon size-5" strokeWidth={1.75} aria-hidden="true" />
              {item.id === "chat" && unread > 0 && (
                <span className="badge-pop absolute top-1 right-3 grid h-4 min-w-4 place-items-center rounded-full bg-ink px-1 text-[10px] font-semibold text-bg">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
              <span className="text-center leading-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>
      <div className="relative mt-3">
        {open && (
          <button
            type="button"
            className="fixed inset-0 z-20 cursor-default"
            aria-label="Закрыть меню"
            onClick={() => setOpen(false)}
          />
        )}
        <button
          type="button"
          className="relative z-30 rounded-full"
          aria-label="Аккаунт"
          onClick={() => setOpen((value) => !value)}
        >
          <Avatar person={user} />
        </button>
        {open && (
          <div className="absolute bottom-0 left-14 z-30 w-56 rounded-2xl border border-line bg-surface p-3 shadow-soft">
            <p className="font-semibold">{user.name}</p>
            <p className="text-sm text-muted">{roleLabel(user.role, roles)}</p>
            <button
              type="button"
              className="mt-3 flex h-10 w-full items-center gap-2 rounded-xl px-2 text-sm hover:bg-surface-2"
              onClick={logout}
            >
              <LogOut className="size-4" strokeWidth={1.75} />
              Выйти
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

export function MobileNav() {
  const view = useStudio((state) => state.view);
  const setView = useStudio((state) => state.setView);
  const user = useSessionUser();
  const roles = useStudio((state) => state.settings.roles);
  const messages = useStudio((state) => state.messages);
  useChatRead();
  if (!user) return null;
  const items = NAV.filter((item) => can(user, roles, `tab.${item.id}` as AccessKey));
  const unread = unreadTotal(user.id, messages);
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface md:hidden">
      {items.map((item) => {
        const Icon = item.icon;
        const active = view === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-label={item.label}
            onClick={() => setView(item.id)}
            aria-current={active ? "page" : undefined}
            className="nav-item flex h-16 flex-1 items-center justify-center"
          >
            <span
              className={cn(
                "relative grid size-11 place-items-center rounded-2xl",
                active ? "bg-sky-soft text-ink" : "text-muted",
              )}
            >
              <Icon className="nav-icon size-5" strokeWidth={1.75} />
              {item.id === "chat" && unread > 0 && (
                <span className="badge-pop absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-ink px-1 text-[10px] font-semibold text-bg">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
