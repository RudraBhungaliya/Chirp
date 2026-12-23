import { useEffect, useState } from "react";
import { X } from "lucide-react";
import IconButton from "@/components/common/IconButton";
import SearchField from "@/components/common/SearchField";
import { api } from "@/lib/api";
import { listTime, preview } from "@/lib/format";
import { nameOf, setState, useMe } from "@/state/store";
import { Row } from "./PanelHeader";

export default function SearchPanel({ chat, onClose }) {
  const me = useMe();
  const [query, setQuery] = useState("");
  const [result, setResult] = useState({ q: "", list: [] });
  const q = query.trim();
  useEffect(() => {
    if (!q) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const list = await api("GET", `/message/${chat._id}/search?q=${encodeURIComponent(q)}`).catch(() => []);
      if (!cancelled) setResult({ q, list });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, chat._id]);
  const list = q && result.q === q ? result.list : [];

  return (
    <aside aria-label="Search in chat" className="absolute inset-0 z-30 lg:static lg:w-[360px] shrink-0 bg-panel border-l border-line flex flex-col">
      <header className="h-[60px] px-3 flex items-center gap-2 bg-bar shrink-0">
        <IconButton icon={X} label="Close search" onClick={onClose} />
        <h2>Search messages</h2>
      </header>
      <div className="p-3"><SearchField value={query} onChange={setQuery} placeholder="Search in this chat" autoFocus /></div>
      <div className="flex-1 overflow-y-auto scroll-slim">
        {list.map((m) => (
          <Row
            key={m._id}
            title={<span className="text-sm">{preview(m, { nameOf, meId: me._id })}</span>}
            subtitle={`${nameOf(m.sender)} · ${listTime(m.createdAt)}`}
            onClick={() => {
              setState({ jumpTo: { chatId: chat._id, messageId: m._id } });
              if (!window.matchMedia("(min-width: 1024px)").matches) onClose();
            }}
          />
        ))}
        {q && result.q === q && !list.length && <p className="py-8 text-center text-sm text-dim">No messages found</p>}
      </div>
    </aside>
  );
}
