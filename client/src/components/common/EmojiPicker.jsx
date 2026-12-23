import { useState } from "react";
import { EMOJI } from "@/lib/emoji";
import SearchField from "./SearchField";

const RECENT_KEY = "chirp_recent_emoji";
const readRecent = () => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY)) || [];
  } catch {
    return [];
  }
};

export default function EmojiPicker({ onPick }) {
  const [query, setQuery] = useState("");
  const [recent] = useState(readRecent);

  const pick = (emoji) => {
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify([emoji, ...readRecent().filter((e) => e !== emoji)].slice(0, 24)));
    } catch {
      // Recents are a convenience only
    }
    onPick(emoji);
  };

  const q = query.trim().toLowerCase();
  const groups = EMOJI.map(([name, entries]) => [
    name,
    entries.filter(([, words]) => !q || words.includes(q) || name.toLowerCase().includes(q)).map(([e]) => e),
  ]).filter(([, list]) => list.length);
  const shown = !q && recent.length ? [["Recent", recent], ...groups] : groups;

  return (
    <div className="flex flex-col w-[320px] max-w-[calc(100vw-24px)] h-[300px]">
      <div className="p-2">
        <SearchField value={query} onChange={setQuery} placeholder="Search emoji" />
      </div>
      <div className="flex-1 overflow-y-auto scroll-slim px-2 pb-2">
        {shown.map(([name, list]) => (
          <section key={name}>
            <h3 className="text-xs text-dim px-1 py-1.5">{name}</h3>
            <div className="grid grid-cols-8">
              {list.map((emoji) => (
                <button key={emoji} type="button" onClick={() => pick(emoji)} className="h-9 text-2xl leading-none rounded hover:bg-field">
                  {emoji}
                </button>
              ))}
            </div>
          </section>
        ))}
        {!shown.length && <p className="text-sm text-dim text-center py-8">No emoji found</p>}
      </div>
    </div>
  );
}
