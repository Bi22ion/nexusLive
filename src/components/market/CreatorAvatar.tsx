import { cn } from "@/lib/cn";
import {
  creatorInitials,
  monogramToneIndex,
  resolveCreatorAvatarUrl,
} from "@/lib/creatorAvatar";

const MONOGRAM_TONES = [
  "from-rose-500/35 via-rose-500/10 to-neutral-950 text-rose-50",
  "from-amber-500/35 via-amber-500/10 to-neutral-950 text-amber-50",
  "from-emerald-500/35 via-emerald-500/10 to-neutral-950 text-emerald-50",
  "from-sky-500/35 via-sky-500/10 to-neutral-950 text-sky-50",
  "from-violet-500/35 via-violet-500/10 to-neutral-950 text-violet-50",
  "from-fuchsia-500/35 via-fuchsia-500/10 to-neutral-950 text-fuchsia-50",
];

interface CreatorAvatarProps {
  src?: string | null;
  name?: string | null;
  username?: string | null;
  className?: string;
  imageClassName?: string;
  monogramClassName?: string;
  eager?: boolean;
}

export function CreatorAvatar({
  src,
  name,
  username,
  className,
  imageClassName,
  monogramClassName,
  eager = false,
}: CreatorAvatarProps) {
  const resolved = resolveCreatorAvatarUrl(src);
  const displayName = name?.trim() || username?.trim() || "Creator";

  if (resolved) {
    return (
      <img
        src={resolved}
        alt={`${displayName} profile photo`}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className={cn("h-full w-full object-cover", imageClassName, className)}
      />
    );
  }

  const initials = creatorInitials(name, username);
  const tone = MONOGRAM_TONES[monogramToneIndex(`${username ?? ""}|${name ?? ""}`)];

  return (
    <span
      role="img"
      aria-label={`${displayName} monogram avatar`}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center overflow-hidden border border-white/10 bg-gradient-to-br font-black uppercase tracking-tight",
        tone,
        className,
        monogramClassName
      )}
    >
      <span aria-hidden="true">{initials}</span>
    </span>
  );
}
