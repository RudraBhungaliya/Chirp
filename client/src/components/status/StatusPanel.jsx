import { useMemo, useState } from "react";
import { Camera, Pencil } from "lucide-react";
import Avatar from "@/components/common/Avatar";
import IconButton from "@/components/common/IconButton";
import PanelHeader, { Row } from "@/components/panels/PanelHeader";
import { dateTime } from "@/lib/format";
import { pickFiles } from "@/lib/media";
import { useMe, useStore } from "@/state/store";
import StatusComposer from "./StatusComposer";
import StatusViewer from "./StatusViewer";

// Ring with one segment per status, bright while unseen
function Ring({ items, children }) {
  const gap = items.length > 1 ? 4 : 0;
  const step = 100 / items.length;
  return (
    <span className="relative w-[52px] h-[52px] grid place-items-center shrink-0">
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden="true">
        {items.map((s, i) => (
          <circle key={s._id} cx="18" cy="18" r="17" fill="none" strokeWidth="2" pathLength="100" strokeDasharray={`${step - gap} ${100 - step + gap}`} strokeDashoffset={-i * step} className={s.viewed ? "stroke-dim/50" : "stroke-brand"} />
        ))}
      </svg>
      {children}
    </span>
  );
}

export default function StatusPanel() {
  const statuses = useStore((s) => s.statuses);
  const users = useStore((s) => s.users);
  const me = useMe();
  const [composing, setComposing] = useState(null); // "text" or a File
  const [viewing, setViewing] = useState(null); // user id

  const groups = useMemo(() => {
    const byUser = Map.groupBy(statuses, (s) => s.user);
    const mine = byUser.get(me._id) || [];
    const others = [...byUser].filter(([id]) => id !== me._id).sort(([, a], [, b]) => (a.at(-1).createdAt < b.at(-1).createdAt ? 1 : -1));
    return { mine, fresh: others.filter(([, l]) => l.some((s) => !s.viewed)), seen: others.filter(([, l]) => l.every((s) => s.viewed)) };
  }, [statuses, me._id]);

  const chooseMedia = async () => {
    const [file] = await pickFiles({ accept: "image/*,video/*" });
    if (file) setComposing(file);
  };
  const list = (title, entries) =>
    entries.length > 0 && (
      <>
        <h2 className="px-4 pt-4 pb-1 text-sm text-brand">{title}</h2>
        {entries.map(([id, items]) => (
          <Row key={id} avatar={<Ring items={items}><Avatar src={users[id]?.avatar} size={42} /></Ring>} title={users[id]?.displayName || "Someone"} subtitle={dateTime(items.at(-1).createdAt)} onClick={() => setViewing(id)} />
        ))}
      </>
    );

  return (
    <>
      <PanelHeader title="Status">
        <IconButton icon={Pencil} label="Write a text status" onClick={() => setComposing("text")} />
        <IconButton icon={Camera} label="Add a photo or video status" onClick={chooseMedia} />
      </PanelHeader>
      <div className="flex-1 overflow-y-auto scroll-slim">
        <Row
          avatar={groups.mine.length ? <Ring items={groups.mine}><Avatar src={me.avatar} size={42} /></Ring> : <Avatar src={me.avatar} size={48} />}
          title="My status"
          subtitle={groups.mine.length ? dateTime(groups.mine.at(-1).createdAt) : "Add a status. It disappears after 24 hours."}
          onClick={() => (groups.mine.length ? setViewing(me._id) : setComposing("text"))}
        />
        {list("Recent", groups.fresh)}
        {list("Viewed", groups.seen)}
        {!groups.fresh.length && !groups.seen.length && <p className="px-8 py-10 text-center text-sm text-dim">Updates from people you chat with show up here.</p>}
      </div>
      {composing && <StatusComposer file={composing === "text" ? null : composing} onClose={() => setComposing(null)} />}
      {viewing && <StatusViewer key={viewing} userId={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}
