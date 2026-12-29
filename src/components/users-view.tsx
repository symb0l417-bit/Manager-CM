import { KIND_LABEL, roleLabel, toneBg } from "@/lib/format";
import { can } from "@/lib/access";
import { useSessionUser, useStudio } from "@/lib/store";
import type { Role } from "@/lib/types";
import { Avatar, Button } from "@/components/ui";

export function UsersView({ embedded = false }: { embedded?: boolean }) {
  const people = useStudio((state) => state.people);
  const vaults = useStudio((state) => state.vaults);
  const setRole = useStudio((state) => state.setRole);
  const toggleMember = useStudio((state) => state.toggleMember);
  const setModal = useStudio((state) => state.setModal);
  const deleteUser = useStudio((state) => state.deleteUser);
  const user = useSessionUser();
  const roles = useStudio((state) => state.settings.roles);
  if (!user) return null;
  const admin = can(user, roles, "user.edit");
  const list = admin ? people : people.filter((person) => person.id === user.id);

  return (
    <div className={embedded ? "" : "pt-5"}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className={embedded ? "font-semibold" : "text-2xl font-semibold"}>Команда</h2>
        </div>
        {admin && <Button onClick={() => setModal({ kind: "user" })}>Добавить</Button>}
      </div>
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
