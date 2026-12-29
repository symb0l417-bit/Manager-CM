import { APP_META, STORAGE_TYPE_ID, toneBg } from "@/lib/format";
import { can } from "@/lib/access";
import { glyphFor } from "@/lib/library";
import { useSessionUser, useStudio } from "@/lib/store";
import { AppGlyph, Button, SvgMark } from "@/components/ui";

export function TemplatesView({ embedded = false }: { embedded?: boolean }) {
  const types = useStudio((state) => state.types);
  const projects = useStudio((state) => state.projects);
  const setModal = useStudio((state) => state.setModal);
  const deleteType = useStudio((state) => state.deleteType);
  const user = useSessionUser();
  const icons = useStudio((state) => state.settings.icons ?? []);
  const roles = useStudio((state) => state.settings.roles);
  const extras = useStudio((state) => state.settings.extraPrograms ?? []);
  const admin = Boolean(user && can(user, roles, "type.edit"));

  return (
    <div className={embedded ? "" : "pt-5"}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className={embedded ? "font-semibold" : "text-2xl font-semibold"}>Типы проектов</h2>
        </div>
        {admin && <Button onClick={() => setModal({ kind: "type" })}>Новый тип</Button>}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {types.map((type) => {
          const glyph = glyphFor(type.iconId, icons);
          const count = projects.filter((project) => project.typeId === type.id).length;
          return (
            <article key={type.id} className="rounded-3xl border border-line bg-surface p-5 shadow-soft">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className={`grid size-11 place-items-center rounded-2xl ${toneBg[type.tone]}`}>
                    {glyph ? <SvgMark svg={glyph.svg} className="size-5" /> : <AppGlyph id={type.appId} className="size-5" />}
                  </span>
                  <div>
                    <h2 className="font-semibold">{type.name}</h2>
                    <p className="text-sm text-muted">{type.id === STORAGE_TYPE_ID ? "Стандартная категория" : APP_META[type.appId as keyof typeof APP_META]?.label ?? extras.find((item) => item.id === type.appId)?.name ?? type.name}</p>
                  </div>
                </div>
                {admin && type.id !== STORAGE_TYPE_ID && (
                  <div className="flex gap-2">
                    <Button variant="soft" size="sm" onClick={() => setModal({ kind: "type", typeId: type.id })}>
                      Изменить
                    </Button>
                    <Button variant="danger" size="sm" onClick={() => deleteType(type.id)}>
                      Удалить
                    </Button>
                  </div>
                )}
              </div>
              <dl className="mt-4 grid gap-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Файл</dt>
                  <dd className="path">{type.templateFile}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Папка</dt>
                  <dd className="path">{type.folderPattern}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Версии</dt>
                  <dd>{type.versioning ? `да, ${type.versionPattern}` : "выключены"}</dd>
                </div>
                {type.useCanvas === false && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Холст</dt>
                    <dd>выключен</dd>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Проектов</dt>
                  <dd className="tabular-nums">{count}</dd>
                </div>
              </dl>
            </article>
          );
        })}
      </div>
    </div>
  );
}
