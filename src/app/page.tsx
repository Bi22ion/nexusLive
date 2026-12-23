"use client";

import * as React from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { FeaturedPkBattles } from "@/components/market/FeaturedPkBattles";
import { StreamGrid } from "@/components/market/StreamGrid";
import { Loader2, X, Globe, Users, Play, AlertCircle, RefreshCw, Eye, ChevronRight } from "lucide-react";
import {
  buildApiFilterParams,
  clientFilterModel,
  type StripcashModel,
} from "@/lib/modelFilters";
import { extractModelsArray } from "@/lib/stripcashUtils";
import { roomHref } from "@/lib/roomTypes";

interface HomeProps {
  searchParams: Promise<{
    category?: string;
    filter?: string;
    value?: string;
  }>;
}

const CATEGORY_TABS = ["All", "Solo", "Couple", "BDSM", "VR Cams"] as const;

export default function Home({ searchParams }: HomeProps) {
  const [category, setCategory] = React.useState<string | undefined>();
  const [filter, setFilter] = React.useState<string | undefined>();
  const [filterValue, setFilterValue] = React.useState<string | undefined>();
  const [liveStreams, setLiveStreams] = React.useState<any[]>([]);
  const [globalModels, setGlobalModels] = React.useState<StripcashModel[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [globalLoading, setGlobalLoading] = React.useState(true);
  const [globalError, setGlobalError] = React.useState<string | null>(null);
  const [globalDiagnostic, setGlobalDiagnostic] = React.useState<string | null>(null);
  const [feedRetry, setFeedRetry] = React.useState(0);

  const [feedSource, setFeedSource] = React.useState<"community" | "global">("global");

  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);

  const activeFilter = React.useMemo(
    () => ({ filter, value: filterValue, category }),
    [filter, filterValue, category]
  );

  React.useEffect(() => {
    searchParams.then((params) => {
      setCategory(params.category);
      setFilter(params.filter);
      setFilterValue(params.value);
    });
  }, [searchParams]);

  // The same-origin route keeps Stripcash credentials server-side and avoids browser CORS.
  React.useEffect(() => {
    const controller = new AbortController();
    async function fetchStripcashModels() {
      setGlobalLoading(true);
      setGlobalError(null);
      setGlobalDiagnostic(null);
      try {
        const apiParams = buildApiFilterParams(activeFilter);
        const query = new URLSearchParams({ limit: "24", ...apiParams });
        const res = await fetch(`/api/models?${query.toString()}`, { signal: controller.signal });
        const data: unknown = await res.json().catch(() => ({}));
        const payload = data && typeof data === "object" ? data as Record<string, unknown> : {};
        const models = extractModelsArray(payload);
        if (!res.ok) {
          const errorMessage = typeof payload.error === "string" ? payload.error : `Feed request failed (HTTP ${res.status})`;
          setGlobalModels([]);
          setGlobalError(errorMessage);
          setGlobalDiagnostic(typeof payload.diagnostic === "string" ? payload.diagnostic : `HTTP ${res.status}`);
          return;
        }

        const filtered = models.filter((model) => clientFilterModel(model, activeFilter));
        setGlobalModels(filtered);
        setGlobalDiagnostic(
          filtered.length === 0
            ? models.length > 0
              ? `No models matched the selected filters (${models.length} returned before local filtering).`
              : typeof payload.diagnostic === "string"
                ? payload.diagnostic
                : "Empty response: no matching models were returned."
            : null
        );
      } catch (err) {
        if (controller.signal.aborted) return;
        setGlobalModels([]);
        setGlobalError(err instanceof Error ? err.message : "Could not load the Stripcash models feed.");
        setGlobalDiagnostic("Network error while contacting the same-origin feed proxy.");
      } finally {
        if (!controller.signal.aborted) setGlobalLoading(false);
      }
    }

    fetchStripcashModels();
    return () => controller.abort();
  }, [activeFilter, feedRetry]);

  const fetchLiveStreams = React.useCallback(async () => {
    if (!supabase) {
      setLiveStreams([]);
      setLoading(false);
      return;
    }

    let query = supabase
      .from("program_schedule")
      .select(`
        *,
        host_profile:profiles!program_schedule_host_fkey(
          id, username, avatar_url, display_name, age, ethnicity, body_type, tags
        )
      `)
      .eq("status", "live")
      .order("created_at", { ascending: false });

    if (category && category !== "all") {
      if (category === "solo") {
        query = query.eq("is_pk", false);
      } else {
        query = query.eq("category", category);
      }
    }

    const { data, error } = await query;
    if (!error && data) {
      setLiveStreams(data);
      setLoading(false);
      return;
    }

    const { data: fallbackData } = await supabase
      .from("program_schedule")
      .select("*")
      .eq("status", "live")
      .order("created_at", { ascending: false });
    setLiveStreams(fallbackData ?? []);
    setLoading(false);
  }, [category, supabase]);

  React.useEffect(() => {
    fetchLiveStreams();
  }, [fetchLiveStreams]);

  React.useEffect(() => {
    const timer = setInterval(fetchLiveStreams, 15000);
    return () => clearInterval(timer);
  }, [fetchLiveStreams]);

  const applyClientFilter = (stream: any): boolean => {
    if (!filter || !filterValue) return true;
    const profile = stream.host_profile && !Array.isArray(stream.host_profile)
      ? stream.host_profile
      : Array.isArray(stream.host_profile)
        ? stream.host_profile[0]
        : null;

    const v = filterValue.toLowerCase();

    if (filter === "Age") {
      const range = mapAgeToRangeLocal(filterValue);
      if (range && profile?.age != null) {
        const age = Number(profile.age);
        return age >= range[0] && age <= range[1];
      }
      return true;
    }

    if (filter === "Ethnicity") {
      const eth = (profile?.ethnicity ?? "").toLowerCase();
      return eth.includes(v);
    }

    if (filter === "Body Type") {
      const bt = (profile?.body_type ?? "").toLowerCase();
      return bt.includes(v);
    }

    if (filter === "Tags") {
      const tags = Array.isArray(profile?.tags) ? profile.tags : [];
      return tags.some((t: string) => t.toLowerCase().includes(v));
    }

    return true;
  };

  const filteredStreams = liveStreams.filter(applyClientFilter);
  const pkStreams = filteredStreams.filter((s) => s.is_pk === true) || [];
  const soloStreams = filteredStreams.filter((s) => s.is_pk !== true) || [];

  const hasActiveFilter = !!(filter && filterValue) || !!category;

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-neutral-500">
          <Loader2 className="h-7 w-7 animate-spin" />
          <span className="text-xs uppercase tracking-[0.2em]">Loading live streams</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-16 relative">
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFeedSource("global")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all ${
              feedSource === "global"
                ? "bg-purple-500/15 text-purple-400 border border-purple-500/30"
                : "bg-neutral-900/40 text-neutral-400 border border-white/[0.06] hover:text-neutral-200"
            }`}
          >
            <Globe className="h-4 w-4" />
            Stripcash Models Feed ({globalModels.length})
          </button>

          <button
            onClick={() => setFeedSource("community")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all ${
              feedSource === "community"
                ? "bg-red-500/15 text-red-400 border border-red-500/30"
                : "bg-neutral-900/40 text-neutral-400 border border-white/[0.06] hover:text-neutral-200"
            }`}
          >
            <Users className="h-4 w-4" />
            Community Creators ({soloStreams.length})
          </button>
        </div>

        {feedSource === "community" && (
          <Link
            href="/studio"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition"
          >
            Start Streaming
          </Link>
        )}
      </div>

      {filter && filterValue && (
        <div className="flex items-center gap-3 rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-2.5">
          <span className="text-xs uppercase tracking-wider text-neutral-500">
            {filter}
          </span>
          <span className="text-sm font-bold text-white">{filterValue}</span>
          <Link
            href="/"
            className="ml-auto inline-flex items-center gap-1 rounded-full bg-white/5 px-3 py-1 text-[11px] font-semibold text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-3 w-3" />
            Clear
          </Link>
        </div>
      )}

      {feedSource === "global" ? (
        <section className="space-y-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-lg font-bold uppercase tracking-tight text-white">
              {hasActiveFilter
                ? `${filterValue || category || ""} Models`
                : "Stripcash Verified Models Feed"}
            </h1>
            <p className="text-xs text-neutral-500">
              {hasActiveFilter
                ? `Showing models matching your ${filterValue || category} filter`
                : "Open any live card to enter its room, chat, and tip"}
            </p>
          </div>

          {globalLoading ? (
            <div className="flex min-h-[400px] items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-purple-500" />
            </div>
          ) : globalModels.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {globalModels.map((model: StripcashModel, idx: number) => {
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
                  <article
                    key={model.id || `${modelUsername}-${idx}`}
                    className="group overflow-hidden rounded-xl border border-white/[0.07] bg-neutral-900/60 transition-colors hover:border-red-500/40"
                  >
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
                            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <span className="text-xs text-neutral-600">No preview</span>
                        )}

                        <span
                          className={`absolute left-2 top-2 rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white ${
                            isLive ? "animate-pulse bg-red-600" : "bg-neutral-800 text-neutral-300"
                          }`}
                        >
                          {isLive ? "Live" : "Offline"}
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
                                <span key={tag} className="max-w-full truncate rounded bg-white/5 px-2 py-0.5 text-[10px] text-neutral-400">
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-2.5 text-xs text-neutral-500">
                          <span className="inline-flex items-center gap-1.5" aria-label={`${modelViewers} viewers`}>
                            <Eye className="h-3.5 w-3.5" />
                            <span className="tabular-nums">{modelViewers.toLocaleString("en-US")}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-red-600/15 px-2.5 py-1.5 text-[11px] font-semibold text-red-300 transition-colors group-hover:bg-red-600 group-hover:text-white">
                            Open room
                            <ChevronRight className="h-3 w-3" />
                          </span>
                        </div>
                      </div>
                    </Link>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/[0.08] bg-neutral-900/20 py-16 px-4 text-center" role="status" aria-live="polite">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-neutral-800">
                {globalError ? <AlertCircle className="h-5 w-5 text-amber-400" /> : <span className="h-2 w-2 animate-pulse rounded-full bg-neutral-600" />}
              </div>
              <p className="text-sm font-bold uppercase tracking-widest text-neutral-300">
                {globalError
                  ? "Stripcash feed could not load"
                  : hasActiveFilter
                    ? `No models currently online in ${filterValue || category}`
                    : "No active Stripcash models available"}
              </p>
              <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-neutral-500">
                {globalError
                  ? globalError.includes("STRIPCASH_USER_ID")
                    ? "Set STRIPCASH_USER_ID in Vercel Settings → Environment Variables for this project and deployment environment, then redeploy. Keep it server-side; NEXT_PUBLIC_ is not required."
                    : "Check the feed status below, then retry. If this continues, verify the Stripcash API configuration and selected endpoint."
                  : hasActiveFilter
                    ? "The current filters may be too strict. Clear them to check the full live feed."
                    : "No matching rooms were returned. Confirm your Stripcash userId and check again shortly."}
              </p>
              {globalDiagnostic && (
                <p className="mx-auto mt-2 max-w-xl break-words font-mono text-[11px] text-neutral-600">
                  Feed status: {globalDiagnostic}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setFeedRetry((attempt) => attempt + 1)}
                  disabled={globalLoading}
                  className="inline-flex items-center gap-2 rounded-lg bg-purple-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry feed
                </button>
                {hasActiveFilter && (
                  <Link
                    href="/"
                    className="inline-flex items-center gap-1 rounded-full bg-white/5 px-4 py-2 text-xs font-semibold text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-3 w-3" />
                    Clear filter
                  </Link>
                )}
              </div>
            </div>
          )}
        </section>
      ) : (
        <>
          {pkStreams.length > 0 && (
            <section>
              <div className="mb-3 flex items-center gap-2">
                <span className="h-4 w-1 rounded-full bg-red-600" />
                <h2 className="text-sm font-bold uppercase tracking-tight text-white">
                  Live PK Battles
                </h2>
              </div>
              <FeaturedPkBattles initialData={pkStreams} />
            </section>
          )}

          <section>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h1 className="text-lg font-bold uppercase tracking-tight text-white">
                  {filter && filterValue ? filterValue : "Recommended For You"}
                </h1>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Real-time feeds from active community creators
                </p>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {CATEGORY_TABS.map((tab) => {
                  const cat = tab.toLowerCase();
                  const isActive = !category || category === cat || (category === "all" && tab === "All");
                  const href = tab === "All"
                    ? (filter && filterValue ? `/?filter=${encodeURIComponent(filter)}&value=${encodeURIComponent(filterValue)}` : "/")
                    : `?category=${cat}${filter && filterValue ? `&filter=${encodeURIComponent(filter)}&value=${encodeURIComponent(filterValue)}` : ""}`;
                  return (
                    <a
                      key={tab}
                      href={href}
                      className={`whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-all ${
                        isActive
                          ? "border-red-500/40 bg-red-500/10 text-red-400"
                          : "border-white/[0.06] bg-neutral-900/40 text-neutral-400 hover:border-white/10 hover:text-neutral-200"
                      }`}
                    >
                      {tab}
                    </a>
                  );
                })}
              </div>
            </div>

            {soloStreams.length > 0 ? (
              <StreamGrid initialData={soloStreams} />
            ) : (
              <div className="rounded-2xl border border-dashed border-white/[0.08] bg-neutral-900/20 py-16 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-neutral-800">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-neutral-600" />
                </div>
                <p className="text-sm font-bold uppercase tracking-widest text-neutral-500">
                  {filter && filterValue ? "No matching streams for this filter" : "No live rooms active"}
                </p>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function mapAgeToRangeLocal(value: string): [number, number] | null {
  const v = value.toLowerCase();
  if (v.includes("18")) return [18, 21];
  if (v.includes("22") || v.includes("young")) return [22, 29];
  if (v.includes("milf") || v.includes("mature")) return [30, 99];
  return null;
}
