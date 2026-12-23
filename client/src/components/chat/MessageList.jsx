import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { dayLabel } from "@/lib/format";
import { ensureMessage, loadOlder } from "@/state/engine";
import { attempt, setState, toast, useMe, useStore } from "@/state/store";
import MessageBubble from "./MessageBubble";

const NEAR_BOTTOM = 120;
const LOAD_AT = 400;
const GROUP_GAP_MS = 5 * 60 * 1000;
const NONE = [];

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

// Mounted once per open chat (keyed by chat id)
export default function MessageList({ chat, firstUnreadCount, actions }) {
  const me = useMe();
  const entry = useStore((s) => s.messages[chat._id]);
  const outbox = useStore((s) => s.outbox);
  const jumpTo = useStore((s) => s.jumpTo);
  const [away, setAway] = useState(false);
  const [missed, setMissed] = useState(0);
  const [loading, setLoading] = useState(false);

  const scroller = useRef(null);
  const content = useRef(null);
  const stick = useRef(true); // following the newest message
  const anchor = useRef(null); // distance from the bottom, kept while prepending
  const lastId = useRef(null);

  const list = entry?.list || NONE;
  const items = useMemo(() => {
    const queued = outbox.filter((o) => o.chatId === chat._id && !list.some((m) => m.clientId === o.clientId));
    return queued.length ? [...list, ...queued] : list;
  }, [list, outbox, chat._id]);

  // Where the "unread" divider goes, decided once, when the messages first load
  const [dividerId, setDividerId] = useState(undefined);
  if (dividerId === undefined && entry) {
    const theirs = list.filter((m) => m.sender !== me._id && !m.system);
    setDividerId(firstUnreadCount ? theirs.at(-firstUnreadCount)?._id || null : null);
  }

  const toBottom = useCallback((behavior = "auto") => {
    stick.current = true;
    setMissed(0);
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior });
  }, []);

  useLayoutEffect(() => {
    const el = scroller.current;
    const newest = items.at(-1);
    if (anchor.current !== null) {
      el.scrollTop = el.scrollHeight - anchor.current;
      anchor.current = null;
    } else if (newest && newest._id !== lastId.current) {
      const own = newest.sender === me._id;
      const opening = lastId.current === null;
      if (opening && dividerId) {
        el.querySelector("[data-divider]")?.scrollIntoView({ block: "center" });
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM;
      } else if (opening || own || stick.current) toBottom();
      else setMissed((n) => n + 1);
    }
    if (newest) lastId.current = newest._id;
  }, [items, me._id, toBottom, dividerId]);

  // Late-loading content (or a resized composer) must not push the newest message away
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (stick.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
    });
    observer.observe(content.current);
    observer.observe(scroller.current);
    return () => observer.disconnect();
  }, []);

  const hasMore = entry?.hasMore;
  const older = useCallback(async () => {
    if (loading || !hasMore) return;
    const el = scroller.current;
    setLoading(true);
    anchor.current = el.scrollHeight - el.scrollTop;
    await attempt(loadOlder(chat._id));
    anchor.current = null;
    setLoading(false);
  }, [chat._id, hasMore, loading]);

  const onScroll = () => {
    const el = scroller.current;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    stick.current = distance < NEAR_BOTTOM;
    if (anchor.current !== null) anchor.current = el.scrollHeight - el.scrollTop;
    setAway(!stick.current);
    if (stick.current && missed) setMissed(0);
    if (el.scrollTop < LOAD_AT) older();
  };

  // Jump to a quoted, starred or searched message, loading history if necessary
  const target = jumpTo?.chatId === chat._id ? jumpTo.messageId : null;
  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    (async () => {
      try {
        await ensureMessage(chat._id, target);
      } catch {
        toast("That message is no longer available");
      }
      if (cancelled) return;
      requestAnimationFrame(() => {
        const el = scroller.current?.querySelector(`[data-message="${target}"]`);
        if (el) {
          stick.current = false;
          el.scrollIntoView({ block: "center" });
          el.classList.remove("flash");
          void el.offsetWidth; // restarts the animation when jumping to it again
          el.classList.add("flash");
          setState({ jumpTo: null });
        }
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [target, chat._id, entry]);

  return (
    <div className="relative flex-1 min-h-0">
      <div ref={scroller} onScroll={onScroll} className="h-full overflow-y-auto scroll-slim" style={{ overflowAnchor: "none" }}>
        <div ref={content} className="min-h-full flex flex-col justify-end py-3" role="log" aria-label="Messages">
          {(loading || !entry) && <Loader2 className="w-6 h-6 mx-auto my-3 animate-spin text-dim" aria-label="Loading messages" />}
          {entry && !items.length && (
            <p className="self-center my-auto px-4 py-2 rounded-lg bg-raised text-dim text-sm shadow-sm">No messages yet. Say hello!</p>
          )}
          {items.map((m, i) => {
            const previous = items[i - 1];
            const newDay = !previous || !sameDay(previous.createdAt, m.createdAt);
            const first =
              newDay || previous.system || previous.sender !== m.sender || m._id === dividerId ||
              new Date(m.createdAt) - new Date(previous.createdAt) > GROUP_GAP_MS;
            return (
              <div key={m.clientId || m._id}>
                {newDay && (
                  <div className="flex justify-center py-2">
                    <span className="px-3 py-1.5 rounded-lg bg-raised text-dim text-xs shadow-sm">{dayLabel(m.createdAt)}</span>
                  </div>
                )}
                {m._id === dividerId && (
                  <div data-divider className="my-2 py-1.5 bg-black/10 dark:bg-white/5 text-center">
                    <span className="px-3 py-1 rounded-full bg-raised text-xs">
                      {firstUnreadCount} unread message{firstUnreadCount > 1 && "s"}
                    </span>
                  </div>
                )}
                <MessageBubble m={m} chat={chat} first={first} actions={actions} />
              </div>
            );
          })}
        </div>
      </div>
      {away && (
        <button
          type="button"
          aria-label="Scroll to newest message"
          onClick={() => toBottom("smooth")}
          className="absolute right-4 bottom-4 w-10 h-10 rounded-full bg-raised text-dim shadow-lg border border-line grid place-items-center"
        >
          <ChevronDown className="w-6 h-6" />
          {missed > 0 && (
            <span className="absolute -top-2 min-w-5 h-5 px-1 rounded-full bg-brand text-on-brand text-xs grid place-items-center">{missed}</span>
          )}
        </button>
      )}
    </div>
  );
}
