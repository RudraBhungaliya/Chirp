import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, Download, X, ZoomIn, ZoomOut } from "lucide-react";
import IconButton from "@/components/common/IconButton";
import { downloadUrl, mediaUrl } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { localPreview } from "@/state/engine";
import { nameOf } from "@/state/store";

export default function MediaViewer({ items, startId, onClose }) {
  const [id, setId] = useState(startId);
  const [zoom, setZoom] = useState(false);
  const index = Math.max(0, items.findIndex((m) => m._id === id));
  const m = items[index];

  const go = (step) => {
    const next = items[index + step];
    if (!next) return;
    setId(next._id);
    setZoom(false);
  };
  useEffect(() => {
    if (!m) onClose(); // deleted while open
  }, [m, onClose]);
  if (!m) return null;
  const src = localPreview(m) || mediaUrl(m.file.url);
  const light = "text-white/80 hover:text-white hover:bg-white/15";

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") go(-1);
            if (e.key === "ArrowRight") go(1);
          }}
          className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white outline-none animate-in fade-in duration-150"
        >
          <header className="flex items-center gap-1 px-4 py-2">
            <div className="flex-1 min-w-0">
              <Dialog.Title className="text-sm font-medium truncate">{nameOf(m.sender)}</Dialog.Title>
              <p className="text-xs text-white/60">{dateTime(m.createdAt)}</p>
            </div>
            {m.type === "image" && (
              <IconButton icon={zoom ? ZoomOut : ZoomIn} label={zoom ? "Zoom out" : "Zoom in"} onClick={() => setZoom(!zoom)} className={light} />
            )}
            {m.file.url && (
              <a href={downloadUrl(m.file)} download aria-label="Download" title="Download" className={`p-2 rounded-full ${light}`}>
                <Download className="w-5 h-5" />
              </a>
            )}
            <IconButton icon={X} label="Close" onClick={onClose} className={light} />
          </header>
          <div className="relative flex-1 min-h-0">
            <div className={zoom ? "h-full overflow-auto" : "h-full flex items-center justify-center p-2"}>
              {m.type === "image" ? (
                <img
                  src={src}
                  alt={m.content || "Photo"}
                  onClick={() => setZoom(!zoom)}
                  className={zoom ? "max-w-none cursor-zoom-out m-auto" : "max-w-full max-h-full object-contain cursor-zoom-in"}
                />
              ) : (
                <video key={m._id} src={src} controls autoPlay playsInline className="max-w-full max-h-full" />
              )}
            </div>
            {index > 0 && <IconButton icon={ChevronLeft} label="Previous" onClick={() => go(-1)} className={`absolute left-3 top-1/2 -translate-y-1/2 bg-black/40 ${light}`} />}
            {index < items.length - 1 && <IconButton icon={ChevronRight} label="Next" onClick={() => go(1)} className={`absolute right-3 top-1/2 -translate-y-1/2 bg-black/40 ${light}`} />}
          </div>
          {m.content && <p className="px-6 py-4 text-center text-sm max-h-32 overflow-y-auto whitespace-pre-wrap">{m.content}</p>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
