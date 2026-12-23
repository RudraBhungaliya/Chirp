import { useEffect, useMemo, useState } from "react";
import {
  Archive, ArchiveRestore, Bell, BellOff, ChevronDown, LogOut, MailOpen, MessageSquarePlus, Pin, PinOff, Trash2,
} from "lucide-react";
import Avatar from "@/components/common/Avatar";
import { confirm } from "@/components/common/confirm";
import IconButton from "@/components/common/IconButton";
import Menu from "@/components/common/Menu";
import SearchField from "@/components/common/SearchField";
import Ticks from "@/components/chat/Ticks";
import { api } from "@/lib/api";
import { listTime, preview } from "@/lib/format";
import { deleteChat, openChatWith, removeMember, selectChat, setChatState } from "@/state/engine";
import { attempt, chatAvatar, chatTitle, isMuted, nameOf, otherId, useMe, useStore } from "@/state/store";
import { cn } from "@/lib/utils";
import PanelHeader, { Row } from "./PanelHeader";

const FOREVER = "9999-12-31T00:00:00.000Z";
const HOUR = 3_600_000;
const NONE = {};

function ChatItem({ chat, selected }) {
  const users = useStore((s) => s.users);
  const typing = useStore((s) => s.typing[chat._id] || NONE);
  const pending = useStore((s) => s.outbox.findLast((m) => m.chatId === chat._id));
  const me = useMe();
  const [menu, setMenu] = useState(false);
  const title = chatTitle(chat, users, me);
  const peer = users[otherId(chat, me._id)];
  const last = pending || chat.lastMessage;
  const [typist, activity] = Object.entries(typing)[0] || [];
  const muted = isMuted(chat);
  const change = (changes) => attempt(setChatState(chat._id, changes));

  let line = last ? preview(last, { nameOf, meId: me._id }) : chat.isGroup ? "" : "Start a conversation";
  if (chat.isGroup && last && !last.system && last.sender !== me._id) line = `${nameOf(last.sender).split(" ")[0]}: ${line}`;

  return (
    <div
      className={cn("group/chat relative", selected ? "bg-field" : "hover:bg-bar")}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu(true);
      }}
    >
      <button type="button" aria-current={selected || undefined} onClick={() => selectChat(chat._id)} className="w-full flex items-center gap-3 px-3 py-2.5 text-left">
        <Avatar src={chatAvatar(chat, users, me)} name={title} group={chat.isGroup} online={!chat.isGroup && peer?._id !== me._id && peer?.isActive} />
        <span className="flex-1 min-w-0">
          <span className="flex items-baseline gap-2">
            <span className="flex-1 truncate">{title}</span>
            {last && <span className={cn("text-xs shrink-0", chat.unreadCount ? "text-brand font-medium" : "text-dim")}>{listTime(last.createdAt)}</span>}
          </span>
          <span className="flex items-center gap-1.5 mt-0.5 h-5">
            {typist ? (
              <span className="flex-1 text-sm text-brand truncate">
                {chat.isGroup && `${nameOf(typist)} is `}{activity === "recording" ? "recording audio…" : "typing…"}
              </span>
            ) : (
              <>
                {last?.sender === me._id && !last.system && !last.deleted && !last.call && <Ticks status={last.status} group={chat.isGroup} className="text-dim" />}
                <span className="flex-1 text-sm text-dim truncate">{line}</span>
              </>
            )}
            {muted && <BellOff className="w-4 h-4 text-dim shrink-0" aria-label="Muted" />}
            {chat.pinnedAt && <Pin className="w-4 h-4 text-dim shrink-0" aria-label="Pinned" />}
            {(chat.unreadCount > 0 || chat.markedUnread) && (
              <span aria-label={`${chat.unreadCount || "Marked"} unread`} className={cn("min-w-5 h-5 px-1.5 rounded-full text-xs font-semibold grid place-items-center shrink-0", muted ? "bg-dim text-panel" : "bg-brand text-on-brand")}>
                {chat.unreadCount || ""}
              </span>
            )}
          </span>
        </span>
      </button>
      <Menu
        open={menu}
        onOpenChange={setMenu}
        trigger={
          <button type="button" aria-label={`Options for ${title}`} className={cn("absolute right-2 bottom-2 p-0.5 rounded-full bg-raised text-dim shadow opacity-0 group-hover/chat:opacity-100 focus-visible:opacity-100", menu && "opacity-100")}>
            <ChevronDown className="w-4 h-4" />
          </button>
        }
        items={[
          { label: chat.archived ? "Unarchive" : "Archive", icon: chat.archived ? ArchiveRestore : Archive, onSelect: () => change({ archived: !chat.archived }) },
          !chat.archived && { label: chat.pinnedAt ? "Unpin" : "Pin", icon: chat.pinnedAt ? PinOff : Pin, onSelect: () => change({ pinned: !chat.pinnedAt }) },
          muted
            ? { label: "Unmute", icon: Bell, onSelect: () => change({ mutedUntil: null }) }
            : {
                label: "Mute",
                icon: BellOff,
                onSelect: () =>
                  confirm({
                    title: `Mute ${title}?`,
                    body: "You still receive messages, without sounds or notifications.",
                    actions: [
                      { label: "8 hours", run: () => setChatState(chat._id, { mutedUntil: new Date(Date.now() + 8 * HOUR) }) },
                      { label: "1 week", run: () => setChatState(chat._id, { mutedUntil: new Date(Date.now() + 168 * HOUR) }) },
                      { label: "Always", run: () => setChatState(chat._id, { mutedUntil: FOREVER }) },
                    ],
                  }),
              },
          !chat.unreadCount && { label: chat.markedUnread ? "Mark as read" : "Mark as unread", icon: MailOpen, onSelect: () => change({ markedUnread: !chat.markedUnread }) },
          chat.isGroup
            ? {
                label: "Leave group", icon: LogOut, danger: true,
                onSelect: () => confirm({ title: `Leave ${title}?`, actions: [{ label: "Leave group", danger: true, run: () => removeMember(chat._id, me._id) }] }),
              }
            : {
                label: "Delete chat", icon: Trash2, danger: true,
                onSelect: () => confirm({ title: "Delete this chat?", body: "It is removed from your list only.", actions: [{ label: "Delete chat", danger: true, run: () => deleteChat(chat._id) }] }),
              },
        ]}
      />
    </div>
  );
}

const FILTERS = [
  ["all", "All"],
  ["unread", "Unread"],
  ["groups", "Groups"],
];

export default function ChatsPanel({ archived = false, onNew, onArchived, onBack }) {
  const chats = useStore((s) => s.chats);
  const users = useStore((s) => s.users);
  const selectedId = useStore((s) => s.selectedId);
  const ready = useStore((s) => s.ready);
  const me = useMe();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [hits, setHits] = useState({ q: "", list: [] });
  const q = query.trim().toLowerCase();

  useEffect(() => {
    if (q.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const list = await api("GET", `/message/search?q=${encodeURIComponent(q)}`).catch(() => []);
      if (!cancelled) setHits({ q, list });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q]);

  const sorted = useMemo(
    () =>
      Object.values(chats).sort((a, b) => {
        if (a.pinnedAt || b.pinnedAt) {
          if (!a.pinnedAt) return 1;
          if (!b.pinnedAt) return -1;
          return a.pinnedAt < b.pinnedAt ? 1 : -1;
        }
        return a.activityAt < b.activityAt ? 1 : -1;
      }),
    [chats]
  );
  const archivedCount = sorted.filter((c) => c.archived).length;
  const shown = sorted.filter((c) => {
    if (q) return chatTitle(c, users, me).toLowerCase().includes(q);
    if (c.archived !== archived) return false;
    if (filter === "unread") return c.unreadCount || c.markedUnread || c._id === selectedId;
    return filter !== "groups" || c.isGroup;
  });
  const inChat = new Set(sorted.filter((c) => !c.isGroup).map((c) => otherId(c, me._id)));
  const people = q ? Object.values(users).filter((u) => !inChat.has(u._id) && `${u.displayName} ${u.userName}`.toLowerCase().includes(q)) : [];
  const messages = q.length >= 2 && hits.q === q ? hits.list : [];

  return (
    <>
      <PanelHeader title={archived ? "Archived" : "Chats"} onBack={onBack}>
        {!archived && <IconButton icon={MessageSquarePlus} label="New chat" onClick={onNew} />}
      </PanelHeader>
      <div className="px-3 pb-2 space-y-2">
        <SearchField value={query} onChange={setQuery} placeholder="Search chats and messages" />
        {!q && !archived && (
          <div className="flex gap-2" role="group" aria-label="Filter chats">
            {FILTERS.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className={cn("px-3 py-1 rounded-full text-sm", filter === key ? "bg-brand/20 text-brand" : "bg-bar text-dim hover:text-ink")}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex-1 overflow-y-auto scroll-slim">
        {!q && !archived && archivedCount > 0 && filter === "all" && (
          <Row avatar={<span className="w-12 grid place-items-center text-brand"><Archive className="w-5 h-5" /></span>} title="Archived" end={<span className="text-xs text-dim">{archivedCount}</span>} onClick={onArchived} />
        )}
        {shown.map((chat) => <ChatItem key={chat._id} chat={chat} selected={chat._id === selectedId} />)}

        {people.length > 0 && <h2 className="px-4 pt-4 pb-1 text-sm text-brand">People</h2>}
        {people.map((u) => (
          <Row key={u._id} avatar={<Avatar src={u.avatar} name={u.displayName} online={u.isActive} />} title={u.displayName} subtitle={`@${u.userName}`} onClick={() => attempt(openChatWith(u._id))} />
        ))}

        {messages.length > 0 && <h2 className="px-4 pt-4 pb-1 text-sm text-brand">Messages</h2>}
        {messages.map((m) => chats[m.chatId] && (
          <Row key={m._id} title={chatTitle(chats[m.chatId], users, me)} subtitle={`${nameOf(m.sender)}: ${preview(m, { nameOf, meId: me._id })}`} end={<span className="text-xs text-dim self-start">{listTime(m.createdAt)}</span>} onClick={() => selectChat(m.chatId, m._id)} />
        ))}

        {!shown.length && !people.length && !messages.length && (
          <div className="px-8 py-12 text-center text-sm text-dim">
            {!ready ? "Loading your chats…" : q ? "Nothing found" : filter !== "all" || archived ? "No chats here" : (
              <>
                <p className="mb-4">No chats yet.</p>
                <button type="button" onClick={onNew} className="text-brand font-medium">Start one</button>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}
