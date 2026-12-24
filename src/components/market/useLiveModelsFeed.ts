"use client";

import * as React from "react";
import type { StripcashModel } from "@/lib/modelFilters";
import type { ModelCategoryId, ModelCategoryKey } from "@/lib/modelCategories";

export type ShelvesState = Partial<Record<ModelCategoryKey, StripcashModel[]>>;
export type CountsState = Record<ModelCategoryKey, number>;

const PAGE_SIZE = 24;

export interface CategoryFeedState {
  models: StripcashModel[];
  total: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  diagnostic: string | null;
  onLoadMore: () => void;
  onRetry: () => void;
}

interface FeedPayload {
  models?: StripcashModel[];
  shelves?: ShelvesState | null;
  counts?: CountsState;
  total?: number;
  hasMore?: boolean;
  warming?: boolean;
  error?: string;
  diagnostic?: string | null;
}

interface CategoryCacheEntry {
  models: StripcashModel[];
  total: number;
  hasMore: boolean;
}

class FeedRequestError extends Error {
  diagnostic: string | null;
  constructor(message: string, diagnostic: string | null) {
    super(message);
    this.name = "FeedRequestError";
    this.diagnostic = diagnostic;
  }
}

async function requestFeed(params: URLSearchParams, signal?: AbortSignal): Promise<FeedPayload> {
  const response = await fetch(`/api/models?${params.toString()}`, { signal });
  let payload: FeedPayload = {};
  try {
    payload = (await response.json()) as FeedPayload;
  } catch {
    payload = {};
  }
  if (!response.ok) {
    throw new FeedRequestError(
      payload.error || `Feed request failed (HTTP ${response.status})`,
      payload.diagnostic ?? null
    );
  }
  return payload;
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

export function useLiveModelsFeed({
  activeCategory,
  filter,
  value,
}: {
  activeCategory: ModelCategoryId;
  filter?: string;
  value?: string;
}) {
  const hasSearchFilter = Boolean(filter && value);

  const [shelves, setShelves] = React.useState<ShelvesState | null>(null);
  const [counts, setCounts] = React.useState<CountsState | null>(null);
  const [allCount, setAllCount] = React.useState(0);
  const [initialLoading, setInitialLoading] = React.useState(true);
  const [initialError, setInitialError] = React.useState<string | null>(null);
  const [initialDiagnostic, setInitialDiagnostic] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);

  const [categoryModels, setCategoryModels] = React.useState<StripcashModel[]>([]);
  const [categoryTotal, setCategoryTotal] = React.useState(0);
  const [categoryHasMore, setCategoryHasMore] = React.useState(false);
  const [categoryLoading, setCategoryLoading] = React.useState(false);
  const [categoryLoadingMore, setCategoryLoadingMore] = React.useState(false);
  const [categoryError, setCategoryError] = React.useState<string | null>(null);
  const [categoryDiagnostic, setCategoryDiagnostic] = React.useState<string | null>(null);
  const [categoryReloadKey, setCategoryReloadKey] = React.useState(0);

  const categoryCache = React.useRef(new Map<ModelCategoryId, CategoryCacheEntry>());
  const loadingMoreRef = React.useRef(false);
  const warmingRefreshRef = React.useRef(false);

  const filterParams = React.useMemo(() => {
    const params: Record<string, string> = {};
    if (filter && value) {
      params.filter = filter;
      params.value = value;
    }
    return params;
  }, [filter, value]);

  React.useEffect(() => {
    categoryCache.current.clear();
    loadingMoreRef.current = false;
    warmingRefreshRef.current = false;
  }, [filter, value, reloadKey]);

  React.useEffect(() => {
    const controller = new AbortController();
    let warmingTimer: ReturnType<typeof setTimeout> | undefined;
    setInitialLoading(true);
    setInitialError(null);
    setInitialDiagnostic(null);

    const params = new URLSearchParams({
      category: "all",
      shelves: "1",
      limit: String(PAGE_SIZE),
      ...filterParams,
    });

    requestFeed(params, controller.signal)
      .then((payload) => {
        if (controller.signal.aborted) return;
        setShelves(payload.shelves ?? {});
        setCounts(payload.counts ?? null);
        setAllCount(typeof payload.total === "number" ? payload.total : 0);
        setInitialDiagnostic(payload.diagnostic ?? null);

        // The server answers instantly from its seed page and keeps merging the
        // full catalog in the background; quietly refresh once it has warmed up.
        if (payload.warming && !warmingRefreshRef.current) {
          warmingRefreshRef.current = true;
          warmingTimer = setTimeout(() => {
            requestFeed(params, controller.signal)
              .then((fresh) => {
                if (controller.signal.aborted) return;
                if (fresh.shelves) setShelves(fresh.shelves ?? {});
                if (fresh.counts) setCounts(fresh.counts);
                if (typeof fresh.total === "number") setAllCount(fresh.total);
                setInitialDiagnostic(fresh.diagnostic ?? null);
              })
              .catch(() => undefined);
          }, 4000);
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setShelves(null);
        setCounts(null);
        setAllCount(0);
        setInitialError(
          error instanceof Error ? error.message : "Could not load the live models feed."
        );
        setInitialDiagnostic(error instanceof FeedRequestError ? error.diagnostic : null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setInitialLoading(false);
      });

    return () => {
      controller.abort();
      if (warmingTimer) clearTimeout(warmingTimer);
    };
  }, [filterParams, reloadKey]);

  React.useEffect(() => {
    if (activeCategory === "all") {
      setCategoryLoading(false);
      setCategoryLoadingMore(false);
      return;
    }

    const cached = categoryCache.current.get(activeCategory);
    if (cached) {
      setCategoryModels(cached.models);
      setCategoryTotal(cached.total);
      setCategoryHasMore(cached.hasMore);
      setCategoryLoading(false);
      setCategoryLoadingMore(false);
      setCategoryError(null);
      setCategoryDiagnostic(null);
      return;
    }

    const controller = new AbortController();
    setCategoryLoading(true);
    setCategoryLoadingMore(false);
    setCategoryError(null);
    setCategoryDiagnostic(null);
    setCategoryModels([]);
    setCategoryTotal(0);
    setCategoryHasMore(false);

    const params = new URLSearchParams({
      category: activeCategory,
      limit: String(PAGE_SIZE),
      offset: "0",
      ...filterParams,
    });

    requestFeed(params, controller.signal)
      .then((payload) => {
        if (controller.signal.aborted) return;
        const models = payload.models ?? [];
        const total = typeof payload.total === "number" ? payload.total : models.length;
        const hasMore = Boolean(payload.hasMore);
        setCategoryModels(models);
        setCategoryTotal(total);
        setCategoryHasMore(hasMore);
        if (payload.counts) setCounts(payload.counts);
        setCategoryDiagnostic(payload.diagnostic ?? null);
        categoryCache.current.set(activeCategory, { models, total, hasMore });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setCategoryError(
          error instanceof Error ? error.message : "Could not load this category."
        );
        setCategoryDiagnostic(error instanceof FeedRequestError ? error.diagnostic : null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setCategoryLoading(false);
      });

    return () => controller.abort();
  }, [activeCategory, filterParams, categoryReloadKey, reloadKey]);

  const loadMoreCategory = React.useCallback(() => {
    if (activeCategory === "all") return;
    if (loadingMoreRef.current) return;
    const cached = categoryCache.current.get(activeCategory);
    const current = cached?.models ?? [];
    if (!cached?.hasMore) return;

    loadingMoreRef.current = true;
    setCategoryLoadingMore(true);
    setCategoryError(null);

    const params = new URLSearchParams({
      category: activeCategory,
      limit: String(PAGE_SIZE),
      offset: String(current.length),
      ...filterParams,
    });

    requestFeed(params)
      .then((payload) => {
        const incoming = payload.models ?? [];
        const merged = mergeUnique(current, incoming);
        const total = typeof payload.total === "number" ? payload.total : cached.total;
        const hasMore = Boolean(payload.hasMore) && incoming.length > 0;
        categoryCache.current.set(activeCategory, { models: merged, total, hasMore });
        setCategoryModels(merged);
        setCategoryTotal(total);
        setCategoryHasMore(hasMore);
        setCategoryDiagnostic(payload.diagnostic ?? null);
      })
      .catch((error: unknown) => {
        setCategoryError(
          error instanceof Error ? error.message : "Could not load more rooms."
        );
        setCategoryDiagnostic(error instanceof FeedRequestError ? error.diagnostic : null);
      })
      .finally(() => {
        loadingMoreRef.current = false;
        setCategoryLoadingMore(false);
      });
  }, [activeCategory, filterParams]);

  const retryInitial = React.useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  const retryCategory = React.useCallback(() => {
    categoryCache.current.delete(activeCategory);
    setCategoryReloadKey((key) => key + 1);
  }, [activeCategory]);

  const categoryFeed: CategoryFeedState = {
    models: categoryModels,
    total: categoryTotal,
    hasMore: categoryHasMore,
    loading: categoryLoading,
    loadingMore: categoryLoadingMore,
    error: categoryError,
    diagnostic: categoryDiagnostic,
    onLoadMore: loadMoreCategory,
    onRetry: retryCategory,
  };

  return {
    shelves,
    counts,
    allCount,
    initialLoading,
    initialError,
    initialDiagnostic,
    retryInitial,
    categoryFeed,
    hasSearchFilter,
  };
}
