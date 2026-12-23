import { useCallback, useMemo, useState } from "react";
import { ArrowLeft, BellOff, Info, MoreVertical, Phone, Search, Timer, Trash2, Video, X } from "lucide-react";
import Avatar from "@/components/common/Avatar";
import { confirm } from "@/components/common/confirm";
import IconButton from "@/components/common/IconButton";
import Menu from "@/components/common/Menu";
import { fileSize, lastSeen } from "@/lib/format";
import {
  clearChat, deleteChat, deleteForEveryone, deleteForMe, openChatWith, selectChat, setBlocked,
} from "@/state/engine";
import { startCall } from "@/state/call";
import { attempt, chatAvatar, chatTitle, isMuted, nameOf, otherId, setState, toast, useMe, useStore } from "@/state/store";
import AttachmentPreview from "./AttachmentPreview";
import Composer from "./Composer";
import ForwardDialog from "./ForwardDialog";
import MediaViewer from "./MediaViewer";
import MessageInfo from "./MessageInfo";
import MessageList from "./MessageList";

const NONE = {};
const EMPTY = [];

function Subtitle({ chat }) {
  const users = useStore((s) => s.users);
  const typing = useStore((s) => s.typing[chat._id] || NONE);
  const me = useMe();
  const active = Object.entries(typing);
  if (active.length) {
    const [id, state] = active[0];
    const verb = state === "recording" ? "recording audio…" : "typing…";
    return <span className="text-brand">{chat.isGroup ? `${nameOf(id)} is ${verb}` : verb}</span>;
  }
  if (chat.isGroup) {
    const names = chat.participants.filter((id) => id !== me._id).map((id) => users[id]?.displayName || "Someone").sort();
    return [...names, "You"].join(", ");
  }
  const id = otherId(chat, me._id);
  return id === me._id ? "Message yourself" : lastSeen(users[id]);
}

export default function ChatWindow({ chat, infoOpen, onInfo, onSearch }) {
  const users = useStore((s) => s.users);
  const maxFileSize = useStore((s) => s.config.maxFileSize);
  const loaded = useStore((s) => s.messages[chat._id]?.list || EMPTY);
  const me = useMe();
  const [replyTo, setReplyTo] = useState(null);
  const [editing, setEditing] = useState(null);
  const [forwarding, setForwarding] = useState(null);
  const [info, setInfo] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [attached, setAttached] = useState(null); // { files, asDocument }
  const [dragging, setDragging] = useState(false);
  // Captured on open: reading the chat resets the live counter immediately
  const [firstUnreadCount] = useState(() => chat.unreadCount);

  const peerId = otherId(chat, me._id);
  const isSelf = peerId === me._id;
  const blocked = !chat.isGroup && me.blocked.includes(peerId);
  const isAdmin = chat.admins.includes(me._id);
  const canSend = !blocked && !(chat.isGroup && chat.onlyAdminsSend && !isAdmin);
  const title = chatTitle(chat, users, me);

  const addFiles = useCallback(
    (files, asDocument = false) => {
      const fine = files.filter((f) => f.size > 0 && f.size <= maxFileSize);
      if (files.some((f) => f.size > maxFileSize)) toast(`Files can be up to ${fileSize(maxFileSize)}`, "error");
      if (files.some((f) => !f.size)) toast("Empty files can't be sent", "error");
      if (fine.length) {
        setAttached((prev) => (prev ? { ...prev, files: [...prev.files, ...fine] } : { files: fine, asDocument }));
      }
    },
    [maxFileSize]
  );

  const actions = useMemo(
    () => ({
      canSend,
      reply: (m) => {
        setEditing(null);
        setReplyTo(m);
      },
      edit: setEditing,
      forward: setForwarding,
      info: setInfo,
      openMedia: (m) => setViewing(m._id),
      openPerson: (id) => (id === me._id ? null : attempt(openChatWith(id))),
      jump: (messageId) => setState({ jumpTo: { chatId: chat._id, messageId } }),
      remove: (m) => {
        const everyone = !m.deleted && !m.call && (m.sender === me._id || (chat.isGroup && isAdmin));
        confirm({
          title: "Delete message?",
          actions: [
            everyone && !isSelf && { label: "Delete for everyone", danger: true, run: () => deleteForEveryone(m) },
            { label: "Delete for me", danger: true, run: () => deleteForMe(m) },
          ].filter(Boolean),
        });
      },
    }),
    [canSend, chat._id, chat.isGroup, isAdmin, isSelf, me._id]
  );

  const media = useMemo(() => loaded.filter((m) => !m.deleted && m.file && ["image", "video"].includes(m.type)), [loaded]);
  const closeViewer = useCallback(() => setViewing(null), []);

  return (
    <section
      aria-label={`Chat with ${title}`}
      className="flex-1 min-w-0 h-full relative flex flex-col bg-app overflow-hidden"
      onDragOver={(e) => {
        if (!canSend || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setDragging(false)}
      onDrop={(e) => {
        if (!canSend) return;
        e.preventDefault();
        setDragging(false);
        addFiles([...e.dataTransfer.files]);
      }}
    >
      <div className="absolute inset-0 pointer-events-none" style={{ backgroundImage: "url('/bg-canvas.jpg')", backgroundSize: 412, opacity: "var(--c-wallpaper)" }} />

      <header className="h-[60px] px-2 md:px-4 bg-bar flex items-center gap-1 z-10 shrink-0">
        <IconButton icon={ArrowLeft} label="Back to chats" onClick={() => selectChat(null)} className="md:hidden" />
        <button type="button" onClick={onInfo} aria-expanded={infoOpen} aria-label={`${title}, open details`} className="flex-1 min-w-0 flex items-center gap-3 text-left">
          <Avatar src={chatAvatar(chat, users, me)} name={title} size={40} group={chat.isGroup} />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5">
              <span className="truncate">{title}</span>
              {isMuted(chat) && <BellOff className="w-3.5 h-3.5 text-dim shrink-0" aria-label="Muted" />}
              {chat.disappearing > 0 && <Timer className="w-3.5 h-3.5 text-dim shrink-0" aria-label="Disappearing messages on" />}
            </span>
            <span className="block text-[13px] text-dim truncate"><Subtitle chat={chat} /></span>
          </span>
        </button>
        {!chat.isGroup && !isSelf && !blocked && (
          <>
            <IconButton icon={Video} label="Video call" onClick={() => startCall(chat, peerId, "video")} />
            <IconButton icon={Phone} label="Voice call" onClick={() => startCall(chat, peerId, "audio")} />
          </>
        )}
        <IconButton icon={Search} label="Search in chat" onClick={onSearch} className="hidden sm:block" />
        <Menu
          trigger={<IconButton icon={MoreVertical} label="Chat menu" />}
          items={[
            { label: chat.isGroup ? "Group info" : "Contact info", icon: Info, onSelect: onInfo },
            { label: "Search", icon: Search, onSelect: onSearch },
            { label: "Close chat", icon: X, onSelect: () => selectChat(null) },
            {
              label: "Clear messages",
              icon: Trash2,
              onSelect: () => confirm({ title: "Clear this chat?", body: "Messages are removed for you only.", actions: [{ label: "Clear chat", danger: true, run: () => clearChat(chat._id) }] }),
            },
            !chat.isGroup && {
              label: "Delete chat",
              icon: Trash2,
              danger: true,
              onSelect: () => confirm({ title: "Delete this chat?", body: "It is removed from your list only.", actions: [{ label: "Delete chat", danger: true, run: () => deleteChat(chat._id) }] }),
            },
          ]}
        />
      </header>

      <MessageList chat={chat} firstUnreadCount={firstUnreadCount} actions={actions} />

      {blocked ? (
        <div className="bg-bar z-10 p-4 text-center text-sm">
          You blocked this contact.{" "}
          <button type="button" className="text-brand font-medium" onClick={() => attempt(setBlocked(peerId, false))}>Unblock</button>
        </div>
      ) : canSend ? (
        <Composer
          key={editing?._id || "new"}
          chat={chat}
          replyTo={replyTo}
          editing={editing}
          onClearReply={() => setReplyTo(null)}
          onFiles={addFiles}
          onDone={() => setEditing(null)}
        />
      ) : (
        <p className="bg-bar z-10 p-4 text-center text-sm text-dim">Only admins can send messages</p>
      )}

      {attached && (
        <AttachmentPreview
          chatId={chat._id}
          files={attached.files}
          asDocument={attached.asDocument}
          replyTo={replyTo}
          onAdd={addFiles}
          onRemove={(i) => {
            const files = attached.files.filter((_, n) => n !== i);
            setAttached(files.length ? { ...attached, files } : null);
          }}
          onClose={() => setAttached(null)}
          onSent={() => {
            setAttached(null);
            setReplyTo(null);
          }}
        />
      )}
      {dragging && <div className="absolute inset-3 z-30 rounded-xl border-2 border-dashed border-brand bg-app/90 grid place-items-center text-lg pointer-events-none">Drop files to send</div>}
      {forwarding && <ForwardDialog message={forwarding} onClose={() => setForwarding(null)} />}
      {info && <MessageInfo message={info} chat={chat} onClose={() => setInfo(null)} />}
      {viewing && <MediaViewer items={media.some((m) => m._id === viewing) ? media : EMPTY} startId={viewing} onClose={closeViewer} />}
    </section>
  );
}
