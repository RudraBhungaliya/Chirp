import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { listTime, preview } from "@/lib/format";
import { selectChat } from "@/state/engine";
import { attempt, chatTitle, nameOf, useMe, useStore } from "@/state/store";
import PanelHeader, { Row } from "./PanelHeader";

export default function StarredPanel() {
  const chats = useStore((s) => s.chats);
  const users = useStore((s) => s.users);
  const me = useMe();
  const [list, setList] = useState(null);
  useEffect(() => {
    attempt(api("GET", "/message/starred")).then((found) => setList(found || []));
  }, []);
  return (
    <>
      <PanelHeader title="Starred messages" />
      <div className="flex-1 overflow-y-auto scroll-slim">
        {list?.map((m) => chats[m.chatId] && (
          <Row
            key={m._id}
            title={`${nameOf(m.sender)} · ${chatTitle(chats[m.chatId], users, me)}`}
            subtitle={preview(m, { nameOf, meId: me._id })}
            end={<span className="text-xs text-dim self-start">{listTime(m.createdAt)}</span>}
            onClick={() => selectChat(m.chatId, m._id)}
          />
        ))}
        {list?.length === 0 && <p className="px-8 py-12 text-sm text-dim text-center">Star a message to find it here later.</p>}
      </div>
    </>
  );
}
