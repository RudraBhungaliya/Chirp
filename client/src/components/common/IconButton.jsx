import { cn } from "@/lib/utils";

// Radix menu triggers pass their own props and ref through ...props
export default function IconButton({ icon: Icon, label, active = false, className, iconClass, ...props }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={cn(
        "p-2 rounded-full text-dim hover:text-ink hover:bg-field transition-colors shrink-0 disabled:opacity-40",
        active && "bg-field text-ink",
        className
      )}
      {...props}
    >
      <Icon className={cn("w-5 h-5", iconClass)} />
    </button>
  );
}
