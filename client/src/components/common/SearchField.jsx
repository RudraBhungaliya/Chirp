import { Search, X } from "lucide-react";

export default function SearchField({ value, onChange, placeholder = "Search", ...props }) {
  return (
    <div className="relative flex items-center">
      <Search className="w-4 h-4 text-dim absolute left-3 pointer-events-none" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="w-full h-9 pl-9 pr-9 rounded-full bg-bar text-ink placeholder:text-dim text-sm outline-none"
        {...props}
      />
      {value && (
        <button type="button" aria-label="Clear search" onClick={() => onChange("")} className="absolute right-3 text-dim hover:text-ink">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
