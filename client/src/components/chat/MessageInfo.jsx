import { CheckCheck } from "lucide-react";
import Avatar from "@/components/common/Avatar";
import Modal from "@/components/common/Modal";
import { dateTime, fileSize } from "@/lib/format";
import { useMe, useStore } from "@/state/store";

export default function MessageInfo({ message, chat, onClose }) {
  const users = useStore((s) => s.users);
  const me = useMe();
  // Follow live receipts while the dialog is open
  const m = useStore((s) => s.messages[chat._id]?.list.find((x) => x._id === message._id)) || message;
  const hideRead = !chat.isGroup && me.privacy?.readReceipts === false;
  const read = hideRead ? [] : m.recipients.filter((id) => m.readAt[id]);
  const delivered = m.recipients.filter((id) => m.deliveredAt[id] && !read.includes(id));
  const waiting = m.recipients.filter((id) => !m.deliveredAt[id] && !read.includes(id));

  const section = (title, ids, at, className) =>
    ids.length > 0 && (
      <section className="px-5 pb-4">
        <h3 className="flex items-center gap-2 text-sm text-dim mb-1"><CheckCheck className={`w-4 h-4 ${className}`} />{title}</h3>
        {ids.map((id) => (
          <div key={id} className="flex items-center gap-3 py-1.5">
            <Avatar src={users[id]?.avatar} name={users[id]?.displayName} size={36} />
            <span className="flex-1 min-w-0 truncate text-sm">{users[id]?.displayName || "Someone"}</span>
            {at?.[id] && <span className="text-xs text-dim">{dateTime(at[id])}</span>}
          </div>
        ))}
      </section>
    );

  return (
    <Modal title="Message info" onClose={onClose}>
      <dl className="px-5 pb-4 text-sm grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-dim">Sent</dt><dd>{dateTime(m.createdAt)}</dd>
        {m.editedAt && <><dt className="text-dim">Edited</dt><dd>{dateTime(m.editedAt)}</dd></>}
        {m.expiresAt && <><dt className="text-dim">Disappears</dt><dd>{new Date(m.expiresAt).toLocaleString()}</dd></>}
        {m.file && <><dt className="text-dim">File</dt><dd className="wrap-anywhere">{m.file.name}, {fileSize(m.file.size)}</dd></>}
      </dl>
      {section("Read by", read, m.readAt, "text-read")}
      {section("Delivered to", delivered, m.deliveredAt, "")}
      {section("Not delivered yet", waiting, null, "opacity-30")}
    </Modal>
  );
}
