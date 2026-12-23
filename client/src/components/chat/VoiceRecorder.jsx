import { useEffect, useRef, useState } from "react";
import { Pause, Play, Send, Trash2 } from "lucide-react";
import IconButton from "@/components/common/IconButton";
import { duration } from "@/lib/format";
import { mediaError } from "@/lib/media";
import { sendTyping } from "@/state/engine";
import { toast } from "@/state/store";

// MP4 first: it plays in every current browser, including Safari
const TYPES = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];
const BARS = 48;
const SAMPLE_MS = 80;

const summarise = (levels) => {
  if (!levels.length) return undefined;
  const peak = Math.max(...levels, 0.05);
  return Array.from({ length: BARS }, (_, i) => {
    const from = Math.floor((i * levels.length) / BARS);
    const to = Math.max(from + 1, Math.floor(((i + 1) * levels.length) / BARS));
    return Math.round((Math.max(...levels.slice(from, to)) / peak) * 100) / 100;
  });
};

export default function VoiceRecorder({ chatId, onSend, onClose }) {
  const [elapsed, setElapsed] = useState(0);
  const [recent, setRecent] = useState([]);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const recorder = useRef(null);
  const levels = useRef([]);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    let cancelled = false;
    let stream;
    let ctx;
    let timer;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        if (!cancelled) {
          toast(mediaError(err, "microphone"), "error");
          close.current();
        }
        return;
      }
      if (cancelled) return stream.getTracks().forEach((t) => t.stop());

      const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      rec.chunks = [];
      rec.ondataavailable = (e) => e.data.size && rec.chunks.push(e.data);
      rec.start(1000);
      recorder.current = rec;

      ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      let last = performance.now();
      let total = 0;
      timer = setInterval(() => {
        const now = performance.now();
        if (rec.state === "recording") {
          total += now - last;
          analyser.getFloatTimeDomainData(samples);
          const level = Math.min(1, Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length) * 4);
          levels.current.push(level);
          setRecent(levels.current.slice(-BARS));
          setElapsed(total / 1000);
          sendTyping(chatId, "recording");
        }
        last = now;
      }, SAMPLE_MS);
      setReady(true);
    })();
    return () => {
      cancelled = true;
      clearInterval(timer);
      if (recorder.current?.state !== "inactive") recorder.current?.stop();
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close();
      sendTyping(chatId, null);
    };
  }, [chatId]);

  const finish = () => {
    const rec = recorder.current;
    if (elapsed < 0.5) {
      toast("Hold on a little longer to record a voice message");
      return;
    }
    rec.onstop = () => {
      const type = (rec.mimeType || "audio/webm").split(";")[0];
      const extension = { "audio/mp4": "m4a", "audio/ogg": "ogg" }[type] || "webm";
      const file = new File(rec.chunks, `voice-${Date.now()}.${extension}`, { type });
      onSend(file, { voice: true, duration: elapsed, waveform: summarise(levels.current) });
    };
    rec.stop();
  };

  const togglePause = () => {
    if (paused) recorder.current.resume();
    else recorder.current.pause();
    setPaused(!paused);
  };

  return (
    <div className="flex-1 flex items-center justify-end gap-2" aria-label="Recording voice message">
      <IconButton icon={Trash2} label="Discard recording" onClick={onClose} />
      <span className={`w-2.5 h-2.5 rounded-full bg-danger ${paused || !ready ? "" : "animate-pulse"}`} />
      <span className="text-sm tabular-nums w-10">{duration(elapsed)}</span>
      <div className="flex-1 max-w-[260px] h-8 flex items-center justify-end gap-[2px] overflow-hidden" aria-hidden="true">
        {recent.map((l, i) => (
          <span key={i} className="w-[3px] shrink-0 rounded-full bg-dim" style={{ height: `${Math.max(10, l * 100)}%` }} />
        ))}
      </div>
      <IconButton icon={paused ? Play : Pause} label={paused ? "Resume recording" : "Pause recording"} onClick={togglePause} disabled={!ready} />
      <IconButton icon={Send} label="Send voice message" onClick={finish} disabled={!ready} className="bg-brand text-on-brand hover:bg-brand hover:text-on-brand" />
    </div>
  );
}
