import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { format } from "date-fns";
import { Download, Folder, Paperclip, Pencil, Send, Smile, X } from "lucide-react";
import { formatSmart, sharedFilesPath } from "@/lib/format";
import { can } from "@/lib/access";
import { markChatRead, unreadFrom, useChatRead } from "@/lib/chat-read";
import { chatAssetUrl, chatFolder, droppedPath, openChatDir, openChatFile, pickChatFiles, saveChatFile, saveChatRead } from "@/lib/fs";
import { setActiveChatPeer, useSessionUser, useStudio } from "@/lib/store";
import type { ChatAttachment, ChatMessage, Person, Tone } from "@/lib/types";
import { cn } from "@/lib/cn";
import { fieldClass } from "@/components/ui";

const EMOJI = ["😀", "😁", "😂", "🤣", "😊", "😍", "😘", "😎", "🤔", "😴", "😢", "😡", "👍", "👎", "👏", "🙏", "🔥", "❤️", "💯", "🎉", "✨", "✅", "❌", "👀", "💪", "🤝", "📌", "⭐", "💡", "📎", "📁", "🎨", "🎬", "📷", "💻", "⚡", "🚀", "💬", "😅", "🙂", "😉"];

function groupReactions(reactions: { emoji: string; userId: string }[] | undefined) {
  const map = new Map<string, string[]>();
  for (const item of reactions ?? []) {
    const list = map.get(item.emoji) ?? [];
    list.push(item.userId);
    map.set(item.emoji, list);
  }
  return [...map.entries()];
}

const TONE: Record<Tone, string> = {
  sky: "bg-sky-soft text-sky",
  lilac: "bg-lilac-soft text-lilac",
  peach: "bg-peach-soft text-peach",
  mint: "bg-mint-soft text-mint",
};

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

function when(iso: string) {
  const date = new Date(iso);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return format(date, "HH:mm");
  return formatSmart(iso);
}

function mimeOf(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "gif") return "image/gif";
  if (ext === "webp") return "image/webp";
  if (ext === "bmp") return "image/bmp";
  return "";
}

function previewOf(message: ChatMessage | undefined, projects: { id: string; name: string }[]) {
  if (!message) return "Нет сообщений";
  if (message.text.trim()) return message.text.replace(/\s+/g, " ");
  if (message.projectId) return projects.find((item) => item.id === message.projectId)?.name ?? "Проект";
  if (message.attachments?.length) return message.attachments[0].name;
  return "Сообщение";
}

export function ChatView() {
  const user = useSessionUser();
  const people = useStudio((state) => state.people);
  const messages = useStudio((state) => state.messages);
  const chatReads = useStudio((state) => state.chatReads);
  const projects = useStudio((state) => state.projects);
  const chatPath = sharedFilesPath(useStudio((state) => state.settings));
  const roles = useStudio((state) => state.settings.roles);
  const sendMessage = useStudio((state) => state.sendMessage);
  const editMessage = useStudio((state) => state.editMessage);
  const deleteMessage = useStudio((state) => state.deleteMessage);
  const reactToMessage = useStudio((state) => state.reactToMessage);
  const pushToast = useStudio((state) => state.pushToast);
  const setDetail = useStudio((state) => state.setDetail);
  const maySend = Boolean(user && can(user, roles, "chat.send"));
  const [peerId, setPeerId] = useState("");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<{ name: string; mime: string; sourcePath?: string; bytes?: Uint8Array }[]>([]);
  const [reply, setReply] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [emojiFor, setEmojiFor] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [dropHot, setDropHot] = useState(false);
  useChatRead();
  const peers = !user
    ? []
    : people
        .filter((person) => person.id !== user.id)
        .map((person) => {
          const last = messages
            .filter(
              (item) =>
                (item.fromId === user.id && item.toId === person.id) || (item.fromId === person.id && item.toId === user.id),
            )
            .slice()
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            .at(-1);
          return { person, last };
        })
        .sort((a, b) => (b.last?.createdAt ?? "").localeCompare(a.last?.createdAt ?? ""));
  const peer = peers.find((item) => item.person.id === peerId)?.person ?? peers[0]?.person;
  const folder = user && peer ? chatFolder(user.name, peer.name) : "";
  const thread = messages
    .filter(
      (item) =>
        user &&
        peer &&
        ((item.fromId === user.id && item.toId === peer.id) || (item.fromId === peer.id && item.toId === user.id)),
    )
    .slice()
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const needle = find.trim().toLocaleLowerCase("ru");
  const shown = needle
    ? thread.filter(
        (item) =>
          item.text.toLocaleLowerCase("ru").includes(needle) ||
          (item.attachments ?? []).some((file) => file.name.toLocaleLowerCase("ru").includes(needle)),
      )
    : thread;
  const lastAt = thread.at(-1)?.createdAt ?? "";

  useEffect(() => {
    setActiveChatPeer(peer?.id ?? "");
    return () => setActiveChatPeer("");
  }, [peer?.id]);

  useEffect(() => {
    if (!user || !peer || !lastAt) return;
    const mark = () => {
      if (!document.hasFocus()) return;
      if (markChatRead(user.id, peer.id, lastAt) && chatPath && folder) void saveChatRead(chatPath, folder, user.id, lastAt);
    };
    mark();
    window.addEventListener("focus", mark);
    return () => window.removeEventListener("focus", mark);
  }, [user, peer, lastAt, chatPath, folder]);

  if (!user) return null;
  if (!chatPath?.trim()) {
    return (
      <div className="grid h-full place-items-center">
        <p className="text-sm text-muted">Папка чата не задана</p>
      </div>
    );
  }

  function takeDropped(list: FileList | null) {
    if (!list?.length) return;
    const next = [...list]
      .slice(0, 8)
      .map((file) => ({ name: file.name, sourcePath: droppedPath(file), mime: file.type || mimeOf(file.name) }))
      .filter((file) => file.sourcePath);
    if (!next.length) {
      pushToast("Не удалось прочитать файл");
      return;
    }
    setFiles((current) => [...current, ...next].slice(0, 8));
  }

  function jump(id: string) {
    document.getElementById(`msg-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  const peerRead = chatReads.find((item) => item.folder === folder && item.userId === peer?.id)?.at ?? "";
  let readMarkId = "";
  if (peerRead) {
    for (const item of shown) {
      if (item.fromId === user.id && item.createdAt <= peerRead) readMarkId = item.id;
    }
  }

  return (
    <div className="grid h-full min-h-0 gap-3 overflow-hidden pt-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <aside className="min-h-0 overflow-y-auto rounded-3xl border border-line bg-surface p-2">
        {peers.length === 0 && <p className="px-3 py-4 text-sm text-muted">Нет собеседников</p>}
        {peers.map(({ person, last }) => {
          const active = peer?.id === person.id;
          return (
            <div
              key={person.id}
              className={cn("mb-1 flex items-center rounded-2xl", active ? "bg-sky-soft" : "hover:bg-surface-2")}
            >
              <button
                type="button"
                onClick={() => {
                  setPeerId(person.id);
                  setReply(null);
                  setEditing(null);
                  setText("");
                }}
                className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left"
              >
                <Avatar person={person} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-semibold">{person.name}</span>
                    {last && <span className="shrink-0 text-[11px] text-muted">{when(last.createdAt)}</span>}
                  </span>
                  <span className="mt-0.5 flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm text-muted">{previewOf(last, projects)}</span>
                    {unreadFrom(user.id, person.id, messages) > 0 && (
                      <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-ink px-1 text-[11px] font-semibold text-bg">
                        {unreadFrom(user.id, person.id, messages)}
                      </span>
                    )}
                  </span>
                </span>
              </button>
              {active && (
                <button
                  type="button"
                  aria-label="Папка чата"
                  title="Папка чата"
                  className="mr-1 grid size-9 shrink-0 place-items-center rounded-full hover:bg-surface"
                  onClick={() => {
                    void openChatDir(chatPath, chatFolder(user.name, person.name)).then((result) => {
                      if (!result.ok) pushToast(result.error ?? "Не удалось открыть папку");
                    });
                  }}
                >
                  <Folder className="size-4" strokeWidth={1.75} />
                </button>
              )}
            </div>
          );
        })}
      </aside>
      <section className="flex min-h-0 flex-col overflow-hidden rounded-3xl border border-line bg-surface">
        {peer ? (
          <>
            <header className="flex items-center gap-3 border-b border-line px-4 py-3">
              <Avatar person={peer} />
              <div className="min-w-0 flex-1">
                <h1 className="truncate font-semibold">{peer.name}</h1>
                {peer.title && <p className="truncate text-xs text-muted">{peer.title}</p>}
              </div>
              <input
                className={`${fieldClass} max-w-52`}
                value={find}
                placeholder="Поиск"
                onChange={(event) => setFind(event.target.value)}
              />
            </header>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {needle && shown.length === 0 && <p className="text-sm text-muted">Ничего не найдено</p>}
              {shown.map((item) => {
                const mine = item.fromId === user.id;
                const project = item.projectId ? projects.find((entry) => entry.id === item.projectId) : undefined;
                const quoted = item.replyTo ? thread.find((entry) => entry.id === item.replyTo) : undefined;
                return (
                  <div key={item.id} id={`msg-${item.id}`} className={cn("msg-in group flex items-end gap-2", mine ? "mine justify-end" : "justify-start")}>
                    {!mine && <Avatar person={peer} small />}
                    <div className={cn("max-w-[min(32rem,80%)]", mine && "order-first")}>
                      <div className={cn("rounded-3xl px-3.5 py-2.5 shadow-soft", mine ? "rounded-br-lg bg-ink text-bg" : "rounded-bl-lg bg-surface-2")}>
                        {item.replyTo && (
                          <button
                            type="button"
                            onClick={() => jump(item.replyTo!)}
                            className={cn(
                              "mb-2 block w-full truncate rounded-xl border-l-2 px-2 py-1 text-left text-xs",
                              mine ? "border-bg/70 bg-bg/10" : "border-ink/40 bg-bg/60",
                            )}
                          >
                            {quoted ? previewOf(quoted, projects) : "Сообщение"}
                          </button>
                        )}
                        {item.text && <p className="text-sm whitespace-pre-wrap">{item.text}</p>}
                        {(item.attachments ?? []).map((file) => (
                          <Attachment key={file.id} file={file} root={chatPath} folder={folder} mine={mine} />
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
                        <p className={cn("mt-1 text-[11px]", mine ? "text-bg/70" : "text-muted")}>
                          {when(item.createdAt)}
                          {item.editedAt ? " · изменено" : ""}
                        </p>
                      </div>
                      {item.id === readMarkId && <p className="mt-1 px-1 text-right text-[11px] text-muted">прочитано</p>}
                      {groupReactions(item.reactions).length > 0 && (
                        <div className={cn("mt-1 flex flex-wrap gap-1", mine && "justify-end")}>
                          {groupReactions(item.reactions).map(([emoji, users]) => (
                            <button
                              key={emoji}
                              type="button"
                              className={cn(
                                "rounded-full px-2 py-0.5 text-xs",
                                users.includes(user.id) ? "bg-ink text-bg" : "bg-surface-2",
                              )}
                              onClick={() => reactToMessage(item.id, emoji)}
                            >
                              {emoji} {users.length}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className={cn("mt-1 flex flex-wrap gap-x-3 gap-y-1 px-1 text-xs text-muted", mine && "justify-end")}>
                        <button
                          type="button"
                          onClick={() => setEmojiFor((current) => (current === item.id ? null : item.id))}
                        >
                          Реакция
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReply(item);
                            setEditing(null);
                            setConfirmDelete(null);
                          }}
                        >
                          Ответить
                        </button>
                        {(mine || user.role === "admin") && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(item);
                              setReply(null);
                              setConfirmDelete(null);
                              setText(item.text);
                              setFiles([]);
                            }}
                          >
                            Изменить
                          </button>
                        )}
                        {(mine || user.role === "admin") && (
                          <button
                            type="button"
                            className="text-danger"
                            onClick={() => {
                              if (confirmDelete !== item.id) {
                                setConfirmDelete(item.id);
                                return;
                              }
                              deleteMessage(item.id);
                              setConfirmDelete(null);
                              if (editing?.id === item.id) {
                                setEditing(null);
                                setText("");
                              }
                            }}
                          >
                            {confirmDelete === item.id ? "Точно удалить" : "Удалить"}
                          </button>
                        )}
                      </div>
                      {emojiFor === item.id && (
                        <div className="mt-1 grid grid-cols-8 gap-1 rounded-2xl bg-surface-2 p-2">
                          {EMOJI.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              className="text-lg"
                              onClick={() => {
                                reactToMessage(item.id, emoji);
                                setEmojiFor(null);
                              }}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {maySend && (
            <form
              className={cn("border-t border-line px-3 py-3", dropHot && "bg-sky-soft")}
              onDragOver={(event) => {
                if (![...event.dataTransfer.types].includes("Files") || editing) return;
                event.preventDefault();
                setDropHot(true);
              }}
              onDragLeave={() => setDropHot(false)}
              onDrop={(event) => {
                if (editing) return;
                event.preventDefault();
                setDropHot(false);
                takeDropped(event.dataTransfer.files);
              }}
              onSubmit={(event) => {
                event.preventDefault();
                if (editing) {
                  if (!text.trim()) return;
                  editMessage(editing.id, text);
                  setEditing(null);
                  setText("");
                  return;
                }
                if (!text.trim() && files.length === 0) return;
                const body = text;
                const replyId = reply?.id;
                const pending = files.map((file) => ({
                  name: file.name,
                  mime: file.mime,
                  sourcePath: file.sourcePath,
                  bytes: file.bytes,
                }));
                if (pending.some((file) => !file.sourcePath && !file.bytes?.length)) {
                  pushToast("Не удалось прочитать файл");
                  return;
                }
                sendMessage(peer.id, body, undefined, pending, replyId);
                setText("");
                setFiles([]);
                setReply(null);
              }}
            >
              {(reply || editing) && (
                <div className="mb-2 flex items-center gap-2 rounded-2xl bg-surface-2 px-3 py-2 text-sm">
                  {editing ? <Pencil className="size-3.5 shrink-0" /> : null}
                  <span className="min-w-0 flex-1 truncate">{editing ? "Редактирование" : previewOf(reply ?? undefined, projects)}</span>
                  <button
                    type="button"
                    aria-label="Отмена"
                    onClick={() => {
                      setReply(null);
                      setEditing(null);
                      if (editing) setText("");
                    }}
                  >
                    <X className="size-4" />
                  </button>
                </div>
              )}
              {emojiFor === "compose" && (
                <div className="mb-2 grid grid-cols-8 gap-1 rounded-2xl bg-surface-2 p-2">
                  {EMOJI.map((emoji) => (
                    <button key={emoji} type="button" className="text-lg" onClick={() => setText((current) => `${current}${emoji}`)}>
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex items-end gap-2">
                <button
                  type="button"
                  aria-label="Эмодзи"
                  className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2"
                  onClick={() => setEmojiFor((current) => (current === "compose" ? null : "compose"))}
                >
                  <Smile className="size-4" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  aria-label="Вложение"
                  disabled={Boolean(editing)}
                  className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 disabled:opacity-40"
                  onClick={() => {
                    void pickChatFiles().then((picked) => {
                      if (!picked.length) return;
                      const next = picked.map((sourcePath) => {
                        const name = sourcePath.split(/[\\/]/).pop() || "файл";
                        return { name, sourcePath, mime: mimeOf(name) };
                      });
                      setFiles((current) => [...current, ...next].slice(0, 8));
                    });
                  }}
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
                    placeholder={editing ? "Новый текст" : "Сообщение"}
                    onChange={(event) => setText(event.target.value)}
                    onPaste={(event) => {
                      const images = [...event.clipboardData.items].filter((item) => item.type.startsWith("image/"));
                      if (!images.length || editing) return;
                      event.preventDefault();
                      void Promise.all(
                        images.map(async (item) => {
                          const file = item.getAsFile();
                          if (!file) return null;
                          const bytes = new Uint8Array(await file.arrayBuffer());
                          if (!bytes.length) return null;
                          const ext = file.type.includes("jpeg") ? "jpg" : "png";
                          return { name: `снимок.${ext}`, mime: file.type || "image/png", bytes };
                        }),
                      ).then((next) => {
                        const ready = next.filter((item) => item !== null);
                        setFiles((current) => [...current, ...ready].slice(0, 8));
                      });
                    }}
                  />
                </div>
                <button
                  type="submit"
                  aria-label="Отправить"
                  disabled={!text.trim() && files.length === 0}
                  className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-bg disabled:opacity-40"
                >
                  <Send className="size-4" strokeWidth={1.75} />
                </button>
              </div>
            </form>
            )}
          </>
        ) : (
          <p className="m-auto text-sm text-muted">Нет собеседников</p>
        )}
      </section>
    </div>
  );
}

function Avatar({ person, small }: { person: Person; small?: boolean }) {
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-full font-semibold",
        small ? "size-8 text-[10px]" : "size-11 text-sm",
        TONE[person.tone] ?? TONE.sky,
      )}
      title={person.name}
    >
      {initials(person.name)}
    </span>
  );
}

function Attachment({ file, root, folder, mine }: { file: ChatAttachment; root: string; folder: string; mine: boolean }) {
  const pushToast = useStudio((state) => state.pushToast);
  const [src, setSrc] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!file.path || file.path.startsWith("/api/") || !folder) return;
    let live = true;
    void chatAssetUrl(root, folder, file.path).then((value) => {
      if (live) setSrc(value);
    });
    return () => {
      live = false;
    };
  }, [file.path, root, folder]);

  function reveal() {
    if (!file.path || file.path.startsWith("/api/")) return;
    void openChatFile(root, folder, file.path).then((result) => {
      if (!result.ok) pushToast(result.error ?? "Не удалось открыть");
    });
  }

  function save() {
    if (!file.path || file.path.startsWith("/api/")) return;
    void saveChatFile(root, folder, file.path, file.name).then((result) => {
      if (!result.ok && !result.canceled) pushToast(result.error ?? "Не удалось сохранить");
    });
  }

  const image = file.mime.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name);
  if (image && src) {
    return (
      <>
        <button type="button" className="mt-2 block" onClick={() => setOpen(true)}>
          <img src={src} alt={file.name} className="max-h-48 rounded-xl object-cover" />
        </button>
        {open &&
          createPortal(
            <div className="fixed inset-0 flex flex-col p-4" style={{ zIndex: 90, background: "rgb(30 27 24 / 0.86)" }} onClick={() => setOpen(false)}>
              <div className="flex justify-end gap-2" onClick={(event) => event.stopPropagation()}>
                <button type="button" className="rounded-full bg-white px-3 py-2 text-sm text-ink-fixed" onClick={reveal}>
                  Открыть
                </button>
                <button type="button" className="flex items-center gap-2 rounded-full bg-white px-3 py-2 text-sm text-ink-fixed" onClick={save}>
                  <Download className="size-4" />
                  Сохранить
                </button>
                <button type="button" aria-label="Закрыть" className="grid size-10 place-items-center rounded-full bg-white text-ink-fixed" onClick={() => setOpen(false)}>
                  <X className="size-4" />
                </button>
              </div>
              <img src={src} alt={file.name} className="m-auto max-h-[calc(100%-4rem)] max-w-full object-contain" onClick={(event) => event.stopPropagation()} />
            </div>,
            document.body,
          )}
      </>
    );
  }
  return (
    <button
      type="button"
      className={cn("mt-1 block max-w-full truncate text-left text-sm underline", mine ? "text-bg" : "text-ink")}
      onClick={reveal}
    >
      {file.name}
    </button>
  );
}
