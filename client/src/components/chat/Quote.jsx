import { nameOf, useMe, useStore } from "@/state/store";
import { mediaUrl } from "@/lib/api";
import { preview } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function Quote({ quote, onClick, className }) {
  const me = useMe();
  useStore((s) => s.users[quote.sender]?.displayName); // re-render when the name changes
  const thumb = quote.type === "image" && quote.file?.url;
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      {...(onClick && { type: "button", onClick })}
      className={cn("w-full flex text-left rounded-md overflow-hidden bg-black/10 dark:bg-black/20 border-l-4 border-brand", className)}
    >
      <span className="flex-1 min-w-0 px-2.5 py-1.5">
        <span className="block text-[13px] font-medium text-brand truncate">
          {nameOf(quote.sender)}
          {quote.statusId && " · Status"}
        </span>
        <span className="block text-[13px] opacity-75 line-clamp-2 wrap-anywhere">
          {preview(quote, { nameOf, meId: me?._id })}
        </span>
      </span>
      {thumb && <img src={mediaUrl(thumb)} alt="" className="w-14 object-cover shrink-0" />}
    </Tag>
  );
}
