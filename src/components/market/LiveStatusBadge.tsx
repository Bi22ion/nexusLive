import { cn } from "@/lib/cn";

interface LiveStatusBadgeProps {
  live: boolean;
  size?: "sm" | "md";
  className?: string;
}

export function LiveStatusBadge({ live, size = "sm", className }: LiveStatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-bold uppercase tracking-wider backdrop-blur-sm",
        size === "md" ? "px-2.5 py-1 text-[11px]" : "px-2 py-0.5 text-[10px]",
        live
          ? "border-emerald-400/40 bg-black/75 text-emerald-300"
          : "border-red-500/25 bg-black/75 text-red-300/85",
        className
      )}
    >
      <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
        {live && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
        )}
        <span
          className={cn(
            "relative inline-flex h-1.5 w-1.5 rounded-full",
            live ? "animate-pulse bg-emerald-400 motion-reduce:animate-none" : "bg-red-500/70"
          )}
        />
      </span>
      {live ? "Live" : "Offline"}
    </span>
  );
}
