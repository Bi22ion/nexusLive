import Link from "next/link";
import { ArrowUpRight, Radio, Video } from "lucide-react";
import type { CommunityCreator } from "@/lib/communityCreators";
import { cn } from "@/lib/cn";
import { LiveStatusBadge } from "./LiveStatusBadge";

interface CommunityCreatorsProps {
  creators: CommunityCreator[];
  loading: boolean;
}

function initialsFor(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "NL";
}

function roleLabel(creator: CommunityCreator): string {
  if (creator.isLive) return creator.liveCategory || "Live now";
  if (creator.role === "model") return "Community model";
  if (creator.role === "host") return "Community host";
  return "Community creator";
}

export function CommunityCreators({ creators, loading }: CommunityCreatorsProps) {
  const liveCount = creators.filter((creator) => creator.isLive).length;
  const hasCreators = creators.length > 0;

  return (
    <section aria-labelledby="community-creators-heading" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-red-600/15 text-red-400">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <h2
              id="community-creators-heading"
              className="text-lg font-bold uppercase tracking-tight text-white"
            >
              Community Creators
            </h2>
            {!loading && (
              <span className="rounded-full border border-white/[0.08] bg-neutral-900/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                <span className="text-emerald-400">{liveCount} live</span>
                {" · "}
                {creators.length} total
              </span>
            )}
          </div>
          <p className="text-xs text-neutral-500">
            Everyone on NexusLive in one rail — green glowing rooms are live right now, offline creators are still one tap away.
          </p>
        </div>

        <Link
          href="/studio"
          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500"
        >
          <Video className="h-3.5 w-3.5" aria-hidden="true" />
          Start streaming
        </Link>
      </div>

      {loading && !hasCreators ? (
        <div aria-hidden="true" className="flex gap-3 overflow-hidden">
          {Array.from({ length: 7 }).map((_, index) => (
            <div
              key={index}
              className="h-[232px] w-[150px] shrink-0 animate-pulse rounded-2xl border border-white/[0.06] bg-neutral-900/60 motion-reduce:animate-none sm:w-[162px]"
            />
          ))}
        </div>
      ) : hasCreators ? (
        <ul
          aria-label="Community creators"
          className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2 [scrollbar-width:thin]"
        >
          {creators.map((creator) => (
            <li key={creator.id} className="w-[150px] shrink-0 sm:w-[162px]">
              <CreatorCard creator={creator} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-2xl border border-dashed border-white/[0.08] bg-neutral-900/20 px-4 py-8 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-neutral-500">
            No community creators yet
          </p>
          <Link
            href="/studio"
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500"
          >
            Be the first to go live
          </Link>
        </div>
      )}
    </section>
  );
}

function CreatorCard({ creator }: { creator: CommunityCreator }) {
  return (
    <Link
      href={creator.href}
      aria-label={`${creator.displayName}, ${creator.isLive ? "live now" : "offline"}`}
      title={creator.isLive && creator.liveTitle ? creator.liveTitle : undefined}
      className="group block overflow-hidden rounded-2xl border border-white/[0.07] bg-neutral-900/60 transition-colors hover:border-red-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60"
    >
      <div className="relative aspect-[4/5] overflow-hidden bg-neutral-950">
        {creator.avatarUrl ? (
          <img
            src={creator.avatarUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className={cn(
              "h-full w-full object-cover transition duration-500",
              creator.isLive
                ? "group-hover:scale-[1.04]"
                : "brightness-[.6] saturate-[.5] group-hover:scale-[1.02] group-hover:brightness-90 group-hover:saturate-100"
            )}
          />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-full w-full items-center justify-center bg-gradient-to-br from-neutral-800 to-neutral-950 text-xl font-black text-neutral-600"
          >
            {initialsFor(creator.displayName)}
          </div>
        )}

        <span className="absolute left-2 top-2">
          <LiveStatusBadge live={creator.isLive} />
        </span>

        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/70 to-transparent px-2.5 pb-2 pt-8">
          <p className="truncate text-xs font-bold text-white">{creator.displayName}</p>
          <p className="truncate text-[10px] text-neutral-400">@{creator.username}</p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 px-2.5 py-2">
        <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
          {roleLabel(creator)}
        </span>
        <ArrowUpRight
          className="h-3.5 w-3.5 shrink-0 text-neutral-600 transition-colors group-hover:text-red-400"
          aria-hidden="true"
        />
      </div>
    </Link>
  );
}
