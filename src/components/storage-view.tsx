import { canSeeVault, KIND_LABEL, projectsCount, toneFill } from "@/lib/format";
import { can } from "@/lib/access";
import { useSessionUser, useStudio } from "@/lib/store";
import { AvatarStack, Button, FolderShape } from "@/components/ui";

export function StorageView() {
  const vaults = useStudio((state) => state.vaults);
  const projects = useStudio((state) => state.projects);
  const people = useStudio((state) => state.people);
  const setModal = useStudio((state) => state.setModal);
  const disableVault = useStudio((state) => state.disableVault);
  const deleteVault = useStudio((state) => state.deleteVault);
  const openVault = useStudio((state) => state.openVault);
  const user = useSessionUser();
  const roles = useStudio((state) => state.settings.roles);
  if (!user) return null;
  const manage = can(user, roles, "vault.edit");
  const canImport = can(user, roles, "vault.import");
  const canDelete = can(user, roles, "vault.delete");
  const mine = vaults.filter((vault) => manage || (!vault.disabled && vault.memberIds.includes(user.id)) || canSeeVault(user, vault, roles));

  return (
    <div className="pt-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Хранилища</h1>
        </div>
        {manage && <Button onClick={() => setModal({ kind: "vault" })}>Подключить</Button>}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {mine.map((vault, index) => {
          const members = vault.memberIds
            .map((id) => people.find((person) => person.id === id))
            .filter((person) => person !== undefined);
          const count = projects.filter((project) => project.vaultId === vault.id).length;
          return (
            <article
              key={vault.id}
              className="vault-folder anim-rise relative"
              style={{ animationDelay: `${index * 80}ms` }}
            >
              <FolderShape tone={vault.tone}>
                <div className="px-5 pb-5 pt-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 text-sm text-muted">
                        <span className={`size-2.5 rounded-full ${toneFill[vault.tone]}`} />
                        {KIND_LABEL[vault.kind]}
                      </p>
                      <h2 className="mt-1 truncate text-xl font-semibold">{vault.name}</h2>
                      {vault.disabled && <p className="mt-1 text-sm text-danger">Отключено</p>}
                    </div>
                    {(manage || canImport || canDelete) && (
                      <div className="flex gap-2">
                        {canImport && (
                        <Button variant="soft" size="sm" onClick={() => setModal({ kind: "import", vaultId: vault.id })}>
                          Импорт
                        </Button>
                        )}
                        {manage && (
                        <Button variant="soft" size="sm" onClick={() => disableVault(vault.id)}>
                          {vault.disabled ? "Включить" : "Отключить"}
                        </Button>
                        )}
                        {manage && (
                        <Button variant="soft" size="sm" onClick={() => setModal({ kind: "vault", vaultId: vault.id })}>
                          Изменить
                        </Button>
                        )}
                        {canDelete && (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => {
                            if (window.confirm(`Удалить хранилище «${vault.name}» и его проекты из списка?`)) {
                              deleteVault(vault.id);
                            }
                          }}
                        >
                          Удалить
                        </Button>
                        )}
                      </div>
                    )}
                  </div>
                  <p className="path mt-4 text-muted">{vault.path}</p>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <AvatarStack people={members} />
                    <button type="button" className="text-sm font-semibold" onClick={() => openVault(vault.id)}>
                      {projectsCount(count)}
                    </button>
                  </div>
                </div>
              </FolderShape>
            </article>
          );
        })}
      </div>
    </div>
  );
}
