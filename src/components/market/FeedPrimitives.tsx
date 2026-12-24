"use client";

import * as React from "react";
import { Loader2, RefreshCw } from "lucide-react";

const GRID_CLASSES = "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4";

export function ModelCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="overflow-hidden rounded-xl border border-white/[0.07] bg-neutral-900/60"
    >
      <div className="shimmer aspect-video w-full bg-neutral-900" />
      <div className="space-y-2.5 p-3">
        <div className="shimmer h-4 w-2/3 rounded bg-neutral-800" />
        <div className="shimmer h-3 w-1/2 rounded bg-neutral-800/80" />
        <div className="flex items-center justify-between border-t border-white/5 pt-3">
          <div className="shimmer h-3 w-12 rounded bg-neutral-800/80" />
          <div className="shimmer h-6 w-20 rounded-lg bg-neutral-800/80" />
        </div>
      </div>
    </div>
  );
}

export function ModelSkeletonGrid({
  count = 8,
  label = "Loading live models",
}: {
  count?: number;
  label?: string;
}) {
  return (
    <div className={GRID_CLASSES} role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }).map((_, index) => (
        <ModelCardSkeleton key={index} />
      ))}
    </div>
  );
}

export function ModelSkeletonShelves({ rows = 2 }: { rows?: number }) {
  return (
    <div className="space-y-8" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading live models</span>
      {Array.from({ length: rows }).map((_, row) => (
        <div key={row} className="space-y-3" aria-hidden="true">
          <div className="shimmer h-5 w-32 rounded bg-neutral-900" />
          <div className="shimmer h-3 w-48 rounded bg-neutral-900/70" />
          <div className={GRID_CLASSES}>
            {Array.from({ length: 4 }).map((__, index) => (
              <ModelCardSkeleton key={index} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function LoadMoreSentinel({
  hasMore,
  loading,
  onLoadMore,
  label = "Load more rooms",
}: {
  hasMore: boolean;
  loading: boolean;
  onLoadMore: () => void;
  label?: string;
}) {
  const sentinelRef = React.useRef<HTMLDivElement | null>(null);
  const callbackRef = React.useRef(onLoadMore);

  React.useEffect(() => {
    callbackRef.current = onLoadMore;
  }, [onLoadMore]);

  React.useEffect(() => {
    if (!hasMore || loading) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          callbackRef.current();
        }
      },
      { rootMargin: "500px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading]);

  if (!hasMore) return null;

  return (
    <div className="flex flex-col items-center gap-3 pt-4">
      <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />
      <button
        type="button"
        onClick={onLoadMore}
        disabled={loading}
        className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-neutral-900/60 px-5 py-2 text-xs font-semibold text-neutral-200 transition hover:border-red-500/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Loading more rooms…
          </>
        ) : (
          <>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </>
        )}
      </button>
    </div>
  );
}
