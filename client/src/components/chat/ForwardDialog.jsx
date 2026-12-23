import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import Avatar from "@/components/common/Avatar";
import Modal, { Button } from "@/components/common/Modal";
import SearchField from "@/components/common/SearchField";
import { api } from "@/lib/api";
import { forward, selectChat } from "@/state/engine";
import { attempt, chatAvatar, chatTitle, toast, useMe, useStore } from "@/state/store";

export default function ForwardDialog({ message, onClose }) {
  const chats = useStore((s) => s.chats);
  const users = useStore((s) => s.users);
  const me = useMe();
  const [picked, setPicked] = useState([]); // "chat:<id>" or "user:<id>"
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);

  const targets = useMemo(() => {
    const open = Object.values(chats)
      .filter((c) => !(c.isGroup && c.onlyAdminsSend && !c.admins.includes(me._id)))
      .sort((a, b) => (a.activityAt < b.activityAt ? 1 : -1));
    const known = new Set(open.filter((c) => !c.isGroup).flatMap((c) => (c.participants.length === 1 ? [me._id] : c.participants.filter((p) => p !== me._id))));
    return [
      ...open.map((c) => ({ key: `chat:${c._id}`, title: chatTitle(c, users, me), avatar: chatAvatar(c, users, me), group: c.isGroup })),
      ...Object.values(users)
        .filter((u) => !known.has(u._id) && u._id !== me._id)
        .map((u) => ({ key: `user:${u._id}`, title: u.displayName, avatar: u.avatar })),
    ];
  }, [chats, users, me]);
  const shown = targets.filter((t) => t.title.toLowerCase().includes(query.trim().toLowerCase()));

  const submit = async () => {
    setBusy(true);
    const done = await attempt(
      (async () => {
        const chatIds = await Promise.all(
          picked.map(async (key) => {
            const [kind, id] = key.split(":");
            return kind === "chat" ? id : (await api("POST", "/chats", { userId: id }))._id;
          })
        );
        await forward([message._id], chatIds);
        return chatIds;
      })()
    );
    setBusy(false);
    if (!done) return;
    onClose();
    if (done.length === 1 && chats[done[0]]) selectChat(done[0]);
    else toast("Forwarded");
  };

  return (
    <Modal
      title="Forward to"
      onClose={onClose}
      footer={<Button disabled={!picked.length || busy} onClick={submit}>{picked.length > 1 ? `Forward to ${picked.length}` : "Forward"}</Button>}
    >
      <div className="px-4 pb-2 sticky top-0 bg-panel z-1"><SearchField value={query} onChange={setQuery} placeholder="Search chats and people" autoFocus /></div>
      {shown.map((t) => {
        const on = picked.includes(t.key);
        return (
          <button
            key={t.key}
            type="button"
            role="checkbox"
            aria-checked={on}
            onClick={() => setPicked(on ? picked.filter((k) => k !== t.key) : [...picked, t.key])}
            className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-bar"
          >
            <span className={`w-5 h-5 rounded border grid place-items-center shrink-0 ${on ? "bg-brand border-brand text-on-brand" : "border-dim"}`}>{on && <Check className="w-4 h-4" />}</span>
            <Avatar src={t.avatar} name={t.title} size={40} group={t.group} />
            <span className="truncate">{t.title}</span>
          </button>
        );
      })}
      {!shown.length && <p className="text-sm text-dim text-center py-8">Nobody found</p>}
    </Modal>
  );
}
