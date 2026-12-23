import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Palette, Send, X } from "lucide-react";
import IconButton from "@/components/common/IconButton";
import { postMediaStatus, postTextStatus } from "@/state/engine";
import { attempt, toast } from "@/state/store";

const COLOURS = ["#075e54", "#1f5f8b", "#6a3d9a", "#a23b52", "#8a5a14", "#2f4858", "#3c6e47"];
const light = "text-white/80 hover:text-white hover:bg-white/15";

function MediaPreview({ file }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    const next = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL must be created and revoked together
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  if (!url) return null;
  return file.type.startsWith("video/") ? <video src={url} controls className="max-w-full max-h-full" /> : <img src={url} alt="" className="max-w-full max-h-full object-contain" />;
}

export default function StatusComposer({ file, onClose }) {
  const [text, setText] = useState("");
  const [colour, setColour] = useState(0);
  const [progress, setProgress] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (progress !== null || (!file && !text.trim())) return;
    setProgress(0);
    const request = file ? postMediaStatus(file, text.trim(), setProgress) : postTextStatus(text.trim(), COLOURS[colour]);
    if (await attempt(request)) {
      toast("Status shared");
      onClose();
    } else setProgress(null);
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content aria-describedby={undefined} className="fixed inset-0 z-50 flex flex-col text-white outline-none" style={{ background: file ? "#0b141a" : COLOURS[colour] }}>
          <Dialog.Title className="sr-only">New status</Dialog.Title>
          <header className="flex justify-between p-3">
            <IconButton icon={X} label="Close" onClick={onClose} className={light} />
            {!file && <IconButton icon={Palette} label="Change colour" onClick={() => setColour((colour + 1) % COLOURS.length)} className={light} />}
          </header>
          <form onSubmit={submit} className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 grid place-items-center px-6 [&>*]:min-h-0">
              {file ? <MediaPreview file={file} /> : (
                <textarea autoFocus aria-label="Status text" placeholder="Type a status" maxLength={700} rows={5} value={text} onChange={(e) => setText(e.target.value)} className="w-full max-w-2xl text-center text-3xl bg-transparent outline-none resize-none placeholder:text-white/60" />
              )}
            </div>
            <div className="flex items-center justify-end gap-3 p-4 max-w-2xl w-full mx-auto">
              {file && <input value={text} maxLength={700} onChange={(e) => setText(e.target.value)} aria-label="Caption" placeholder="Add a caption" className="flex-1 h-11 px-4 rounded-full bg-white/15 outline-none text-sm placeholder:text-white/60" />}
              {progress !== null && file && <span className="text-sm">{Math.round(progress * 100)}%</span>}
              <button type="submit" aria-label="Share status" disabled={progress !== null || (!file && !text.trim())} className="w-12 h-12 rounded-full bg-brand text-on-brand grid place-items-center disabled:opacity-50"><Send className="w-5 h-5" /></button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
