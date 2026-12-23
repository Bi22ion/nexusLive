import Link from "next/link";
import { ChevronRight, Eye, Play } from "lucide-react";
import type { StripcashModel } from "@/lib/modelFilters";
import { roomHref } from "@/lib/roomTypes";
import { LiveStatusBadge } from "./LiveStatusBadge";

export function ModelCard({ model }: { model: StripcashModel }) {
  const modelUsername = model.username || model.displayName || model.name || "Live model";
  const modelPreview = model.previewUrl || model.avatar || model.imageUrl || model.thumbnailUrl;
  const modelTags = Array.isArray(model.tags) ? model.tags.slice(0, 2) : [];
  const isLive = model.isLive !== false;
  const modelViewers = Number(model.viewersCount ?? model.usersCount ?? 0);
  const modelSubject =
    model.subject && model.subject.toLowerCase() !== "public"
      ? model.subject
      : "Interactive live stream";

  return (
    <article className="group overflow-hidden rounded-xl border border-white/[0.07] bg-neutral-900/60 transition-colors hover:border-red-500/40">
      <Link
        href={roomHref(modelUsername)}
        className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500/60"
      >
        <div className="relative flex aspect-video items-center justify-center overflow-hidden bg-neutral-950">
          {modelPreview ? (
            <img
              src={modelPreview}
              alt={`${modelUsername} live preview`}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <span className="text-xs text-neutral-600">No preview</span>
          )}

          <span className="absolute left-2 top-2">
            <LiveStatusBadge live={isLive} />
          </span>

          <span
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all duration-200 group-hover:bg-black/25 group-hover:opacity-100 group-focus-visible:bg-black/25 group-focus-visible:opacity-100"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-neutral-950 shadow-xl">
              <Play className="ml-0.5 h-4 w-4 fill-current" />
            </span>
          </span>
        </div>

        <div className="flex flex-col p-3">
          <div className="min-w-0">
            <h4 className="truncate font-semibold text-white">{modelUsername}</h4>
            <p className="truncate text-xs text-neutral-400">{modelSubject}</p>
            {(model.resolution || model.isHd || model.isMobile || modelTags.length > 0) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {model.resolution && (
                  <span className="rounded bg-white/5 px-2 py-0.5 text-[10px] uppercase text-neutral-400">
                    {model.resolution}
                  </span>
                )}
                {!model.resolution && model.isHd && (
                  <span className="rounded bg-white/5 px-2 py-0.5 text-[10px] uppercase text-neutral-400">
                    HD
                  </span>
                )}
                {model.isMobile && (
                  <span className="rounded bg-white/5 px-2 py-0.5 text-[10px] uppercase text-neutral-400">
                    Mobile
                  </span>
                )}
                {modelTags.map((tag) => (
                  <span
                    key={tag}
                    className="max-w-full truncate rounded bg-white/5 px-2 py-0.5 text-[10px] text-neutral-400"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-2.5 text-xs text-neutral-500">
            <span className="inline-flex items-center gap-1.5" aria-label={`${modelViewers} viewers`}>
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="tabular-nums">{modelViewers.toLocaleString("en-US")}</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-red-600/15 px-2.5 py-1.5 text-[11px] font-semibold text-red-300 transition-colors group-hover:bg-red-600 group-hover:text-white">
              Open room
              <ChevronRight className="h-3 w-3" aria-hidden="true" />
            </span>
          </div>
        </div>
      </Link>
    </article>
  );
}
