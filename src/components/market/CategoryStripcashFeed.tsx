"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRight, Eye, Play, RefreshCw } from "lucide-react";
import { clientFilterModel, type StripcashModel } from "@/lib/modelFilters";
import { resolveModelCategory, type ModelCategoryId } from "@/lib/modelCategories";
import { roomHref } from "@/lib/roomTypes";
import { LoadMoreSentinel, ModelSkeletonGrid } from "./FeedPrimitives";
import { ModelPreview } from "./ModelPreview";

const PAGE_SIZE = 24;

interface CategoryStripcashFeedProps {
  categoryName: string;
  apiParams: Record<string, string>;
}

interface FeedPayload {
  models?: StripcashModel[];
  total?: number;
  hasMore?: boolean;
  error?: string;
  diagnostic?: string | null;
}

function categoryFromApiParams(apiParams: Record<string, string>): ModelCategoryId {
  if (apiParams.isVr === "true") return "vr";
  if (apiParams.isNew === "true") return "new";
  if ((apiParams.tags ?? "").toLowerCase().includes("bdsm")) return "bdsm";
  if (apiParams.gender) return resolveModelCategory(apiParams.gender);
  return "all";
}

function clientCategoryFor(categoryName: string): string | undefined {
  const name = categoryName.toLowerCase();
  if (name.includes("vr")) return "vr";
  if (name.includes("new")) return "new";
  if (name.includes("bdsm")) return "bdsm";
  if (name.includes("ticket")) return "tickets";
  if (name.includes("ukrainian")) return "ukrainian";
  return undefined;
}

function modelKey(model: StripcashModel): string {
  return String(model.username ?? model.id ?? "").trim().toLowerCase();
}

function mergeUnique(base: StripcashModel[], incoming: StripcashModel[]): StripcashModel[] {
  const seen = new Set(base.map(modelKey));
  const merged = [...base];
  for (const model of incoming) {
    const key = modelKey(model);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(model);
  }
  return merged;
}

export function CategoryStripcashFeed({
  categoryName,
  apiParams,
}: CategoryStripcashFeedProps) {
  const paramsKey = JSON.stringify(apiParams);
  const [models, setModels] = React.useState<StripcashModel[]>([]);
  const [total, setTotal] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const loadingMoreRef = React.useRef(false);

  React.useEffect(() => {
    const controller = new AbortController();
    const params = JSON.parse(paramsKey) as Record<string, string>;
    const category = categoryFromApiParams(params);
    const clientCategory = clientCategoryFor(categoryName);
    setLoading(true);
    setError(null);
    setModels([]);
    setTotal(0);
    setHasMore(false);

    const query = new URLSearchParams({
      category,
      limit: String(PAGE_SIZE),
      offset: "0",
    });

    fetch(`/api/models?${query.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        const payload = (await response.json().catch(() => ({}))) as FeedPayload;
        if (!response.ok) {
          throw new Error(payload.error || `Feed request failed (HTTP ${response.status})`);
        }
        if (controller.signal.aborted) return;
        const list = Array.isArray(payload.models) ? payload.models : [];
        const filtered = clientCategory
          ? list.filter((model) => clientFilterModel(model, { category: clientCategory }))
          : list;
        const resetToAll = Boolean(clientCategory) && filtered.length === 0;
        setModels(resetToAll ? list : filtered);
        setTotal(
          resetToAll
            ? typeof payload.total === "number"
              ? payload.total
              : list.length
            : filtered.length
        );
        setHasMore(Boolean(payload.hasMore) && !resetToAll);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Could not load this category.");
        setModels([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [paramsKey, categoryName, reloadKey]);

  const loadMore = React.useCallback(() => {
    if (loadingMoreRef.current || !hasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setError(null);

    const params = JSON.parse(paramsKey) as Record<string, string>;
    const category = categoryFromApiParams(params);
    const query = new URLSearchParams({
      category,
      limit: String(PAGE_SIZE),
      offset: String(models.length),
    });

    fetch(`/api/models?${query.toString()}`)
      .then(async (response) => {
        const payload = (await response.json().catch(() => ({}))) as FeedPayload;
        if (!response.ok) {
          throw new Error(payload.error || `Feed request failed (HTTP ${response.status})`);
        }
        const incoming = Array.isArray(payload.models) ? payload.models : [];
        setModels((current) => mergeUnique(current, incoming));
        if (typeof payload.total === "number") setTotal(payload.total);
        setHasMore(Boolean(payload.hasMore) && incoming.length > 0);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Could not load more rooms.");
      })
      .finally(() => {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      });
  }, [paramsKey, models.length, hasMore]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-bold uppercase tracking-tight text-white">
          {categoryName} Models Feed
        </h2>
        <p className="text-xs text-neutral-500">
          Open any live room to watch, chat, and tip.
          {!loading && models.length > 0 && (
            <span className="ml-1 text-neutral-600">
              Showing {models.length.toLocaleString("en-US")} of{" "}
              {Math.max(total, models.length).toLocaleString("en-US")} live rooms.
            </span>
          )}
        </p>
      </div>

      {loading ? (
        <ModelSkeletonGrid count={8} label={`Loading ${categoryName} models`} />
      ) : error && models.length === 0 ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-dashed border-white/[0.08] bg-neutral-900/20 px-4 py-14 text-center"
        >
          <p className="text-sm font-bold uppercase tracking-widest text-neutral-300">
            Could not load {categoryName} models
          </p>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-neutral-500">{error}</p>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-500"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry feed
          </button>
        </div>
      ) : models.length > 0 ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {models.map((model, idx) => {
              const modelUsername =
                model.username || model.displayName || model.name || "Live model";
              const modelViewers = Number(model.viewersCount ?? model.usersCount ?? 0);
              const modelSubject =
                model.subject && model.subject.toLowerCase() !== "public"
                  ? model.subject
                  : "Interactive live stream";

              return (
                <article
                  key={model.id || idx}
                  className="group overflow-hidden rounded-xl border border-white/[0.07] bg-neutral-900/60 transition-colors hover:border-red-500/40"
                >
                  <Link
                    href={roomHref(modelUsername)}
                    className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500/60"
                  >
                    <div className="relative flex aspect-video items-center justify-center overflow-hidden bg-neutral-950">
                      <ModelPreview
                        model={model}
                        alt={`${modelUsername} live preview`}
                        eager={idx < 4}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                      />

                      <span className="absolute left-2 top-2 rounded-md bg-red-600 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                        Live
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
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-2.5 text-xs text-neutral-500">
                        <span
                          className="inline-flex items-center gap-1.5"
                          aria-label={`${modelViewers} viewers`}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="tabular-nums">
                            {modelViewers.toLocaleString("en-US")}
                          </span>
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
            })}
          </div>

          {loadingMore && <ModelSkeletonGrid count={4} label="Loading more rooms" />}
          {error && models.length > 0 && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-center gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-xs text-amber-200"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={loadMore}
                className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-white/20"
              >
                Try again
              </button>
            </div>
          )}
          <LoadMoreSentinel
            hasMore={hasMore}
            loading={loadingMore}
            onLoadMore={loadMore}
            label={`Load more ${categoryName.toLowerCase()} rooms`}
          />
        </>
      ) : (
        <div className="rounded-2xl border border-dashed border-white/[0.08] bg-neutral-900/20 py-16 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-neutral-800">
            <span className="h-2 w-2 animate-pulse rounded-full bg-neutral-600" />
          </div>
          <p className="text-sm font-bold uppercase tracking-widest text-neutral-500">
            No models currently online in {categoryName}
          </p>
          <p className="mt-2 text-xs text-neutral-600">
            Check back soon or browse other categories
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex items-center gap-1 rounded-full bg-white/5 px-4 py-1.5 text-xs font-semibold text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            Back to Home
          </Link>
        </div>
      )}
    </div>
  );
}
