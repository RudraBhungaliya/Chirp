import { ArrowLeft } from "lucide-react";
import IconButton from "@/components/common/IconButton";

export default function PanelHeader({ title, onBack, children }) {
  return (
    <header className="h-[60px] px-3 flex items-center gap-2 shrink-0">
      {onBack && <IconButton icon={ArrowLeft} label="Back" onClick={onBack} />}
      <h1 className="flex-1 text-xl font-semibold px-1 truncate">{title}</h1>
      {children}
    </header>
  );
}

export function Row({ avatar, title, subtitle, end, onClick, ...props }) {
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-bar transition-colors" {...props}>
      {avatar}
      <span className="flex-1 min-w-0">
        <span className="block truncate">{title}</span>
        {subtitle && <span className="block text-[13px] text-dim truncate">{subtitle}</span>}
      </span>
      {end}
    </button>
  );
}

export function Switch({ label, hint, checked, onChange, disabled }) {
  return (
    <label className="relative flex items-center gap-4 px-5 py-3 cursor-pointer hover:bg-bar">
      <span className="flex-1">
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-xs text-dim mt-0.5">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="w-9 h-5 rounded-full bg-field border border-line peer-checked:bg-brand relative transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-brand after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:w-3.5 after:h-3.5 after:rounded-full after:bg-dim peer-checked:after:bg-on-brand peer-checked:after:translate-x-4 after:transition-transform" />
    </label>
  );
}
