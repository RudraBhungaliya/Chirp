import { memo, useState } from "react";
import {
  Ban, ChevronDown, Copy, CornerUpLeft, Download, FileText, Forward, Info, Pencil, Phone, Play,
  RotateCw, SmilePlus, Star, Trash2, Video, X,
} from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import EmojiPicker from "@/components/common/EmojiPicker";
import { menuClass, MenuItems } from "@/components/common/Menu";
import RichText from "@/components/common/RichText";
import { downloadUrl, mediaUrl } from "@/lib/api";
import { QUICK_REACTIONS } from "@/lib/emoji";
import { duration, fileSize, preview, time } from "@/lib/format";
import { cancelSend, localPreview, react, retrySend, star } from "@/state/engine";
import { attempt, nameOf, toast, useMe, useStore, useUser } from "@/state/store";
import { cn } from "@/lib/utils";
import AudioPlayer from "./AudioPlayer";
import Quote from "./Quote";
import Ticks from "./Ticks";

const EDIT_WINDOW_MS = 15 * 60 * 1000;
const NAME_COLOURS = ["#e06c9f", "#d9822b", "#3a9fd6", "#3dab6b", "#9b72e8", "#d65a5a", "#2ba8a8", "#b58a1c"];
const colourOf = (id) => NAME_COLOURS[parseInt(id.slice(-4), 16) % NAME_COLOURS.length];

const Progress = ({ value, onCancel }) => (
  <button
    type="button"
    aria-label="Cancel upload"
    onClick={(e) => {
      e.stopPropagation();
      onCancel();
    }}
    className="absolute inset-0 m-auto w-14 h-14 rounded-full grid place-items-center text-white"
    style={{ background: `conic-gradient(#00a884 ${value * 360}deg, rgb(0 0 0 / .6) 0)` }}
  >
    <span className="w-11 h-11 rounded-full bg-black/70 grid place-items-center">
      <X className="w-5 h-5" />
    </span>
  </button>
);

function Media({ m, onOpen }) {
  const progress = useStore((s) => s.progress[m.clientId]);
  const src = localPreview(m) || mediaUrl(m.file.url);
  const uploading = m.status === "pending";
  const { file } = m;

  if (m.type === "image" || m.type === "video") {
    const ratio = file.width && file.height ? Math.min(Math.max(file.width / file.height, 0.6), 1.9) : 4 / 3;
    return (
      <div className="relative rounded-md overflow-hidden bg-black/20 w-[330px] max-w-full" style={{ aspectRatio: ratio }}>
        <button type="button" onClick={() => onOpen(m)} aria-label={`Open ${m.type}`} className="block w-full h-full">
          {m.type === "image" ? (
            <img src={src} alt={m.content || "Photo"} loading="lazy" className="w-full h-full object-cover" />
          ) : (
            <video src={`${src}#t=0.1`} preload="metadata" muted playsInline className="w-full h-full object-cover pointer-events-none" />
          )}
          {m.type === "video" && !uploading && (
            <>
              <span className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-black/55 grid place-items-center text-white">
                <Play className="w-6 h-6 fill-current ml-1" />
              </span>
              {file.duration && (
                <span className="absolute left-2 bottom-1.5 text-xs text-white drop-shadow">{duration(file.duration)}</span>
              )}
            </>
          )}
        </button>
        {uploading && <Progress value={progress || 0} onCancel={() => cancelSend(m)} />}
      </div>
    );
  }
  if (m.type === "audio") {
    return (
      <div className="flex items-center">
        <AudioPlayer src={src} file={file} />
      </div>
    );
  }
  const extension = file.name?.includes(".") ? file.name.split(".").pop().toUpperCase().slice(0, 5) : "FILE";
  const details = `${extension} · ${fileSize(file.size)}`;
  return (
    <div className="flex items-center gap-3 p-2.5 rounded-md bg-black/10 dark:bg-black/20 w-[300px] max-w-full">
      <FileText className="w-8 h-8 text-brand shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm truncate" title={file.name}>{file.name}</p>
        <p className="text-xs opacity-70">{uploading ? `${Math.round((progress || 0) * 100)}% of ${fileSize(file.size)}` : details}</p>
      </div>
      {uploading ? (
        <button type="button" aria-label="Cancel upload" onClick={() => cancelSend(m)} className="p-1.5"><X className="w-5 h-5" /></button>
      ) : (
        <a href={file.url ? downloadUrl(file) : src} download={file.name} aria-label={`Download ${file.name}`} className="p-1.5"><Download className="w-5 h-5" /></a>
      )}
    </div>
  );
}

function CallCard({ m, mine }) {
  const missed = !mine && m.call.outcome !== "completed";
  const Icon = m.call.kind === "video" ? Video : Phone;
  return (
    <div className="flex items-center gap-3 py-1 pr-4">
      <span className={cn("w-10 h-10 rounded-full grid place-items-center bg-black/15", missed && "text-danger")}>
        <Icon className="w-5 h-5" />
      </span>
      <p className="text-sm">{preview(m, { nameOf, meId: mine ? m.sender : null }).replace("📞 ", "")}</p>
    </div>
  );
}

function Reactions({ m, mine }) {
  const me = useMe();
  if (!m.reactions.length) return null;
  const kinds = [...new Set(m.reactions.map((r) => r.emoji))];
  const own = m.reactions.find((r) => r.user === me._id);
  return (
    <button
      type="button"
      title={m.reactions.map((r) => `${r.emoji} ${nameOf(r.user)}`).join("\n")}
      aria-label={own ? "Remove your reaction" : "Reactions"}
      onClick={() => own && attempt(react(m, ""))}
      className={cn("relative z-1 -mt-1.5 px-1.5 py-0.5 rounded-full bg-raised border border-line text-ink text-[13px] shadow-sm", mine ? "self-end mr-2" : "self-start ml-2")}
    >
      {kinds.slice(0, 4).join("")}
      {m.reactions.length > 1 && <span className="text-xs text-dim ml-1">{m.reactions.length}</span>}
    </button>
  );
}

function MessageBubble({ m, chat, first, actions }) {
  const me = useMe();
  const sender = useUser(m.sender);
  const [menu, setMenu] = useState(false);
  const [picking, setPicking] = useState(false);
  const mine = m.sender === me._id;
  const local = m.status === "pending" || m.status === "failed";
  const media = !m.deleted && m.file;
  const visual = media && ["image", "video"].includes(m.type);

  if (m.system) {
    return (
      <div className="flex justify-center py-1">
        <p className="px-3 py-1.5 rounded-lg bg-raised text-dim text-xs text-center shadow-sm max-w-[85%]">
          {preview(m, { nameOf, meId: me._id })}
        </p>
      </div>
    );
  }

  const plain = !m.deleted && !m.call;
  const items = local
    ? [
        m.status === "failed" && { label: "Try again", icon: RotateCw, onSelect: () => retrySend(m) },
        { label: "Discard", icon: Trash2, danger: true, onSelect: () => cancelSend(m) },
      ]
    : [
        plain && actions.canSend && { label: "Reply", icon: CornerUpLeft, onSelect: () => actions.reply(m) },
        plain && m.content && {
          label: "Copy",
          icon: Copy,
          onSelect: () => navigator.clipboard?.writeText(m.content).then(() => toast("Copied"), () => toast("Couldn't copy", "error")),
        },
        plain && { label: "Forward", icon: Forward, onSelect: () => actions.forward(m) },
        plain && { label: m.starred ? "Unstar" : "Star", icon: Star, onSelect: () => attempt(star(m, !m.starred)) },
        plain && mine && !m.file?.voice && { label: "Edit", icon: Pencil, onSelect: () => actions.edit(m), limited: true },
        plain && mine && { label: "Message info", icon: Info, onSelect: () => actions.info(m) },
        { label: "Delete", icon: Trash2, danger: true, onSelect: () => actions.remove(m) },
      ];

  const openMenu = (open) => {
    setMenu(open);
    if (!open) setPicking(false);
  };
  const pick = (emoji) => {
    const own = m.reactions.find((r) => r.user === me._id);
    openMenu(false);
    attempt(react(m, own?.emoji === emoji ? "" : emoji));
  };

  return (
    <div className={cn("flex flex-col px-3 md:px-[6%]", first ? "mt-2.5" : "mt-0.5")} data-message={m._id}>
      <div className={cn("group/msg flex gap-2 max-w-[88%] md:max-w-[70%]", mine ? "self-end" : "self-start")}>
        {chat.isGroup && !mine && (
          <span className="w-7 shrink-0">
            {first && <img src={mediaUrl(sender?.avatar) || "/default-avatar.jpeg"} alt="" referrerPolicy="no-referrer" className="w-7 h-7 rounded-full object-cover" />}
          </span>
        )}
        <div className="flex flex-col min-w-0">
          <div
            onContextMenu={(e) => {
              if (e.target.closest("a, input")) return;
              e.preventDefault();
              openMenu(true);
            }}
            onDoubleClick={() => plain && !local && actions.canSend && actions.reply(m)}
            className={cn(
              "relative rounded-lg shadow-sm text-ink min-w-[90px]",
              visual ? "p-1" : "px-2.5 py-1.5",
              mine ? "bg-mine" : "bg-theirs",
              first && (mine ? "rounded-tr-none" : "rounded-tl-none")
            )}
          >
            {chat.isGroup && !mine && first && (
              <button type="button" onClick={() => actions.openPerson(m.sender)} className={cn("block text-[13px] font-medium", visual && "px-1.5 pb-1")} style={{ color: colourOf(m.sender) }}>
                {sender?.displayName || "Someone"}
              </button>
            )}
            {m.forwarded && !m.deleted && (
              <p className="flex items-center gap-1 text-xs italic opacity-65 mb-0.5"><Forward className="w-3.5 h-3.5" /> Forwarded</p>
            )}
            {m.replyTo && (
              <Quote quote={m.replyTo} className="mb-1.5" onClick={m.replyTo.messageId ? () => actions.jump(m.replyTo.messageId) : undefined} />
            )}
            {media && <Media m={m} onOpen={actions.openMedia} />}
            {m.call && <CallCard m={m} mine={mine} />}
            {m.deleted ? (
              <p className="flex items-center gap-1.5 text-sm italic opacity-65"><Ban className="w-4 h-4" />{preview(m, { nameOf, meId: me._id })}</p>
            ) : (
              m.content && <div className={cn(visual && "px-1.5 pt-1.5")}><RichText text={m.content} /></div>
            )}
            <div className={cn("flex items-center justify-end gap-1 text-[11px] opacity-75 leading-none mt-1", visual && "px-1.5 pb-1")}>
              {m.starred && <Star className="w-3 h-3 fill-current" aria-label="Starred" />}
              {m.editedAt && !m.deleted && <span>Edited</span>}
              <span>{time(m.createdAt)}</span>
              {mine && !m.deleted && !m.call && <Ticks status={m.status} group={chat.isGroup} />}
            </div>

            <DropdownMenu open={menu} onOpenChange={openMenu}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Message options"
                  className={cn(
                    "absolute top-1 right-1 rounded-full p-0.5 bg-raised text-dim shadow opacity-0 group-hover/msg:opacity-100 focus-visible:opacity-100 transition-opacity",
                    menu && "opacity-100"
                  )}
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align={mine ? "end" : "start"} className={menuClass} collisionPadding={8}>
                {picking ? (
                  <div onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}><EmojiPicker onPick={pick} /></div>
                ) : (
                  <>
                    {!m.deleted && !local && (
                      <div className="flex items-center px-1 pb-1 mb-1 border-b border-line">
                        {QUICK_REACTIONS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            aria-label={`React ${emoji}`}
                            onClick={() => pick(emoji)}
                            className={cn("w-9 h-9 text-xl rounded-full hover:bg-field", m.reactions.some((r) => r.user === me._id && r.emoji === emoji) && "bg-field")}
                          >
                            {emoji}
                          </button>
                        ))}
                        <button type="button" aria-label="More reactions" onClick={() => setPicking(true)} className="w-9 h-9 grid place-items-center text-dim rounded-full hover:bg-field">
                          <SmilePlus className="w-5 h-5" />
                        </button>
                      </div>
                    )}
                    {/* The menu mounts when opened, so the edit window is checked at that moment */}
                    <MenuItems items={items.filter((i) => i && !(i.limited && isTooOldToEdit(m)))} />
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {m.status === "failed" && (
            <button type="button" onClick={() => retrySend(m)} className="self-end text-xs text-danger mt-1">Not sent. Tap to try again</button>
          )}
          <Reactions m={m} mine={mine} />
        </div>
      </div>
    </div>
  );
}

const isTooOldToEdit = (m) => Date.now() - new Date(m.createdAt) > EDIT_WINDOW_MS;

export default memo(MessageBubble);
