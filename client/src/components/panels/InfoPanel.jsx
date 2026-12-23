import { useEffect, useState } from "react";
import { Ban, Camera, ChevronDown, FileText, LogOut, Pencil, Trash2, UserPlus, X } from "lucide-react";
import Avatar from "@/components/common/Avatar";
import { confirm } from "@/components/common/confirm";
import IconButton from "@/components/common/IconButton";
import Menu from "@/components/common/Menu";
import Modal, { Button } from "@/components/common/Modal";
import MediaViewer from "@/components/chat/MediaViewer";
import RichText from "@/components/common/RichText";
import { api, downloadUrl, mediaUrl } from "@/lib/api";
import { DISAPPEARING, fileSize, lastSeen, listTime } from "@/lib/format";
import { makeAvatar, pickFiles } from "@/lib/media";
import {
  addMembers, clearChat, deleteChat, openChatWith, removeMember, setAdmin, setBlocked, setGroupAvatar, updateChat,
} from "@/state/engine";
import { attempt, chatAvatar, chatTitle, otherId, useMe, useStore } from "@/state/store";
import { Row, Switch } from "./PanelHeader";
import PeoplePicker from "./PeoplePicker";
import { cn } from "@/lib/utils";

const TABS = [["media", "Media"], ["docs", "Docs"], ["links", "Links"]];

function SharedMedia({ chat }) {
  const [tab, setTab] = useState("media");
  const [found, setFound] = useState({});
  const [viewing, setViewing] = useState(null);
  const latest = chat.lastMessage?._id;
  useEffect(() => {
    let cancelled = false;
    api("GET", `/message/${chat._id}/media?kind=${tab}`)
      .then((list) => !cancelled && setFound((f) => ({ ...f, [tab]: list })))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [chat._id, tab, latest]);
  const list = found[tab];

  return (
    <section className="border-t-8 border-app">
      <div className="flex" role="tablist">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={cn("flex-1 py-3 text-sm border-b-2", tab === key ? "border-brand text-brand" : "border-transparent text-dim")}>{label}</button>
        ))}
      </div>
      {list?.length === 0 && <p className="py-6 text-center text-sm text-dim">Nothing shared yet</p>}
      {tab === "media" && (
        <div className="grid grid-cols-3 gap-1 p-1">
          {list?.map((m) => (
            <button key={m._id} type="button" aria-label={`Open ${m.type}`} onClick={() => setViewing(m._id)} className="aspect-square overflow-hidden bg-field">
              {m.type === "image" ? <img src={mediaUrl(m.file.url)} alt="" loading="lazy" className="w-full h-full object-cover" /> : <video src={`${mediaUrl(m.file.url)}#t=0.1`} preload="metadata" muted className="w-full h-full object-cover" />}
            </button>
          ))}
        </div>
      )}
      {tab === "docs" && list?.map((m) => (
        <a key={m._id} href={downloadUrl(m.file)} download={m.file.name} className="flex items-center gap-3 px-5 py-2.5 hover:bg-bar">
          <FileText className="w-6 h-6 text-brand shrink-0" />
          <span className="flex-1 min-w-0"><span className="block text-sm truncate">{m.file.name}</span><span className="text-xs text-dim">{fileSize(m.file.size)} · {listTime(m.createdAt)}</span></span>
        </a>
      ))}
      {tab === "links" && list?.map((m) => <div key={m._id} className="px-5 py-2.5 border-b border-line"><RichText text={m.content} /></div>)}
      {viewing && <MediaViewer items={found.media} startId={viewing} onClose={() => setViewing(null)} />}
    </section>
  );
}

function EditableText({ value, label, max, canEdit, multiline, onSave, className }) {
  const [draft, setDraft] = useState(null);
  if (draft === null) {
    return (
      <div className="flex items-start justify-center gap-1">
        <p className={cn("wrap-anywhere whitespace-pre-wrap", className)}>{value || <span className="text-dim">Add {label.toLowerCase()}</span>}</p>
        {canEdit && <IconButton icon={Pencil} label={`Edit ${label.toLowerCase()}`} onClick={() => setDraft(value)} className="p-1" iconClass="w-4 h-4" />}
      </div>
    );
  }
  const Tag = multiline ? "textarea" : "input";
  return (
    <form
      className="w-full space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await attempt(onSave(draft.trim()))) setDraft(null);
      }}
    >
      <Tag autoFocus aria-label={label} value={draft} maxLength={max} rows={multiline ? 3 : undefined} onChange={(e) => setDraft(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-field outline-none text-sm resize-none" />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
        <Button type="submit">Save</Button>
      </div>
    </form>
  );
}

function AddMembers({ chat, onClose }) {
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title="Add members"
      onClose={onClose}
      footer={
        <Button disabled={!picked.length || busy} onClick={async () => {
          setBusy(true);
          const ok = await attempt(addMembers(chat._id, picked));
          setBusy(false);
          if (ok) onClose();
        }}>Add</Button>
      }
    >
      <div className="h-[50dvh] flex flex-col"><PeoplePicker picked={picked} onChange={setPicked} exclude={chat.participants} /></div>
    </Modal>
  );
}

function Members({ chat, isAdmin }) {
  const users = useStore((s) => s.users);
  const me = useMe();
  const [adding, setAdding] = useState(false);
  const list = [...chat.participants].sort((a, b) => {
    const rank = (id) => (id === me._id ? 0 : chat.admins.includes(id) ? 1 : 2);
    return rank(a) - rank(b) || (users[a]?.displayName || "").localeCompare(users[b]?.displayName || "");
  });
  return (
    <section className="border-t-8 border-app py-2">
      <h3 className="px-5 py-2 text-sm text-dim">{list.length} member{list.length > 1 && "s"}</h3>
      {isAdmin && <Row avatar={<span className="w-10 h-10 rounded-full bg-brand text-on-brand grid place-items-center"><UserPlus className="w-5 h-5" /></span>} title="Add members" onClick={() => setAdding(true)} />}
      {list.map((id) => {
        const user = users[id];
        const name = user?.displayName || "Someone";
        const admin = chat.admins.includes(id);
        const row = (
          <button type="button" disabled={id === me._id} className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-bar">
            <Avatar src={user?.avatar} name={name} size={40} online={id !== me._id && user?.isActive} />
            <span className="flex-1 min-w-0"><span className="block truncate text-[15px]">{id === me._id ? "You" : name}</span><span className="block text-xs text-dim truncate">{user?.bio}</span></span>
            {admin && <span className="text-xs text-brand shrink-0">Admin</span>}
            {id !== me._id && <ChevronDown className="w-4 h-4 text-dim shrink-0" />}
          </button>
        );
        if (id === me._id) return <div key={id}>{row}</div>;
        return (
          <Menu
            key={id}
            trigger={row}
            items={[
              { label: `Message ${name}`, onSelect: () => attempt(openChatWith(id)) },
              isAdmin && { label: admin ? "Dismiss as admin" : "Make group admin", onSelect: () => attempt(setAdmin(chat._id, id, !admin)) },
              isAdmin && { label: `Remove ${name}`, danger: true, onSelect: () => confirm({ title: `Remove ${name}?`, actions: [{ label: "Remove", danger: true, run: () => removeMember(chat._id, id) }] }) },
            ]}
          />
        );
      })}
      {adding && <AddMembers chat={chat} onClose={() => setAdding(false)} />}
    </section>
  );
}

const action = "w-full flex items-center gap-3 px-5 py-3 text-sm text-danger hover:bg-bar text-left";

export default function InfoPanel({ chat, onClose }) {
  const users = useStore((s) => s.users);
  const me = useMe();
  const peerId = otherId(chat, me._id);
  const peer = users[peerId];
  const isSelf = peerId === me._id;
  const isAdmin = chat.admins.includes(me._id);
  const canEdit = chat.isGroup && (isAdmin || !chat.onlyAdminsEdit);
  const blocked = me.blocked.includes(peerId);
  const title = chatTitle(chat, users, me);

  const changePhoto = async () => {
    const [file] = await pickFiles({ accept: "image/*" });
    if (file) await attempt(makeAvatar(file).then((blob) => setGroupAvatar(chat._id, blob)));
  };

  return (
    <aside aria-label="Chat details" className="absolute inset-0 z-30 lg:static lg:w-[360px] shrink-0 bg-panel border-l border-line flex flex-col">
      <header className="h-[60px] px-3 flex items-center gap-2 bg-bar shrink-0">
        <IconButton icon={X} label="Close details" onClick={onClose} />
        <h2>{chat.isGroup ? "Group info" : "Contact info"}</h2>
      </header>
      <div className="flex-1 overflow-y-auto scroll-slim">
        <div className="flex flex-col items-center gap-1 px-5 py-6 text-center">
          <div className="relative mb-3">
            <Avatar src={chatAvatar(chat, users, me)} name={title} size={160} group={chat.isGroup} />
            {canEdit && <button type="button" onClick={changePhoto} aria-label="Change group photo" className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-brand text-on-brand grid place-items-center"><Camera className="w-5 h-5" /></button>}
          </div>
          {chat.isGroup ? (
            <>
              <EditableText key={`n${chat.name}`} label="Group name" value={chat.name} max={100} canEdit={canEdit} className="text-xl" onSave={(name) => updateChat(chat._id, { name })} />
              <EditableText key={`d${chat.description}`} label="Description" value={chat.description} max={2048} multiline canEdit={canEdit} className="text-sm text-dim" onSave={(description) => updateChat(chat._id, { description })} />
            </>
          ) : (
            <>
              <h3 className="text-xl wrap-anywhere">{title}</h3>
              <p className="text-sm text-dim">@{peer?.userName}</p>
              {!isSelf && <p className="text-sm text-dim">{lastSeen(peer)}</p>}
              {peer?.bio && <p className="mt-3 text-sm wrap-anywhere">{peer.bio}</p>}
            </>
          )}
        </div>

        <section className="border-t-8 border-app py-2">
          <label className="flex items-center gap-4 px-5 py-3 text-sm">
            <span className="flex-1">Disappearing messages<span className="block text-xs text-dim">Applies to new messages, for everyone here</span></span>
            <select value={chat.disappearing} disabled={chat.isGroup && !canEdit} onChange={(e) => attempt(updateChat(chat._id, { disappearing: Number(e.target.value) }))} className="bg-field rounded-md px-2 py-1.5 outline-none">
              {DISAPPEARING.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
          </label>
          {chat.isGroup && isAdmin && (
            <>
              <Switch label="Only admins can send messages" checked={chat.onlyAdminsSend} onChange={(on) => attempt(updateChat(chat._id, { onlyAdminsSend: on }))} />
              <Switch label="Only admins can edit group info" checked={chat.onlyAdminsEdit} onChange={(on) => attempt(updateChat(chat._id, { onlyAdminsEdit: on }))} />
            </>
          )}
        </section>

        <SharedMedia key={chat._id} chat={chat} />
        {chat.isGroup && <Members chat={chat} isAdmin={isAdmin} />}

        <section className="border-t-8 border-app py-2">
          <button type="button" className={action} onClick={() => confirm({ title: "Clear this chat?", body: "Messages are removed for you only.", actions: [{ label: "Clear chat", danger: true, run: () => clearChat(chat._id) }] })}><Trash2 className="w-5 h-5" />Clear chat</button>
          {!chat.isGroup && !isSelf && (
            <button type="button" className={action} onClick={() => (blocked ? attempt(setBlocked(peerId, false)) : confirm({ title: `Block ${title}?`, body: "They won't be able to message or call you.", actions: [{ label: "Block", danger: true, run: () => setBlocked(peerId, true) }] }))}><Ban className="w-5 h-5" />{blocked ? "Unblock" : "Block"} {title}</button>
          )}
          {chat.isGroup ? (
            <button type="button" className={action} onClick={() => confirm({ title: `Leave ${title}?`, actions: [{ label: "Leave group", danger: true, run: () => removeMember(chat._id, me._id) }] })}><LogOut className="w-5 h-5" />Leave group</button>
          ) : (
            <button type="button" className={action} onClick={() => confirm({ title: "Delete this chat?", body: "It is removed from your list only.", actions: [{ label: "Delete chat", danger: true, run: () => deleteChat(chat._id) }] })}><Trash2 className="w-5 h-5" />Delete chat</button>
          )}
        </section>
      </div>
    </aside>
  );
}
