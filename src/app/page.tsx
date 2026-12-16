"use client";

import * as React from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { FeaturedPkBattles } from "@/components/market/FeaturedPkBattles";
import { StreamGrid } from "@/components/market/StreamGrid";
import { Loader2, X, Globe, Users, Play } from "lucide-react";
import {
  buildApiFilterParams,
  isUnderageAgeLabel,
  matchesLiveSearch,
  type StripcashModel,
} from "@/lib/modelFilters";
import { extractModelsArray, buildAffiliateUrl } from "@/lib/stripcashUtils";
import { StripcashModelPlayer } from "@/components/live/StripcashModelPlayer";
import { loadActiveModel } from "@/lib/activeModel";

interface HomeProps {
  searchParams: Promise<{
    category?: string;
    filter?: string;
    value?: string;
    q?: string;
    model?: string;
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
  const [globalLoading, setGlobalLoading] = React.useState(false);

  const [feedSource, setFeedSource] = React.useState<"community" | "global">("global");
  const [activePlayerModel, setActivePlayerModel] = React.useState<StripcashModel | null>(null);
  const [search, setSearch] = React.useState("");
  const [requestedModel, setRequestedModel] = React.useState<string>();
  const restoredModel = React.useRef(false);

  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);

  const activeFilter = React.useMemo(
    () => ({ filter, value: filterValue, category }),
    [filter, filterValue, category]
  );

  React.useEffect(() => {
    let active = true;
    Promise.resolve(searchParams).then((params) => {
      if (!active || !params) return;
      const blocked = params.value ? isUnderageAgeLabel(params.value) : false;
      setCategory(params.category);
      setFilter(blocked ? undefined : params.filter);
      setFilterValue(blocked ? undefined : params.value);
      if (params.q) setSearch(params.q);
      if (params.model) setRequestedModel(params.model);
    });
    return () => {
      active = false;
    };
  }, [searchParams]);

  React.useEffect(() => {
    const onSearch = (event: Event) => {
      setSearch((event as CustomEvent<string>).detail ?? "");
    };
    window.addEventListener("nexuslive-search", onSearch);
    return () => window.removeEventListener("nexuslive-search", onSearch);
  }, []);

  React.useEffect(() => {
    async function fetchLiveModels() {
      setGlobalLoading(true);
      try {
        const apiParams = buildApiFilterParams(activeFilter);
        const query = new URLSearchParams({ limit: "60", ...apiParams });
        const res = await fetch(`/api/models?${query.toString()}`);
        if (!res.ok) throw new Error(`API returned ${res.status}`);
        const data = await res.json();
        const models = extractModelsArray(data);
        setGlobalModels(Array.isArray(models) ? models : []);
      } catch (err) {
        console.error("Failed to fetch live models:", err);
        setGlobalModels([]);
      } finally {
        setGlobalLoading(false);
      }
    }

    fetchLiveModels();
  }, [activeFilter]);

  React.useEffect(() => {
    if (restoredModel.current || !requestedModel || globalLoading) return;
    const wanted = requestedModel.toLowerCase();
    const match = globalModels.find((model) => {
      const name = (model.username || model.displayName || model.name || "").toLowerCase();
      return name === wanted;
    });
    const stored = loadActiveModel();
    if (match) {
      restoredModel.current = true;
      setActivePlayerModel(match);
      return;
    }
    if (stored && stored.username.toLowerCase() === wanted) {
      restoredModel.current = true;
      setActivePlayerModel({
        username: stored.username,
        displayName: stored.label,
        roomUrl: stored.roomUrl,
      });
    }
  }, [globalLoading, globalModels, requestedModel]);

  const fetchLiveStreams = React.useCallback(async () => {
    if (!supabase) return;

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
      if (isUnderageAgeLabel(filterValue)) return true;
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

  const visibleModels = globalModels.filter((model) => matchesLiveSearch(model, search));
  const filteredStreams = liveStreams.filter(applyClientFilter);
  const pkStreams = filteredStreams.filter((s) => s.is_pk === true) || [];
  const soloStreams = filteredStreams.filter((s) => s.is_pk !== true) || [];

  const hasActiveFilter = !!(filter && filterValue) || !!category;

  return (
    <div className="space-y-8 pb-16 relative">
      {activePlayerModel && (
        <StripcashModelPlayer
          model={activePlayerModel}
          affiliateUrl={buildAffiliateUrl(activePlayerModel)}
          models={globalModels}
          onSelectModel={setActivePlayerModel}
          onClose={() => setActivePlayerModel(null)}
        />
      )}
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
            Live Models ({globalModels.length})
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
                : "Live Models"}
            </h1>
            <p className="text-xs text-neutral-500">
              {hasActiveFilter
                ? `Showing models matching your ${filterValue || category} filter`
                : "Click any model card to watch live instantly in an on-site player window"}
            </p>
          </div>

          {globalLoading ? (
            <div className="flex min-h-[400px] items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-purple-500" />
            </div>
          ) : visibleModels.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {visibleModels.map((model: StripcashModel, idx: number) => {
                const modelUsername = model.username || model.displayName || model.name;
                const modelPreview = model.previewUrl || model.avatar || model.imageUrl || model.thumbnailUrl;

                return (
                  <div key={model.id || idx} className="bg-neutral-900 rounded-xl overflow-hidden border border-purple-500/20 flex flex-col">
                    <div className="relative aspect-video bg-neutral-950 flex items-center justify-center overflow-hidden group">
                      {modelPreview ? (
                        <img src={modelPreview} alt={modelUsername} className="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
                      ) : (
                        <span className="text-xs text-neutral-600">No Preview</span>
                      )}
                      <span className="absolute top-2 left-2 bg-red-600 text-xs px-2 py-0.5 rounded font-bold text-white animate-pulse">
                        LIVE
                      </span>
                      <button
                        onClick={() => setActivePlayerModel(model)}
                        className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2 text-white font-bold text-xs uppercase tracking-wider"
                      >
                        <Play className="h-8 w-8 p-2 rounded-full bg-purple-600 text-white fill-white shadow-lg" />
                      </button>
                    </div>
                    <div className="p-3 flex flex-col flex-1 justify-between">
                      <div>
                        <h4 className="text-white font-semibold">{modelUsername}</h4>
                        <p className="text-xs text-neutral-400 truncate">{model.subject || "Interactive Live Stream"}</p>
                      </div>
                      <div className="flex justify-between items-center mt-3 pt-2 border-t border-white/5 text-xs text-neutral-500">
                        <span>👁 {model.viewersCount || model.usersCount || 0}</span>
                        <button
                          onClick={() => setActivePlayerModel(model)}
                          className="bg-purple-600 hover:bg-purple-500 text-white px-3 py-1 rounded-lg font-medium transition flex items-center gap-1"
                        >
                          <Play className="h-3 w-3 fill-current" /> Watch Live
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/[0.08] bg-neutral-900/20 py-16 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-neutral-800">
                <span className="h-2 w-2 animate-pulse rounded-full bg-neutral-600" />
              </div>
              <p className="text-sm font-bold uppercase tracking-widest text-neutral-500">
                {hasActiveFilter
                  ? `No models currently online in ${filterValue || category}`
                  : "No live models available right now"}
              </p>
              {hasActiveFilter && (
                <Link
                  href="/"
                  className="mt-4 inline-flex items-center gap-1 rounded-full bg-white/5 px-4 py-1.5 text-xs font-semibold text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3 w-3" />
                  Clear filter
                </Link>
              )}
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
