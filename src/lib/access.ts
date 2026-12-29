import type { Person, RoleDef } from "@/lib/types";

export const ACCESS = [
  { id: "tab.home", group: "Вкладки", label: "Главная" },
  { id: "tab.projects", group: "Вкладки", label: "Проекты" },
  { id: "tab.files", group: "Вкладки", label: "Файлы" },
  { id: "tab.chat", group: "Вкладки", label: "Чат" },
  { id: "tab.storage", group: "Вкладки", label: "Хранилища" },
  { id: "tab.settings", group: "Вкладки", label: "Настройки" },
  { id: "project.create", group: "Действия", label: "Создавать проекты" },
  { id: "project.edit", group: "Действия", label: "Менять проекты" },
  { id: "project.delete", group: "Действия", label: "Удалять проекты" },
  { id: "project.archive", group: "Действия", label: "Архив" },
  { id: "project.move", group: "Действия", label: "Переносить проекты" },
  { id: "comment.write", group: "Действия", label: "Комментарии" },
  { id: "comment.delete", group: "Действия", label: "Удалять чужие комментарии" },
  { id: "chat.send", group: "Действия", label: "Писать в чат" },
  { id: "vault.edit", group: "Действия", label: "Хранилища" },
  { id: "type.edit", group: "Действия", label: "Типы проектов" },
  { id: "user.edit", group: "Действия", label: "Люди и роли" },
  { id: "settings.edit", group: "Действия", label: "Общие настройки" },
  { id: "update.upload", group: "Действия", label: "Загружать обновление" },
] as const;

export type AccessKey = (typeof ACCESS)[number]["id"];

export const USER_ACCESS: AccessKey[] = [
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
];

export function can(person: Pick<Person, "role"> | null | undefined, roles: RoleDef[] | undefined, key: AccessKey) {
  if (!person) return false;
  if (person.role === "admin") return true;
  const custom = (roles ?? []).find((item) => item.id === person.role);
  const list = custom?.access ?? (person.role === "user" ? USER_ACCESS : []);
  return list.includes(key);
}
