import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import IconButton from "./IconButton";

export default function Modal({ title, onClose, children, className, footer }) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 animate-in fade-in duration-150" />
        <Dialog.Content
          aria-describedby={undefined}
          className={cn(
            "fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-24px)] max-w-md max-h-[85dvh] flex flex-col rounded-xl bg-panel border border-line text-ink shadow-2xl outline-none",
            className
          )}
        >
          <header className="flex items-center justify-between gap-2 pl-5 pr-3 py-3">
            <Dialog.Title className="text-base font-medium">{title}</Dialog.Title>
            <IconButton icon={X} label="Close" onClick={onClose} />
          </header>
          <div className="flex-1 min-h-0 overflow-y-auto scroll-slim">{children}</div>
          {footer && <footer className="flex justify-end gap-2 px-5 py-4">{footer}</footer>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Button({ variant = "primary", className, ...props }) {
  return (
    <button
      type="button"
      className={cn(
        "h-10 px-5 rounded-full text-sm font-medium transition-colors disabled:opacity-50",
        variant === "primary" && "bg-brand text-on-brand hover:brightness-110",
        variant === "ghost" && "text-brand hover:bg-field",
        variant === "danger" && "bg-danger text-app hover:brightness-110",
        className
      )}
      {...props}
    />
  );
}
