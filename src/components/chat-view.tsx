import { useState } from "react";
import { formatDay } from "@/lib/format";
import { useSessionUser, useStudio } from "@/lib/store";
import { cn } from "@/lib/cn";
import { Button, fieldClass } from "@/components/ui";

export function ChatView() {
  const user = useSessionUser();
  const people = useStudio((state) => state.people);
  const messages = useStudio((state) => state.messages);
  const projects = useStudio((state) => state.projects);
  const sendMessage = useStudio((state) => state.sendMessage);
  const setDetail = useStudio((state) => state.setDetail);
  const [peerId, setPeerId] = useState("");
  const [text, setText] = useState("");
  const [projectId, setProjectId] = useState("");
  if (!user) return null;
  const peers = people.filter((person) => person.id !== user.id);
  const peer = peers.find((person) => person.id === peerId) ?? peers[0];
  const thread = messages
    .filter(
      (item) =>
        peer &&
        ((item.fromId === user.id && item.toId === peer.id) || (item.fromId === peer.id && item.toId === user.id)),
    )
    .slice()
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return (
    <div className="grid h-full min-h-0 gap-4 overflow-hidden pt-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="min-h-0 overflow-y-auto rounded-3xl border border-line bg-surface p-2">
        {peers.length === 0 && <p className="px-2 py-3 text-sm text-muted">Нет собеседников</p>}
        {peers.map((person) => (
          <button
            key={person.id}
            type="button"
            onClick={() => setPeerId(person.id)}
            className={cn(
              "mb-1 w-full rounded-2xl px-3 py-2 text-left",
              peer?.id === person.id ? "bg-sky-soft" : "hover:bg-surface-2",
            )}
          >
            <span className="block truncate font-medium">{person.name}</span>
          </button>
        ))}
      </aside>
      <section className="flex min-h-0 flex-col rounded-3xl border border-line bg-surface p-4">
        {peer ? (
          <>
            <h1 className="font-semibold">{peer.name}</h1>
            <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto">
              {thread.map((item) => {
                const mine = item.fromId === user.id;
                const project = item.projectId ? projects.find((entry) => entry.id === item.projectId) : undefined;
                return (
                  <div key={item.id} className={cn("max-w-lg rounded-2xl px-3 py-2", mine ? "ml-auto bg-ink text-bg" : "bg-surface-2")}>
                    {item.text && <p className="text-sm">{item.text}</p>}
                    {item.projectId && (
                      <button
                        type="button"
                        className={cn("mt-1 text-left text-sm font-semibold underline", mine ? "text-bg" : "text-ink")}
                        onClick={() => project && setDetail(project.id)}
                        disabled={!project}
                      >
                        {project ? project.name : "Проект недоступен"}
                      </button>
                    )}
                    <p className={cn("mt-1 text-xs", mine ? "text-bg/70" : "text-muted")}>{formatDay(item.createdAt)}</p>
                  </div>
                );
              })}
            </div>
            <form
              className="mt-3 flex flex-wrap gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                sendMessage(peer.id, text, projectId || undefined);
                setText("");
                setProjectId("");
              }}
            >
              <input className={`${fieldClass} min-w-40 flex-1`} value={text} placeholder="Сообщение" onChange={(event) => setText(event.target.value)} />
              <select className={`${fieldClass} w-48 shrink-0`} value={projectId} onChange={(event) => setProjectId(event.target.value)}>
                <option value="">Без проекта</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
              <Button type="submit" className="shrink-0" disabled={!text.trim() && !projectId}>
                Отправить
              </Button>
            </form>
          </>
        ) : (
          <p className="text-sm text-muted">Нет собеседников</p>
        )}
      </section>
    </div>
  );
}
