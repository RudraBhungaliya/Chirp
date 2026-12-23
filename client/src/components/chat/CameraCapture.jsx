import { useEffect, useRef, useState } from "react";
import Modal, { Button } from "@/components/common/Modal";
import { mediaError, snapshot } from "@/lib/media";
import { attempt, toast } from "@/state/store";

export default function CameraCapture({ onCapture, onClose }) {
  const video = useRef(null);
  const [ready, setReady] = useState(false);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    let stream;
    let cancelled = false;
    navigator.mediaDevices
      .getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        video.current.srcObject = s;
      })
      .catch((err) => {
        if (cancelled) return;
        toast(mediaError(err, "camera"), "error");
        close.current();
      });
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const take = async () => {
    const file = await attempt(snapshot(video.current));
    if (file) onCapture(file);
  };

  return (
    <Modal title="Take a photo" onClose={onClose} className="max-w-2xl" footer={<Button disabled={!ready} onClick={take}>Take photo</Button>}>
      <video ref={video} autoPlay muted playsInline onLoadedData={() => setReady(true)} className="w-full aspect-video bg-black object-contain" />
    </Modal>
  );
}
