import { useState } from "react";
import { FileText, Music, Plus, Send, X } from "lucide-react";
import IconButton from "@/components/common/IconButton";
import { fileSize } from "@/lib/format";
import { kindOf, pickFiles, probe } from "@/lib/media";
import { send } from "@/state/engine";
import { attempt } from "@/state/store";
import { cn } from "@/lib/utils";

function Thumb({ file, url, kind, large }) {
  if (kind === "image") return <img src={url} alt={file.name} className={large ? "max-w-full max-h-full object-contain" : "w-full h-full object-cover"} />;
  if (kind === "video") return <video src={url} controls={large} muted={!large} className={large ? "max-w-full max-h-full" : "w-full h-full object-cover"} />;
  const Icon = kind === "audio" ? Music : FileText;
  if (!large) return <Icon className="w-6 h-6 text-brand" />;
  return (
    <div className="text-center p-6">
      <Icon className="w-16 h-16 mx-auto text-brand mb-4" />
      <p className="wrap-anywhere">{file.name}</p>
      <p className="text-sm text-dim mt-1">{fileSize(file.size)}</p>
      {kind === "audio" && <audio src={url} controls className="mt-4" />}
    </div>
  );
}

// `asDocument` keeps photos and videos as untouched files
export default function AttachmentPreview({ chatId, files, asDocument, replyTo, onAdd, onRemove, onClose, onSent }) {
  const [index, setIndex] = useState(0);
  const [captions, setCaptions] = useState({});
  const [busy, setBusy] = useState(false);
  const [urls] = useState(() => new Map());
  const current = Math.min(index, files.length - 1);
  const kind = (file) => (asDocument ? "document" : kindOf(file));
  const urlOf = (file) => {
    if (!urls.has(file)) urls.set(file, URL.createObjectURL(file));
    return urls.get(file);
  };
  const release = () => urls.forEach((url) => URL.revokeObjectURL(url));
  const close = () => {
    release();
    onClose();
  };

  const submit = async (e) => {
    e?.preventDefault();
    if (busy) return;
    setBusy(true);
    const metas = await attempt(Promise.all(files.map((f) => probe(f, kind(f)))));
    files.forEach((file, i) =>
      send(chatId, {
        file,
        type: kind(file),
        content: captions[i] || "",
        meta: metas?.[i] || {},
        replyTo: i === 0 ? replyTo : null,
      })
    );
    release();
    onSent();
  };

  const file = files[current];
  return (
    <section
      aria-label="Send attachments"
      className="absolute inset-0 z-20 flex flex-col bg-panel"
      onKeyDown={(e) => e.key === "Escape" && close()}
    >
      <header className="flex items-center gap-3 px-3 h-[60px] shrink-0">
        <IconButton icon={X} label="Cancel" onClick={close} />
        <p className="truncate text-sm">{file.name}</p>
      </header>
      <div className="flex-1 min-h-0 grid place-items-center p-4 [&>*]:min-h-0">
        <Thumb file={file} url={urlOf(file)} kind={kind(file)} large />
      </div>
      <form onSubmit={submit} className="px-4 pb-2 flex items-center gap-2 max-w-2xl w-full mx-auto">
        <input
          autoFocus
          value={captions[current] || ""}
          onChange={(e) => setCaptions({ ...captions, [current]: e.target.value })}
          placeholder="Add a caption"
          aria-label="Caption"
          className="flex-1 min-w-0 h-11 px-4 rounded-full bg-field text-ink placeholder:text-dim text-sm outline-none"
        />
        <button type="submit" disabled={busy} aria-label={`Send ${files.length} file${files.length > 1 ? "s" : ""}`} className="w-12 h-12 rounded-full bg-brand text-on-brand grid place-items-center shrink-0 disabled:opacity-50">
          <Send className="w-5 h-5" />
        </button>
      </form>
      <div className="flex justify-center gap-2 p-3 overflow-x-auto border-t border-line shrink-0">
        {files.map((f, i) => (
          <div key={urlOf(f)} className="relative shrink-0">
            <button type="button" aria-label={f.name} onClick={() => setIndex(i)} className={cn("w-14 h-14 rounded-md overflow-hidden bg-field grid place-items-center border-2", i === current ? "border-brand" : "border-transparent")}>
              <Thumb file={f} url={urlOf(f)} kind={kind(f)} />
            </button>
            <button
              type="button"
              aria-label={`Remove ${f.name}`}
              onClick={() => {
                setCaptions(Object.fromEntries(files.filter((_, n) => n !== i).map((_, n) => [n, captions[n < i ? n : n + 1]])));
                onRemove(i);
              }}
              className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-raised text-ink shadow grid place-items-center"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ))}
        <button type="button" aria-label="Add more files" onClick={async () => onAdd(await pickFiles({ multiple: true }))} className="w-14 h-14 rounded-md border border-line grid place-items-center text-dim shrink-0">
          <Plus className="w-6 h-6" />
        </button>
      </div>
    </section>
  );
}
