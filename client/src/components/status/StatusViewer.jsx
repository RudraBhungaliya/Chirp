import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, Eye, Pause, Play, Send, Trash2, X } from "lucide-react";
import Avatar from "@/components/common/Avatar";
import IconButton from "@/components/common/IconButton";
import { mediaUrl } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { deleteStatus, replyToStatus, viewStatus } from "@/state/engine";
import { attempt, toast, useMe, useStore } from "@/state/store";

const SHOW_MS = 6000;
const light = "text-white/80 hover:text-white hover:bg-white/15";

export default function StatusViewer({ userId, onClose }) {
  const all = useStore((s) => s.statuses);
  const users = useStore((s) => s.users);
  const me = useMe();
  const items = all.filter((s) => s.user === userId);
  const [index, setIndex] = useState(() => Math.max(0, items.findIndex((s) => !s.viewed)));
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reply, setReply] = useState("");
  const [showViewers, setShowViewers] = useState(false);
  const video = useRef(null);
  const elapsed = useRef(0);
  const mine = userId === me._id;
  const at = Math.min(index, items.length - 1);
  const status = items[at];
  const id = status?._id;
  const stopped = paused || Boolean(reply) || showViewers;

  const go = (next) => {
    elapsed.current = 0;
    setProgress(0);
    setShowViewers(false);
    if (next >= items.length) return onClose();
    setIndex(Math.max(0, next));
  };
  const advance = useRef(null);
  useEffect(() => {
    advance.current = () => go(at + 1);
  });

  useEffect(() => {
    if (!status) onClose(); // deleted or expired while open
    else viewStatus(status);
  }, [status, onClose]);

  useEffect(() => {
    if (!id) return;
    if (video.current) {
      if (stopped) video.current.pause();
      else video.current.play().catch(() => {});
    }
    if (stopped) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const el = video.current;
      if (el) {
        if (el.duration) setProgress(el.currentTime / el.duration);
      } else {
        elapsed.current += now - last;
        setProgress(Math.min(1, elapsed.current / SHOW_MS));
        if (elapsed.current >= SHOW_MS) advance.current();
      }
      last = now;
    }, 50);
    return () => clearInterval(timer);
  }, [id, stopped]);

  if (!status) return null;
  const person = users[userId];

  const sendReply = async (e) => {
    e.preventDefault();
    if (!reply.trim()) return;
    if (await attempt(replyToStatus(status, reply.trim()))) {
      setReply("");
      toast("Reply sent");
    }
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          onKeyDown={(e) => {
            if (e.target.tagName === "INPUT") return;
            if (e.key === "ArrowRight") go(at + 1);
            if (e.key === "ArrowLeft") go(at - 1);
          }}
          className="fixed inset-0 z-50 flex flex-col text-white outline-none"
          style={{ background: status.type === "text" ? status.background : "#000" }}
        >
          <div className="flex gap-1 px-3 pt-3">
            {items.map((s, i) => (
              <span key={s._id} className="flex-1 h-[3px] rounded-full bg-white/30 overflow-hidden">
                <span className="block h-full bg-white" style={{ width: `${(i < at ? 1 : i === at ? progress : 0) * 100}%` }} />
              </span>
            ))}
          </div>
          <header className="flex items-center gap-3 px-4 py-2">
            <Avatar src={person?.avatar} size={40} />
            <div className="flex-1 min-w-0">
              <Dialog.Title className="truncate">{mine ? "My status" : person?.displayName}</Dialog.Title>
              <p className="text-xs text-white/70">{dateTime(status.createdAt)}</p>
            </div>
            <IconButton icon={paused ? Play : Pause} label={paused ? "Play" : "Pause"} onClick={() => setPaused(!paused)} className={light} />
            {mine && <IconButton icon={Trash2} label="Delete status" onClick={() => attempt(deleteStatus(status))} className={light} />}
            <IconButton icon={X} label="Close" onClick={onClose} className={light} />
          </header>

          <div className="relative flex-1 min-h-0 flex items-center justify-center">
            {status.type === "text" && <p className="px-14 text-center text-3xl whitespace-pre-wrap wrap-anywhere max-w-3xl max-h-full overflow-y-auto">{status.content}</p>}
            {status.type === "image" && <img src={mediaUrl(status.file.url)} alt={status.content || "Status photo"} className="max-w-full max-h-full object-contain" />}
            {status.type === "video" && <video key={id} ref={video} src={mediaUrl(status.file.url)} autoPlay playsInline onEnded={() => go(at + 1)} onError={() => toast("This video can't be played in your browser", "error")} className="max-w-full max-h-full" />}
            {at > 0 && <IconButton icon={ChevronLeft} label="Previous status" onClick={() => go(at - 1)} className={`absolute left-2 ${light}`} />}
            <IconButton icon={ChevronRight} label="Next status" onClick={() => go(at + 1)} className={`absolute right-2 ${light}`} />
          </div>
          {status.type !== "text" && status.content && <p className="px-6 py-3 text-center whitespace-pre-wrap wrap-anywhere">{status.content}</p>}

          <footer className="p-4 max-w-2xl w-full mx-auto">
            {mine ? (
              <div className="text-center">
                <button type="button" onClick={() => setShowViewers(!showViewers)} aria-expanded={showViewers} className="inline-flex items-center gap-2 text-sm px-4 py-2 rounded-full bg-white/15">
                  <Eye className="w-4 h-4" /> {status.viewers.length} view{status.viewers.length !== 1 && "s"}
                </button>
                {showViewers && (
                  <div className="mt-3 max-h-52 overflow-y-auto text-left rounded-xl bg-black/40 p-2">
                    {status.viewers.map((v) => (
                      <p key={v.user} className="flex items-center gap-3 p-2 text-sm"><Avatar src={users[v.user]?.avatar} size={32} /><span className="flex-1 truncate">{users[v.user]?.displayName || "Someone"}</span><span className="text-white/60 text-xs">{dateTime(v.at)}</span></p>
                    ))}
                    {!status.viewers.length && <p className="p-3 text-center text-sm text-white/70">Nobody has seen this yet</p>}
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={sendReply} className="flex gap-2">
                <input value={reply} onChange={(e) => setReply(e.target.value)} aria-label="Reply to status" placeholder="Reply" className="flex-1 min-w-0 h-11 px-4 rounded-full bg-white/15 outline-none placeholder:text-white/60" />
                {reply.trim() && <button type="submit" aria-label="Send reply" className="w-11 h-11 rounded-full bg-brand text-on-brand grid place-items-center"><Send className="w-5 h-5" /></button>}
              </form>
            )}
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
