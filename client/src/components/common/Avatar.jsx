import { useState } from "react";
import { Users } from "lucide-react";
import { mediaUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function Avatar({ src, name = "", size = 48, online = false, group = false, className }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const url = mediaUrl(src);
  const usable = url && failedSrc !== url;
  return (
    <span className={cn("relative inline-block shrink-0", className)} style={{ width: size, height: size }}>
      {group && !usable ? (
        <span className="w-full h-full rounded-full bg-field text-dim grid place-items-center">
          <Users style={{ width: size * 0.5, height: size * 0.5 }} />
        </span>
      ) : (
        <img
          src={usable ? url : "/default-avatar.jpeg"}
          alt={name}
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(url)}
          className="w-full h-full rounded-full object-cover bg-field"
        />
      )}
      {online && (
        <span
          title="Online"
          className="absolute bottom-0 right-0 rounded-full bg-brand border-2 border-panel"
          style={{ width: Math.max(10, size * 0.27), height: Math.max(10, size * 0.27) }}
        />
      )}
    </span>
  );
}
