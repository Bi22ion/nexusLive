"use client";

import * as React from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { FeaturedPkBattles } from "@/components/market/FeaturedPkBattles";
import { CommunityCreators } from "@/components/market/CommunityCreators";
import { LiveModelsSection } from "@/components/market/LiveModelsSection";
import {
  buildApiFilterParams,
  clientFilterModel,
  type StripcashModel,
} from "@/lib/modelFilters";
import { extractModelsArray } from "@/lib/stripcashUtils";
import {
  buildCommunityCreators,
  communityFieldsMatchFilter,
  creatorMatchesFilter,
  firstProfile,
  type CommunityCreator,
  type CommunityProfileRow,
  type CommunityStreamRow,
} from "@/lib/communityCreators";
import {
  MODEL_FEED_VARIANTS,
  mergeModelFeeds,
  resolveModelCategory,
  type ModelCategoryId,
} from "@/lib/modelCategories";

interface HomeProps {
  searchParams: Promise<{
    category?: string;
    filter?: string;
    value?: string;
  }>;
}

interface FeedVariantResult {
  ok: boolean;
  models: StripcashModel[];
  error?: string;
  diagnostic?: string | null;
}

export default function Home({ searchParams }: HomeProps) {
  const [activeCategory, setActiveCategory] = React.useState<ModelCategoryId>("all");
  const [filter, setFilter] = React.useState<string | undefined>();
  const [filterValue, setFilterValue] = React.useState<string | undefined>();

  const [liveStreams, setLiveStreams] = React.useState<CommunityStreamRow[]>([]);
  const [communityCreators, setCommunityCreators] = React.useState<CommunityCreator[]>([]);
  const [communityLoading, setCommunityLoading] = React.useState(true);

  const [models, setModels] = React.useState<StripcashModel[]>([]);
  const [modelsLoading, setModelsLoading] = React.useState(true);
  const [modelsError, setModelsError] = React.useState<string | null>(null);
  const [modelsDiagnostic, setModelsDiagnostic] = React.useState<string | null>(null);
  const [feedRetry, setFeedRetry] = React.useState(0);

  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);

  React.useEffect(() => {
    let cancelled = false;
    searchParams.then((params) => {
      if (cancelled) return;
      setFilter(params.filter);
      setFilterValue(params.value);
      setActiveCategory(resolveModelCategory(params.category));
    });
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  const handleCategoryChange = React.useCallback((next: ModelCategoryId) => {
    setActiveCategory(next);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (next === "all") url.searchParams.delete("category");
    else url.searchParams.set("category", next);
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`
    );
  }, []);

  const fetchCommunity = React.useCallback(async () => {
    if (!supabase) {
      setCommunityLoading(false);
      return;
    }

    try {
      const [profilesResult, streamsResult] = await Promise.all([
        supabase
          .from("profiles")
          .select(
            "id, username, display_name, avatar_url, role, age, ethnicity, body_type, tags, stealth_mode, is_banned"
          )
          .in("role", ["host", "model"])
          .order("created_at", { ascending: false }),
        supabase
          .from("program_schedule")
          .select(`
            id,
            host,
            status,
            title,
            category,
            is_pk,
            created_at,
            host_profile:profiles!program_schedule_host_fkey(
              id, username, avatar_url, display_name, role, age, ethnicity, body_type, tags
            )
          `)
          .eq("status", "live")
          .order("created_at", { ascending: false }),
      ]);

      let streams = (streamsResult.data ?? []) as unknown as CommunityStreamRow[];
      if (streamsResult.error) {
        // The host join can fail when the profile relation is unavailable; keep the live
        // rows so the creator rail and PK section still render.
        const { data: fallbackStreams } = await supabase
          .from("program_schedule")
          .select("id, host, status, title, category, is_pk, created_at")
          .eq("status", "live")
          .order("created_at", { ascending: false });
        streams = (fallbackStreams ?? []) as unknown as CommunityStreamRow[];
      }

      setLiveStreams(streams);
      setCommunityCreators(
        buildCommunityCreators(
          (profilesResult.data ?? []) as CommunityProfileRow[],
          streams
        )
      );
    } catch {
      // Keep the last known creator rail when a background refresh fails.
    } finally {
      setCommunityLoading(false);
    }
  }, [supabase]);

  React.useEffect(() => {
    fetchCommunity();
  }, [fetchCommunity]);

  React.useEffect(() => {
    const timer = setInterval(fetchCommunity, 15000);
    return () => clearInterval(timer);
  }, [fetchCommunity]);

  // Three same-origin feed variants keep the VR and New shelves populated in the
  // default view; the upstream online endpoint ignores gender/tag filters.
  React.useEffect(() => {
    const controller = new AbortController();

    async function loadModels() {
      setModelsLoading(true);
      setModelsError(null);
      setModelsDiagnostic(null);

      try {
        const filterParams = buildApiFilterParams({ filter, value: filterValue });
        const results: FeedVariantResult[] = await Promise.all(
          MODEL_FEED_VARIANTS.map(async (variant): Promise<FeedVariantResult> => {
            const query = new URLSearchParams({
              limit: "100",
              ...filterParams,
              ...variant,
            });
            try {
              const res = await fetch(`/api/models?${query.toString()}`, {
                signal: controller.signal,
              });
              const data: unknown = await res.json().catch(() => ({}));
              const payload =
                data && typeof data === "object" ? (data as Record<string, unknown>) : {};
              const fetched = extractModelsArray(payload);
              if (!res.ok) {
                return {
                  ok: false,
                  models: [],
                  error:
                    typeof payload.error === "string"
                      ? payload.error
                      : `Feed request failed (HTTP ${res.status})`,
                  diagnostic:
                    typeof payload.diagnostic === "string"
                      ? payload.diagnostic
                      : `HTTP ${res.status}`,
                };
              }
              return {
                ok: true,
                models: fetched,
                diagnostic:
                  typeof payload.diagnostic === "string" ? payload.diagnostic : null,
              };
            } catch (err) {
              return {
                ok: false,
                models: [],
                error:
                  err instanceof Error
                    ? err.message
                    : "Could not load the live models feed.",
                diagnostic: "Network error while contacting the same-origin feed proxy.",
              };
            }
          })
        );

        if (controller.signal.aborted) return;

        const successful = results.filter((result) => result.ok);
        const merged = mergeModelFeeds(results.map((result) => result.models));
        const filtered = merged.filter((model) =>
          clientFilterModel(model, { filter, value: filterValue })
        );

        if (successful.length === 0) {
          const failure = results.find((result) => !result.ok);
          setModels([]);
          setModelsError(failure?.error || "Could not load the live models feed.");
          setModelsDiagnostic(failure?.diagnostic || "Feed request failed");
          return;
        }

        setModels(filtered);
        setModelsDiagnostic(
          filtered.length === 0
            ? merged.length > 0
              ? `No models matched the selected filters (${merged.length} returned before local filtering).`
              : successful.find((result) => result.diagnostic)?.diagnostic ||
                "Empty response: no matching models were returned."
            : null
        );
      } catch (err) {
        if (controller.signal.aborted) return;
        setModels([]);
        setModelsError(
          err instanceof Error ? err.message : "Could not load the live models feed."
        );
        setModelsDiagnostic("Network error while contacting the same-origin feed proxy.");
      } finally {
        if (!controller.signal.aborted) setModelsLoading(false);
      }
    }

    loadModels();
    return () => controller.abort();
  }, [filter, filterValue, feedRetry]);

  const visibleCreators = React.useMemo(
    () =>
      communityCreators.filter((creator) =>
        creatorMatchesFilter(creator, filter, filterValue)
      ),
    [communityCreators, filter, filterValue]
  );

  const pkStreams = React.useMemo(
    () =>
      liveStreams.filter((stream) => {
        if (stream.is_pk !== true) return false;
        const profile = firstProfile(stream.host_profile);
        return communityFieldsMatchFilter(
          {
            age: profile?.age,
            ethnicity: profile?.ethnicity,
            bodyType: profile?.body_type,
            tags: profile?.tags,
          },
          filter,
          filterValue
        );
      }),
    [liveStreams, filter, filterValue]
  );

  const hasSearchFilter = Boolean(filter && filterValue);

  return (
    <div className="relative space-y-8 pb-16">
      <h1 className="sr-only">
        NexusLive — discover community creators and live models
      </h1>

      {hasSearchFilter && (
        <div className="flex items-center gap-3 rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-2.5">
          <span className="text-xs uppercase tracking-wider text-neutral-500">
            {filter}
          </span>
          <span className="text-sm font-bold text-white">{filterValue}</span>
          <Link
            href="/"
            className="ml-auto inline-flex items-center gap-1 rounded-full bg-white/5 px-3 py-1 text-[11px] font-semibold text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-3 w-3" aria-hidden="true" />
            Clear
          </Link>
        </div>
      )}

      <CommunityCreators creators={visibleCreators} loading={communityLoading} />

      <LiveModelsSection
        models={models}
        loading={modelsLoading}
        error={modelsError}
        diagnostic={modelsDiagnostic}
        activeCategory={activeCategory}
        onCategoryChange={handleCategoryChange}
        hasSearchFilter={hasSearchFilter}
        onRetry={() => setFeedRetry((attempt) => attempt + 1)}
      />

      {pkStreams.length > 0 && (
        <section aria-labelledby="live-pk-heading">
          <div className="mb-3 flex items-center gap-2">
            <span className="h-4 w-1 rounded-full bg-red-600" aria-hidden="true" />
            <h2
              id="live-pk-heading"
              className="text-sm font-bold uppercase tracking-tight text-white"
            >
              Live PK Battles
            </h2>
          </div>
          <FeaturedPkBattles initialData={pkStreams as any} />
        </section>
      )}
    </div>
  );
}
