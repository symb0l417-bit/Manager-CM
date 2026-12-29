import { useRef, useState } from "react";
import { Paperclip, Send, X } from "lucide-react";
import { formatDay } from "@/lib/format";
import { chatFileSrc, uploadChatFile } from "@/lib/remote";
import { useSessionUser, useStudio } from "@/lib/store";
import type { ChatAttachment } from "@/lib/types";
import { cn } from "@/lib/cn";
import { fieldClass } from "@/components/ui";

export function ChatView() {
  const user = useSessionUser();
  const people = useStudio((state) => state.people);
  const messages = useStudio((state) => state.messages);
  const projects = useStudio((state) => state.projects);
  const sendMessage = useStudio((state) => state.sendMessage);
  const pushToast = useStudio((state) => state.pushToast);
  const setDetail = useStudio((state) => state.setDetail);
  const [peerId, setPeerId] = useState("");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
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
                    {(item.attachments ?? []).map((file) => (
                      <Attachment key={file.id} file={file} mine={mine} />
                    ))}
                    {item.projectId && (
                      <button
                        type="button"
                        className={cn("mt-1 block text-left text-sm font-semibold underline", mine ? "text-bg" : "text-ink")}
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
              className="mt-3 flex items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!text.trim() && files.length === 0) return;
                const pending = files;
                const body = text;
                setBusy(true);
                void Promise.all(pending.map((file) => uploadChatFile(file)))
                  .then((attachments) => {
                    sendMessage(peer.id, body, undefined, attachments);
                    setText("");
                    setFiles([]);
                  })
                  .catch((error: unknown) => {
                    pushToast(error instanceof Error ? error.message : "Не удалось отправить файл");
                  })
                  .finally(() => setBusy(false));
              }}
            >
              <input
                ref={fileRef}
                type="file"
                multiple
                className="sr-only"
                onChange={(event) => {
                  const picked = Array.from(event.target.files ?? []);
                  event.target.value = "";
                  if (picked.length) setFiles((current) => [...current, ...picked].slice(0, 8));
                }}
              />
              <button
                type="button"
                aria-label="Вложение"
                className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface-2"
                onClick={() => fileRef.current?.click()}
              >
                <Paperclip className="size-4" strokeWidth={1.75} />
              </button>
              <div className="min-w-0 flex-1">
                {files.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1">
                    {files.map((file, index) => (
                      <button
                        key={`${file.name}-${index}`}
                        type="button"
                        className="flex max-w-full items-center gap-1 rounded-full bg-surface-2 px-2 py-1 text-xs"
                        onClick={() => setFiles((current) => current.filter((_, item) => item !== index))}
                      >
                        <span className="truncate">{file.name}</span>
                        <X className="size-3 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
                <input
                  className={fieldClass}
                  value={text}
                  placeholder="Сообщение"
                  onChange={(event) => setText(event.target.value)}
                />
              </div>
              <button
                type="submit"
                aria-label="Отправить"
                disabled={busy || (!text.trim() && files.length === 0)}
                className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-bg disabled:opacity-40"
              >
                <Send className="size-4" strokeWidth={1.75} />
              </button>
            </form>
          </>
        ) : (
          <p className="text-sm text-muted">Нет собеседников</p>
        )}
      </section>
    </div>
  );
}

function Attachment({ file, mine }: { file: ChatAttachment; mine: boolean }) {
  const src = chatFileSrc(file.path, file.name);
  if (file.mime.startsWith("image/")) {
    return <img src={src} alt={file.name} className="mt-2 max-h-48 rounded-xl object-cover" />;
  }
  return (
    <a href={src} download={file.name} className={cn("mt-1 block truncate text-sm underline", mine ? "text-bg" : "text-ink")}>
      {file.name}
    </a>
  );
}
