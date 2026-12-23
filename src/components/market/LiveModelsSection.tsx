"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, ChevronLeft, ChevronRight, RefreshCw, X } from "lucide-react";
import type { StripcashModel } from "@/lib/modelFilters";
import {
  MODEL_CATEGORIES,
  categoryCounts,
  filterModelsByCategory,
  getModelCategory,
  type ModelCategory,
  type ModelCategoryId,
} from "@/lib/modelCategories";
import { cn } from "@/lib/cn";
import { ModelCard } from "./ModelCard";

const SHELF_LIMIT = 4;
const GRID_CLASSES = "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4";

interface LiveModelsSectionProps {
  models: StripcashModel[];
  loading: boolean;
  error: string | null;
  diagnostic: string | null;
  activeCategory: ModelCategoryId;
  onCategoryChange: (category: ModelCategoryId) => void;
  hasSearchFilter: boolean;
  onRetry: () => void;
}

export function LiveModelsSection({
  models,
  loading,
  error,
  diagnostic,
  activeCategory,
  onCategoryChange,
  hasSearchFilter,
  onRetry,
}: LiveModelsSectionProps) {
  const counts = React.useMemo(() => categoryCounts(models), [models]);
  const category = getModelCategory(activeCategory);
  const activeModels = React.useMemo(
    () => filterModelsByCategory(models, activeCategory),
    [models, activeCategory]
  );
  const showCounts = !loading || models.length > 0;
  const showSkeleton = loading && models.length === 0;

  return (
    <section aria-labelledby="live-models-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="h-4 w-1 rounded-full bg-red-600" aria-hidden="true" />
            <h2
              id="live-models-heading"
              className="text-lg font-bold uppercase tracking-tight text-white"
            >
              Live Models
            </h2>
            {!showSkeleton && (
              <span className="rounded-full border border-white/[0.08] bg-neutral-900/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                <span className="text-emerald-400">{models.length} live</span>
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-neutral-500">
            Every room on the Stripcash feed, grouped into scannable categories.
          </p>
        </div>
      </div>

      <div
        role="group"
        aria-label="Filter live models by category"
        className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1.5 [scrollbar-width:thin]"
      >
        <CategoryPill
          label="All"
          count={showCounts ? models.length : undefined}
          active={activeCategory === "all"}
          onClick={() => onCategoryChange("all")}
        />
        {MODEL_CATEGORIES.map((item) => (
          <CategoryPill
            key={item.id}
            label={item.label}
            count={showCounts ? counts[item.id] : undefined}
            active={activeCategory === item.id}
            onClick={() => onCategoryChange(item.id)}
          />
        ))}
      </div>

      {showSkeleton ? (
        <LoadingShelves />
      ) : error && models.length === 0 ? (
        <FeedErrorState
          error={error}
          diagnostic={diagnostic}
          hasSearchFilter={hasSearchFilter}
          onRetry={onRetry}
        />
      ) : models.length === 0 ? (
        <EmptyFeedState
          diagnostic={diagnostic}
          hasSearchFilter={hasSearchFilter}
          onRetry={onRetry}
        />
      ) : category ? (
        <FocusedCategory
          category={category}
          models={activeModels}
          totalModels={models.length}
          onBack={() => onCategoryChange("all")}
          onRetry={onRetry}
        />
      ) : (
        <div className="space-y-8">
          {MODEL_CATEGORIES.map((item) => {
            const categoryModels = filterModelsByCategory(models, item.id);
            if (categoryModels.length === 0) return null;
            return (
              <ModelShelf
                key={item.id}
                category={item}
                models={categoryModels}
                onSeeAll={() => onCategoryChange(item.id)}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}

function CategoryPill({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60",
        active
          ? "border-red-500/40 bg-red-500/10 text-red-400"
          : "border-white/[0.06] bg-neutral-900/40 text-neutral-400 hover:border-white/10 hover:text-neutral-200"
      )}
    >
      {label}
      {count !== undefined && (
        <span
          className={cn(
            "tabular-nums",
            active ? "text-red-300/80" : "text-neutral-600"
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}

function ModelGrid({ models }: { models: StripcashModel[] }) {
  return (
    <div className={GRID_CLASSES}>
      {models.map((model, index) => (
        <ModelCard
          key={model.id ?? `${model.username ?? "model"}-${index}`}
          model={model}
        />
      ))}
    </div>
  );
}

function ModelShelf({
  category,
  models,
  onSeeAll,
}: {
  category: ModelCategory;
  models: StripcashModel[];
  onSeeAll: () => void;
}) {
  const visible = models.slice(0, SHELF_LIMIT);
  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-tight text-white">
            {category.label}
            <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold tabular-nums text-neutral-400">
              {models.length}
            </span>
          </h3>
          <p className="mt-0.5 text-[11px] text-neutral-500">{category.description}</p>
        </div>
        {models.length > SHELF_LIMIT && (
          <button
            type="button"
            onClick={onSeeAll}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/[0.08] bg-neutral-900/60 px-3 py-1 text-[11px] font-semibold text-neutral-300 transition hover:border-red-500/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60"
          >
            See all
            <ChevronRight className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </div>
      <ModelGrid models={visible} />
    </div>
  );
}

function FocusedCategory({
  category,
  models,
  totalModels,
  onBack,
  onRetry,
}: {
  category: ModelCategory;
  models: StripcashModel[];
  totalModels: number;
  onBack: () => void;
  onRetry: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-tight text-white">
            {category.label}
            <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold tabular-nums text-neutral-400">
              {models.length}
            </span>
          </h3>
          <p className="mt-0.5 text-[11px] text-neutral-500">{category.description}</p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/[0.08] bg-neutral-900/60 px-3 py-1 text-[11px] font-semibold text-neutral-300 transition hover:border-red-500/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60"
        >
          <ChevronLeft className="h-3 w-3" aria-hidden="true" />
          All categories
        </button>
      </div>

      {models.length > 0 ? (
        <ModelGrid models={models} />
      ) : (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-dashed border-white/[0.08] bg-neutral-900/20 px-4 py-14 text-center"
        >
          <p className="text-sm font-bold uppercase tracking-widest text-neutral-300">
            No {category.label} rooms are live right now
          </p>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-neutral-500">
            {totalModels > 0
              ? `The feed currently has ${totalModels} live ${totalModels === 1 ? "room" : "rooms"} in other categories.`
              : "Check back shortly when new rooms come online."}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-500"
            >
              View all live models
            </button>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 px-4 py-2 text-xs font-semibold text-neutral-300 transition hover:bg-white/10 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh feed
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function LoadingShelves() {
  return (
    <div className="space-y-8" role="status" aria-live="polite">
      <span className="sr-only">Loading live models</span>
      {[0, 1].map((row) => (
        <div key={row} className="space-y-3" aria-hidden="true">
          <div className="h-5 w-28 animate-pulse rounded bg-neutral-900 motion-reduce:animate-none" />
          <div className={GRID_CLASSES}>
            {Array.from({ length: SHELF_LIMIT }).map((_, index) => (
              <div
                key={index}
                className="aspect-video animate-pulse rounded-xl border border-white/[0.06] bg-neutral-900/60 motion-reduce:animate-none"
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function FeedErrorState({
  error,
  diagnostic,
  hasSearchFilter,
  onRetry,
}: {
  error: string;
  diagnostic: string | null;
  hasSearchFilter: boolean;
  onRetry: () => void;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl border border-dashed border-white/[0.08] bg-neutral-900/20 px-4 py-16 text-center"
    >
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-neutral-800">
        <AlertCircle className="h-5 w-5 text-amber-400" aria-hidden="true" />
      </div>
      <p className="text-sm font-bold uppercase tracking-widest text-neutral-300">
        Live models feed could not load
      </p>
      <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-neutral-500">
        {error.includes("STRIPCASH_USER_ID")
          ? "Set STRIPCASH_USER_ID in Vercel Settings → Environment Variables for this project and deployment environment, then redeploy. Keep it server-side; NEXT_PUBLIC_ is not required."
          : "Check the feed status below, then retry. If this continues, verify the Stripcash API configuration and selected endpoint."}
      </p>
      {diagnostic && (
        <p className="mx-auto mt-2 max-w-xl break-words font-mono text-[11px] text-neutral-600">
          Feed status: {diagnostic}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-500"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry feed
        </button>
        {hasSearchFilter && (
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-full bg-white/5 px-4 py-2 text-xs font-semibold text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-3 w-3" aria-hidden="true" />
            Clear filter
          </Link>
        )}
      </div>
    </div>
  );
}

function EmptyFeedState({
  diagnostic,
  hasSearchFilter,
  onRetry,
}: {
  diagnostic: string | null;
  hasSearchFilter: boolean;
  onRetry: () => void;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl border border-dashed border-white/[0.08] bg-neutral-900/20 px-4 py-16 text-center"
    >
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-neutral-800">
        <span className="h-2 w-2 animate-pulse rounded-full bg-neutral-600" aria-hidden="true" />
      </div>
      <p className="text-sm font-bold uppercase tracking-widest text-neutral-300">
        {hasSearchFilter ? "No live models match this filter" : "No live models online right now"}
      </p>
      <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-neutral-500">
        {hasSearchFilter
          ? "The current filters may be too strict. Clear them to check the full live feed."
          : "No matching rooms were returned. Confirm your Stripcash userId and check again shortly."}
      </p>
      {diagnostic && (
        <p className="mx-auto mt-2 max-w-xl break-words font-mono text-[11px] text-neutral-600">
          Feed status: {diagnostic}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-500"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry feed
        </button>
        {hasSearchFilter && (
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-full bg-white/5 px-4 py-2 text-xs font-semibold text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-3 w-3" aria-hidden="true" />
            Clear filter
          </Link>
        )}
      </div>
    </div>
  );
}
