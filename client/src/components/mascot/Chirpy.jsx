import { useEffect, useRef, useState } from "react";
import { EyeOff, Send, Volume2, VolumeX, X } from "lucide-react";
import ChirpyBird from "./ChirpyBird";
import { playChirp } from "./chirpSound";
import { askChirpy, HELP_TOPICS } from "./helpTopics";
import { getPrefs } from "@/state/preferences";

const SIZE = 64;
const MARGIN = 12;
const DRAG_THRESHOLD = 5;
const SLEEP_AFTER_MS = 60_000;
const STORAGE_KEY = "chirpy";

const load = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
};

const clamp = ({ left, bottom }) => ({
  left: Math.max(MARGIN, Math.min(left, window.innerWidth - SIZE - MARGIN)),
  bottom: Math.max(MARGIN, Math.min(bottom, window.innerHeight - SIZE - MARGIN)),
});

// Perches at the bottom of the chat list, where it never covers a message.
// The edges match the navigation and list widths in App.jsx.
const perch = () => {
  const width = window.innerWidth;
  if (width < 768) return { left: width - SIZE - 16, bottom: 76 };
  return { left: (width < 1024 ? 404 : 444) - SIZE - 16, bottom: 16 };
};

const greeting = (name) => ({
  from: "chirpy",
  text: `Chirp chirp! ${name ? `Hi ${name}, ` : ""}I'm Chirpy. Need a wing?`,
  suggest: true,
});

export default function Chirpy({ name, onHide, className }) {
  const [saved] = useState(load);
  const [position, setPosition] = useState(() =>
    clamp(saved.left === undefined ? perch() : saved)
  );
  const [moved, setMoved] = useState(saved.left !== undefined);
  const [muted, setMuted] = useState(Boolean(saved.muted));
  const [open, setOpen] = useState(false);
  const [asleep, setAsleep] = useState(false);
  const [chirping, setChirping] = useState(false);
  const [log, setLog] = useState([]);
  const [draft, setDraft] = useState("");

  const drag = useRef(null);
  const chirpTimer = useRef(null);
  const endRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...(moved && position), muted }));
    } catch {
      // Private browsing: Chirpy just forgets where it was
    }
  }, [position, moved, muted]);

  useEffect(() => {
    const onResize = () => setPosition(clamp);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      clearTimeout(chirpTimer.current);
    };
  }, []);

  useEffect(() => {
    if (open || asleep) return;
    const timer = setTimeout(() => setAsleep(true), SLEEP_AFTER_MS);
    return () => clearTimeout(timer);
  }, [open, asleep]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [log, open]);

  const chirp = () => {
    setAsleep(false);
    setChirping(true);
    clearTimeout(chirpTimer.current);
    chirpTimer.current = setTimeout(() => setChirping(false), 800);
    if (!muted && getPrefs().sounds) playChirp();
  };

  const toggle = () => {
    chirp();
    if (!open && !log.length) setLog([greeting(name)]);
    setOpen(!open);
  };

  const ask = (question) => {
    const text = question.trim();
    if (!text) return;
    chirp();
    setLog((prev) => [...prev, { from: "you", text }, { from: "chirpy", ...askChirpy(text) }]);
    setDraft("");
  };

  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, from: position, moved: false };
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    d.moved = true;
    setMoved(true);
    setPosition(clamp({ left: d.from.left + dx, bottom: d.from.bottom - dy }));
  };
  const onClick = () => {
    const wasDrag = drag.current?.moved;
    drag.current = null;
    if (!wasDrag) toggle();
  };

  const panel = {
    left: Math.max(MARGIN, Math.min(position.left, window.innerWidth - 320 - MARGIN)),
    bottom: Math.max(MARGIN, Math.min(position.bottom + SIZE + 10, window.innerHeight - 420 - MARGIN)),
  };
  const iconButton = "p-1.5 rounded-full text-dim hover:bg-field cursor-pointer";

  return (
    <div className={className}>
      {open && (
        <section
          role="dialog"
          aria-label="Chirpy help"
          style={panel}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          className="fixed z-40 w-80 max-w-[calc(100vw-24px)] h-[420px] max-h-[calc(100vh-24px)] flex flex-col rounded-xl overflow-hidden bg-panel border border-line shadow-2xl text-ink animate-in fade-in zoom-in-95 duration-150"
        >
          <header className="flex items-center gap-1 px-3 py-2 bg-bar">
            <div className="flex-1">
              <h2 className="text-sm font-medium">Chirpy</h2>
              <p className="text-xs text-dim">Your helper bird</p>
            </div>
            <button type="button" className={iconButton} onClick={() => setMuted(!muted)} aria-label={muted ? "Unmute Chirpy" : "Mute Chirpy"}>
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button type="button" className={iconButton} onClick={onHide} aria-label="Hide Chirpy" title="Hide Chirpy">
              <EyeOff className="w-4 h-4" />
            </button>
            <button type="button" className={iconButton} onClick={() => setOpen(false)} aria-label="Close help">
              <X className="w-4 h-4" />
            </button>
          </header>

          <div className="flex-1 overflow-y-auto p-3 space-y-2" aria-live="polite">
            {log.map((entry, i) => (
              <div key={i} className={`flex flex-col ${entry.from === "you" ? "items-end" : "items-start"}`}>
                <p className={`max-w-[85%] px-3 py-2 rounded-lg text-sm wrap-break-word ${entry.from === "you" ? "bg-mine" : "bg-bar"}`}>
                  {entry.text}
                </p>
                {entry.suggest && i === log.length - 1 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {HELP_TOPICS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => ask(t.question)}
                        className="px-2.5 py-1 text-xs rounded-full border border-brand/60 text-brand hover:bg-brand/15 cursor-pointer"
                      >
                        {t.question}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div ref={endRef} />
          </div>

          <form
            className="flex items-center gap-2 p-2 bg-bar"
            onSubmit={(e) => {
              e.preventDefault();
              ask(draft);
            }}
          >
            <input
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask Chirpy"
              aria-label="Ask Chirpy"
              maxLength={200}
              className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-field text-sm outline-none placeholder:text-dim"
            />
            <button type="submit" aria-label="Ask" className="p-2 text-brand cursor-pointer">
              <Send className="w-5 h-5" />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        aria-label={open ? "Close Chirpy help" : "Ask Chirpy for help"}
        aria-expanded={open}
        style={position}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerCancel={() => (drag.current = null)}
        onClick={onClick}
        className="fixed z-40 touch-none select-none cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-brand drop-shadow-lg"
      >
        <ChirpyBird chirping={chirping} asleep={asleep} size={SIZE} />
      </button>
    </div>
  );
}
