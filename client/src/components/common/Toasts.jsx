import { useStore } from "@/state/store";
import { cn } from "@/lib/utils";

export default function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div role="status" className="fixed z-[70] bottom-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-none">
      {toasts.map((t) => (
        <p
          key={t.id}
          className={cn(
            "px-4 py-2.5 rounded-lg text-sm shadow-xl bg-raised text-ink border border-line max-w-[90vw] animate-in fade-in slide-in-from-bottom-2",
            t.kind === "error" && "border-danger/60"
          )}
        >
          {t.text}
        </p>
      ))}
    </div>
  );
}
