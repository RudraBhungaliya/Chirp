import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export const menuClass = "bg-raised border border-line text-ink shadow-xl rounded-lg p-1 min-w-[180px]";

export function MenuItems({ items }) {
  return items.filter(Boolean).map(({ label, icon: Icon, danger, onSelect }) => (
    <DropdownMenuItem
      key={label}
      onSelect={onSelect}
      className={cn("px-3 py-2 text-sm gap-3 focus:bg-field focus:text-ink", danger && "text-danger focus:text-danger")}
    >
      {Icon && <Icon className="w-4 h-4 text-current opacity-80" />}
      {label}
    </DropdownMenuItem>
  ));
}

export default function Menu({ trigger, items, align = "end", ...props }) {
  return (
    <DropdownMenu {...props}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className={menuClass}>
        <MenuItems items={items} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
