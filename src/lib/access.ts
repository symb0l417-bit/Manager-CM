import type { Person, RoleDef } from "@/lib/types";

export const ACCESS = [
  { id: "tab.home", group: "Вкладки", label: "Главная" },
  { id: "tab.projects", group: "Вкладки", label: "Проекты" },
  { id: "tab.files", group: "Вкладки", label: "Файлы" },
  { id: "tab.chat", group: "Вкладки", label: "Чат" },
  { id: "tab.storage", group: "Вкладки", label: "Хранилища" },
  { id: "tab.settings", group: "Вкладки", label: "Настройки" },
  { id: "project.create", group: "Проекты", label: "Создавать" },
  { id: "project.edit", group: "Проекты", label: "Статус, срок, исполнители, теги" },
  { id: "project.type", group: "Проекты", label: "Менять тип" },
  { id: "project.groups", group: "Проекты", label: "Группы проекта" },
  { id: "project.working", group: "Проекты", label: "Рабочий файл" },
  { id: "project.cover", group: "Проекты", label: "Обложка" },
  { id: "project.version", group: "Проекты", label: "Версии" },
  { id: "project.duplicate", group: "Проекты", label: "Дублировать" },
  { id: "project.archive", group: "Проекты", label: "Архив" },
  { id: "project.move", group: "Проекты", label: "Переносить" },
  { id: "project.delete", group: "Проекты", label: "Удалять" },
  { id: "comment.write", group: "Проекты", label: "Комментарии" },
  { id: "comment.delete", group: "Проекты", label: "Удалять чужие комментарии" },
  { id: "chat.send", group: "Чат", label: "Писать, отвечать, реакции" },
  { id: "chat.moderate", group: "Чат", label: "Чужие сообщения" },
  { id: "board.team", group: "Календарь", label: "Командные задачи и заметки" },
  { id: "board.moderate", group: "Календарь", label: "Чужие командные записи" },
  { id: "vault.edit", group: "Хранилища", label: "Подключать и менять" },
  { id: "vault.import", group: "Хранилища", label: "Импорт папок" },
  { id: "vault.delete", group: "Хранилища", label: "Удалять хранилище" },
  { id: "settings.folders", group: "Настройки", label: "Папки и чат" },
  { id: "settings.programs", group: "Настройки", label: "Включение программ и их порядок" },
  { id: "program.add", group: "Настройки", label: "Добавлять свои программы" },
  { id: "settings.covers", group: "Настройки", label: "Правила обложки" },
  { id: "settings.tags", group: "Настройки", label: "Общие теги" },
  { id: "settings.icons", group: "Настройки", label: "Иконки файлов" },
  { id: "settings.canvas", group: "Настройки", label: "Холст Photoshop" },
  { id: "type.edit", group: "Настройки", label: "Типы проектов" },
  { id: "user.edit", group: "Настройки", label: "Люди и группы" },
  { id: "role.edit", group: "Настройки", label: "Роли" },
  { id: "update.upload", group: "Настройки", label: "Загружать обновление" },
  { id: "instruction.upload", group: "Настройки", label: "Загружать инструкцию" },
  { id: "settings.edit", group: "Настройки", label: "Все настройки сразу" },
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
  "board.team",
];

const IMPLIED: Partial<Record<AccessKey, AccessKey[]>> = {
  "settings.edit": [
    "settings.folders",
    "settings.programs",
    "program.add",
    "settings.covers",
    "settings.tags",
    "settings.icons",
    "settings.canvas",
    "instruction.upload",
    "role.edit",
  ],
  "project.edit": ["project.type", "project.groups", "project.working", "project.cover", "project.version"],
  "project.create": ["project.duplicate"],
  "vault.edit": ["vault.import", "vault.delete"],
  "user.edit": ["role.edit"],
};

export function can(person: Pick<Person, "role"> | null | undefined, roles: RoleDef[] | undefined, key: AccessKey) {
  if (!person) return false;
  if (person.role === "admin") return true;
  const custom = (roles ?? []).find((item) => item.id === person.role);
  const list = custom?.access ?? (person.role === "user" ? USER_ACCESS : []);
  if (list.includes(key)) return true;
  return (Object.keys(IMPLIED) as AccessKey[]).some((parent) => IMPLIED[parent]?.includes(key) && list.includes(parent));
}
