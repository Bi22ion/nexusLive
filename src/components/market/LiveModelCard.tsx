"use client";

import type { ReactNode } from "react";
import { Eye, Heart, Play } from "lucide-react";
import type { StripcashModel } from "@/lib/modelFilters";
import { previewFor } from "@/lib/stripcashUtils";
import { useLiveFavorites } from "@/components/live/LiveFavorites";

export function LiveModelCard({
  model,
  onWatch,
}: {
  model: StripcashModel;
  onWatch: (model: StripcashModel) => void;
}) {
  const favorites = useLiveFavorites();
  const username = model.username || model.displayName || model.name || "Live model";
  const preview = previewFor(model);
  const viewers = model.viewersCount || model.usersCount || 0;
  const favorited = favorites.has(username);

  return (
    <article
      className="group cursor-pointer overflow-hidden rounded-2xl border border-rose-500/20 bg-[#170C1D] shadow-[0_16px_40px_rgba(0,0,0,0.35)] backdrop-blur-xl transition duration-300 hover:border-rose-500/60"
      onClick={() => onWatch(model)}
    >
      <div className="relative aspect-[4/5] overflow-hidden bg-[#070409]">
        {preview ? (
          <img
            src={preview}
            alt={username}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-rose-950 via-[#170C1D] to-[#070409]" />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070409] via-[#070409]/15 to-transparent" />

        <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow-[0_0_16px_rgba(225,29,72,0.65)]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
            Live
          </span>
        </div>

        <div className="absolute right-2.5 top-2.5 flex items-center gap-1">
          {model.isHd && <GoldBadge>HD</GoldBadge>}
          {model.isVr && <GoldBadge>VR</GoldBadge>}
          {model.isNew && <GoldBadge>NEW</GoldBadge>}
          <button
            type="button"
            aria-label={favorited ? "Remove favorite" : "Save favorite"}
            onClick={(event) => {
              event.stopPropagation();
              favorites.toggle(username);
            }}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-black/45 text-white backdrop-blur-md transition hover:border-rose-400/60"
          >
            <Heart className={`h-3.5 w-3.5 ${favorited ? "fill-rose-400 text-rose-300" : ""}`} />
          </button>
        </div>

        <div className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/50 px-2 py-1 text-[11px] text-white backdrop-blur-md">
          <Eye className="h-3.5 w-3.5 text-amber-200" />
          <span className="tabular-nums">{viewers.toLocaleString()}</span>
        </div>

        <div className="absolute inset-0 flex items-center justify-center bg-[#070409]/35 opacity-0 transition duration-300 group-hover:opacity-100">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onWatch(model);
            }}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-rose-600 via-pink-600 to-fuchsia-800 px-4 py-2 text-xs font-bold uppercase tracking-[0.16em] text-white shadow-[0_0_24px_rgba(225,29,72,0.45)]"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Watch Live
          </button>
        </div>
      </div>

      <div className="space-y-1 px-3 py-3">
        <h3 className="truncate text-sm font-semibold text-white">{username}</h3>
        <p className="truncate text-[11px] text-rose-100/55">{model.subject || "Live now"}</p>
      </div>
    </article>
  );
}

function GoldBadge({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full border border-amber-300/40 bg-amber-400/90 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#3b2603]">
      {children}
    </span>
  );
}
