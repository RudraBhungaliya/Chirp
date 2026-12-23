import { useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import Avatar from "@/components/common/Avatar";
import SearchField from "@/components/common/SearchField";
import { useMe, useStore } from "@/state/store";
import { Row } from "./PanelHeader";

const NONE = [];

// Searchable list of people. With `picked` it is multi-select, otherwise a click chooses.
export default function PeoplePicker({ picked, onChange, onPick, exclude = NONE, includeSelf = false, children }) {
  const users = useStore((s) => s.users);
  const me = useMe();
  const [query, setQuery] = useState("");
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.values(users)
      .filter((u) => !exclude.includes(u._id) && (includeSelf || u._id !== me._id))
      .filter((u) => `${u.displayName} ${u.userName}`.toLowerCase().includes(q))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [users, query, exclude, includeSelf, me._id]);
  const toggle = (id) => onChange(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="px-3 pb-2">
        <SearchField value={query} onChange={setQuery} placeholder="Search name or username" autoFocus />
        {picked?.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-2 max-h-24 overflow-y-auto">
            {picked.map((id) => (
              <button key={id} type="button" onClick={() => toggle(id)} aria-label={`Remove ${users[id]?.displayName}`} className="flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-full bg-field text-xs">
                <Avatar src={users[id]?.avatar} size={20} />{users[id]?.displayName}<X className="w-3 h-3" />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex-1 overflow-y-auto scroll-slim">
        {!query && children}
        {list.map((u) => (
          <Row
            key={u._id}
            avatar={<Avatar src={u.avatar} name={u.displayName} size={44} online={u.isActive} />}
            title={u._id === me._id ? `${u.displayName} (You)` : u.displayName}
            subtitle={u._id === me._id ? "Message yourself" : u.bio || `@${u.userName}`}
            onClick={() => (picked ? toggle(u._id) : onPick(u._id))}
            {...(picked && { role: "checkbox", "aria-checked": picked.includes(u._id) })}
            end={picked?.includes(u._id) && <span className="w-5 h-5 rounded-full bg-brand text-on-brand grid place-items-center"><Check className="w-3.5 h-3.5" /></span>}
          />
        ))}
        {!list.length && <p className="text-sm text-dim text-center py-8">Nobody found</p>}
      </div>
    </div>
  );
}
