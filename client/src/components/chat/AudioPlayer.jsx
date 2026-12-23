import { useEffect, useRef, useState } from "react";
import { Mic, Music, Pause, Play } from "lucide-react";
import { toast } from "@/state/store";
import { duration as formatDuration } from "@/lib/format";

let playing = null; // only one clip plays at a time
const SPEEDS = [1, 1.5, 2];
const FLAT = Array(40).fill(0.25);

export default function AudioPlayer({ src, file }) {
  const ref = useRef(null);
  const [active, setActive] = useState(false);
  const [position, setPosition] = useState(0);
  const [length, setLength] = useState(file.duration || 0);
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    const audio = ref.current;
    return () => {
      audio.pause();
      if (playing === audio) playing = null;
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    let frame;
    const tick = () => {
      if (ref.current) setPosition(ref.current.currentTime);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active]);

  const toggle = async () => {
    const audio = ref.current;
    if (active) return audio.pause();
    if (playing && playing !== audio) playing.pause();
    playing = audio;
    audio.playbackRate = speed;
    try {
      await audio.play();
    } catch (err) {
      if (err.name !== "AbortError") toast("This audio can't be played in your browser", "error");
    }
  };

  const seek = (e) => {
    if (!length) return;
    const audio = ref.current;
    audio.currentTime = Number(e.target.value) * length;
    setPosition(audio.currentTime);
  };

  const cycleSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    ref.current.playbackRate = next;
  };

  const bars = file.waveform?.length ? file.waveform : FLAT;
  const ratio = length ? Math.min(position / length, 1) : 0;
  const Icon = file.voice ? Mic : Music;

  return (
    <div className="w-[260px] max-w-full py-1">
      {!file.voice && <p className="text-sm truncate mb-1">{file.name}</p>}
      <div className="flex items-center gap-2">
        <button type="button" onClick={toggle} aria-label={active ? "Pause" : "Play"} className="p-1 shrink-0">
          {active ? <Pause className="w-6 h-6 fill-current" /> : <Play className="w-6 h-6 fill-current" />}
        </button>
        <div className="flex-1 min-w-0">
          <div className="relative h-7 flex items-center gap-[2px]">
            {bars.map((b, i) => (
              <span
                key={i}
                className={`flex-1 rounded-full ${i / bars.length < ratio ? "bg-read" : "bg-current opacity-35"}`}
                style={{ height: `${Math.max(12, b * 100)}%` }}
              />
            ))}
            <input
              type="range"
              min="0"
              max="1"
              step="0.005"
              value={ratio}
              onChange={seek}
              aria-label="Seek"
              className="absolute inset-0 w-full opacity-0 cursor-pointer"
            />
          </div>
          <div className="text-[11px] opacity-70">{formatDuration(active || position ? position : length)}</div>
        </div>
        {active ? (
          <button type="button" onClick={cycleSpeed} aria-label="Playback speed" className="text-xs font-medium px-2 py-1 rounded-full bg-black/20 shrink-0">
            {speed}×
          </button>
        ) : (
          <Icon className="w-5 h-5 opacity-60 shrink-0" />
        )}
      </div>
      <audio
        ref={ref}
        src={src}
        preload="metadata"
        onPlay={() => setActive(true)}
        onPause={() => setActive(false)}
        onEnded={() => {
          setActive(false);
          setPosition(0);
        }}
        onLoadedMetadata={(e) => {
          // Recorded clips often carry no length; keep the one measured while recording
          if (Number.isFinite(e.target.duration)) setLength(e.target.duration);
        }}
      />
    </div>
  );
}
