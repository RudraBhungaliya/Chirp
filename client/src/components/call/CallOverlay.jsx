import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from "lucide-react";
import Avatar from "@/components/common/Avatar";
import { duration } from "@/lib/format";
import { acceptCall, endCall, toggleCamera, toggleMute } from "@/state/call";
import { useStore, useUser } from "@/state/store";
import { cn } from "@/lib/utils";

function Stream({ stream, muted, className, tag: Tag = "video" }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream || null;
  }, [stream]);
  return <Tag ref={ref} autoPlay playsInline muted={muted} className={className} />;
}

function Elapsed({ since }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  return duration((now - since) / 1000);
}

const Round = ({ icon: Icon, label, onClick, className }) => (
  <button type="button" aria-label={label} title={label} onClick={onClick} className={cn("w-14 h-14 rounded-full grid place-items-center bg-white/15 text-white hover:bg-white/25", className)}>
    <Icon className="w-6 h-6" />
  </button>
);

export default function CallOverlay() {
  const call = useStore((s) => s.call);
  const peer = useUser(call?.peerId);
  if (!call) return null;
  const { phase, kind, local, remote, muted, cameraOff, weak } = call;
  const video = kind === "video";
  const label = {
    outgoing: call.callId ? "Ringing…" : "Calling…",
    incoming: `Incoming ${video ? "video" : "voice"} call`,
    connecting: "Connecting…",
    active: weak ? "Reconnecting…" : <Elapsed since={call.startedAt} />,
  }[phase];
  const showRemote = video && phase === "active" && remote;

  return (
    <div role="dialog" aria-label={`Call with ${peer?.displayName}`} className="fixed inset-0 z-[60] flex flex-col items-center bg-[#0b141a] text-white animate-in fade-in duration-150">
      {remote && (video ? <Stream stream={remote} className={cn("absolute inset-0 w-full h-full object-contain bg-black", !showRemote && "opacity-0")} /> : <Stream stream={remote} tag="audio" />)}
      <div className={cn("relative flex flex-col items-center gap-3", showRemote ? "mt-6 drop-shadow-lg" : "my-auto")}>
        {!showRemote && <Avatar src={peer?.avatar} name={peer?.displayName} size={140} className={phase !== "active" ? "animate-pulse" : ""} />}
        <h2 className="text-2xl">{peer?.displayName || "Someone"}</h2>
        <p className="text-white/75 tabular-nums" role="status">{label}</p>
      </div>
      {video && local && !cameraOff && <Stream stream={local} muted className="absolute right-4 top-4 w-32 sm:w-52 rounded-xl shadow-2xl -scale-x-100 bg-black" />}
      <div className={cn("relative flex gap-5 pb-10", showRemote && "mt-auto")}>
        {phase === "incoming" ? (
          <>
            <Round icon={PhoneOff} label="Decline" onClick={endCall} className="bg-[#d9364f] hover:bg-[#c22c44]" />
            <Round icon={video ? Video : Phone} label="Accept" onClick={acceptCall} className="bg-[#00a884] hover:bg-[#02916f]" />
          </>
        ) : (
          <>
            <Round icon={muted ? MicOff : Mic} label={muted ? "Unmute" : "Mute"} onClick={toggleMute} className={muted ? "bg-white text-black hover:bg-white/90" : ""} />
            {video && <Round icon={cameraOff ? VideoOff : Video} label={cameraOff ? "Turn camera on" : "Turn camera off"} onClick={toggleCamera} className={cameraOff ? "bg-white text-black hover:bg-white/90" : ""} />}
            <Round icon={PhoneOff} label="End call" onClick={endCall} className="bg-[#d9364f] hover:bg-[#c22c44]" />
          </>
        )}
      </div>
    </div>
  );
}
