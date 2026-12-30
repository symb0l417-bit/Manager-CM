import { useState } from "react";
import { KIND_LABEL, roleLabel, toneBg } from "@/lib/format";
import { can } from "@/lib/access";
import { useSessionUser, useStudio } from "@/lib/store";
import type { Role, TeamGroup } from "@/lib/types";
import { Avatar, Button, fieldClass } from "@/components/ui";

export function UsersView({ embedded = false }: { embedded?: boolean }) {
  const people = useStudio((state) => state.people);
  const vaults = useStudio((state) => state.vaults);
  const setRole = useStudio((state) => state.setRole);
  const toggleMember = useStudio((state) => state.toggleMember);
  const setModal = useStudio((state) => state.setModal);
  const deleteUser = useStudio((state) => state.deleteUser);
  const groups = useStudio((state) => state.settings.groups) ?? [];
  const updateSettings = useStudio((state) => state.updateSettings);
  const user = useSessionUser();
  const roles = useStudio((state) => state.settings.roles);
  const [groupName, setGroupName] = useState("");
  if (!user) return null;
  const admin = can(user, roles, "user.edit");
  const list = admin ? people : people.filter((person) => person.id === user.id);

  function saveGroups(next: TeamGroup[]) {
    updateSettings({ groups: next });
  }

  return (
    <div className={embedded ? "" : "pt-5"}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className={embedded ? "font-semibold" : "text-2xl font-semibold"}>Команда</h2>
        </div>
        {admin && <Button onClick={() => setModal({ kind: "user" })}>Добавить</Button>}
      </div>
      {admin && (
        <section className="mb-6">
          <h3 className="text-sm font-semibold">Группы</h3>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const name = groupName.trim().slice(0, 40);
              if (!name) return;
              saveGroups([...groups, { id: `g-${Date.now().toString(36)}`, name, memberIds: [] }]);
              setGroupName("");
            }}
          >
            <input className={fieldClass} value={groupName} placeholder="Название группы" onChange={(event) => setGroupName(event.target.value)} />
            <Button type="submit" disabled={!groupName.trim()}>Создать</Button>
          </form>
          <div className="mt-3 grid gap-3">
            {groups.map((group) => (
              <article key={group.id} className="rounded-3xl border border-line bg-surface p-3">
                <div className="flex items-center gap-2">
                  <input
                    className={fieldClass}
                    value={group.name}
                    onChange={(event) => saveGroups(groups.map((item) => (item.id === group.id ? { ...item, name: event.target.value.slice(0, 40) } : item)))}
                  />
                  <Button variant="danger" size="sm" onClick={() => saveGroups(groups.filter((item) => item.id !== group.id))}>Удалить</Button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {people.map((person) => {
                    const on = group.memberIds.includes(person.id);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        aria-pressed={on}
                        className={on ? "rounded-full bg-ink px-3 py-1 text-xs text-bg" : "rounded-full bg-surface-2 px-3 py-1 text-xs"}
                        onClick={() =>
                          saveGroups(
                            groups.map((item) =>
                              item.id === group.id
                                ? { ...item, memberIds: on ? item.memberIds.filter((id) => id !== person.id) : [...item.memberIds, person.id] }
                                : item,
                            ),
                          )
                        }
                      >
                        {person.name}
                      </button>
                    );
                  })}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
      <div className="grid gap-4">
        {list.map((person) => (
          <article key={person.id} className="rounded-3xl border border-line bg-surface p-4 shadow-soft">
            <div className="flex flex-wrap items-center gap-3">
              <Avatar person={person} />
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold">{person.name}</h2>
                <p className="text-sm text-muted">
                  {person.title} · {person.email}
                </p>
              </div>
              {admin ? (
                <select
                  aria-label={`Роль ${person.name}`}
                  className="h-10 rounded-full border border-line bg-surface px-3 text-sm"
                  value={person.role}
                  onChange={(event) => setRole(person.id, event.target.value as Role)}
                >
                  <option value="admin">Администратор</option>
                  <option value="user">Участник</option>
                  {(roles ?? []).filter((item) => item.id !== "admin" && item.id !== "user").map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className={`rounded-full px-3 py-1 text-sm ${toneBg[person.tone]}`}>
                  {roleLabel(person.role, roles)}
                </span>
              )}
              {admin && (
                <Button variant="ghost" size="sm" onClick={() => setModal({ kind: "user", userId: person.id })}>
                  Правка
                </Button>
              )}
              {admin && person.id !== user.id && (
                <Button variant="danger" size="sm" onClick={() => deleteUser(person.id)}>
                  Удалить
                </Button>
              )}
            </div>
            {admin && (
              <div className="mt-4 flex flex-wrap gap-2">
                {vaults.map((vault) => {
                  const on = vault.memberIds.includes(person.id);
                  return (
                    <button
                      key={vault.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleMember(vault.id, person.id)}
                      className={
                        on
                          ? "rounded-full bg-ink px-3 py-1.5 text-sm text-bg"
                          : "rounded-full bg-surface-2 px-3 py-1.5 text-sm"
                      }
                    >
                      {KIND_LABEL[vault.kind]} · {vault.name}
                    </button>
                  );
                })}
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
