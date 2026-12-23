"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRight, Eye, Loader2, Play } from "lucide-react";
import {
  clientFilterModel,
  type StripcashModel,
} from "@/lib/modelFilters";
import { extractModelsArray } from "@/lib/stripcashUtils";
import { roomHref } from "@/lib/roomTypes";

interface CategoryStripcashFeedProps {
  categoryName: string;
  apiParams: Record<string, string>;
}

export function CategoryStripcashFeed({
  categoryName,
  apiParams,
}: CategoryStripcashFeedProps) {
  const [models, setModels] = React.useState<StripcashModel[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    async function fetchModels() {
      setLoading(true);
      try {
        const query = new URLSearchParams({ limit: "24", ...apiParams });
        const res = await fetch(`/api/models?${query.toString()}`);
        if (!res.ok) throw new Error(`API returned ${res.status}`);
        const data = await res.json();
        const list: StripcashModel[] = extractModelsArray(data);
        const category = categoryName.toLowerCase().includes("vr")
          ? "vr"
          : categoryName.toLowerCase().includes("new")
            ? "new"
            : categoryName.toLowerCase().includes("bdsm")
              ? "bdsm"
              : categoryName.toLowerCase().includes("ticket")
                ? "tickets"
                : categoryName.toLowerCase().includes("ukrainian")
                  ? "ukrainian"
                  : undefined;
        const filtered = Array.isArray(list)
          ? list.filter((model) =>
              clientFilterModel(model, { category })
            )
          : [];
        setModels(filtered.length > 0 ? filtered : list);
      } catch (err) {
        console.error(`Failed to fetch ${categoryName} models:`, err);
        setModels([]);
      } finally {
        setLoading(false);
      }
    }

    void fetchModels();
  }, [apiParams, categoryName]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-bold uppercase tracking-tight text-white">
          {categoryName} Models Feed
        </h2>
        <p className="text-xs text-neutral-500">
          Open any live room to watch, chat, and tip.
        </p>
      </div>

      {loading ? (
        <div className="flex min-h-[300px] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-purple-500" />
        </div>
      ) : models.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {models.map((model, idx) => {
            const modelUsername = model.username || model.displayName || model.name || "Live model";
            const modelPreview = model.previewUrl || model.avatar || model.imageUrl || model.thumbnailUrl;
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
                      <h4 className="truncate font-semibold text-white">
                        {modelUsername}
                      </h4>
                      <p className="truncate text-xs text-neutral-400">
                        {modelSubject}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-2.5 text-xs text-neutral-500">
                      <span
                        className="inline-flex items-center gap-1.5"
                        aria-label={`${modelViewers} viewers`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span className="tabular-nums">
                          {modelViewers.toLocaleString("en-US")}
                        </span>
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
