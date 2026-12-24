import "server-only";
import type { StripcashModel } from "@/lib/modelFilters";
import { clientFilterModel } from "@/lib/modelFilters";
import {
  MODEL_CATEGORIES,
  categoryCounts,
  filterModelsByCategory,
  resolveModelCategory,
  type ModelCategoryId,
  type ModelCategoryKey,
} from "@/lib/modelCategories";
import { fetchStripcashModels } from "@/lib/stripcashServer";

const POOL_TTL_MS = 75_000;
const POOL_STALE_LIMIT_MS = 10 * 60_000;
const MAX_PAGE_SIZE = 48;
const SHELF_SIZE = 4;

const SORT_BY_VIEWERS = { sortBy: "viewersCount", sortOrder: "desc" };

interface PoolSlice {
  params: Record<string, string>;
  isBdsm?: boolean;
  isVr?: boolean;
}

// The public /models endpoint filters gender for female/couple slices only, so
// male, trans, couples and BDSM pools come from real tag slices (men/*, trans/*,
// couples/*, */bdsm). Every slice is normalized, deduped and classified by the
// same category rules before it is served.
const POOL_SLICES: PoolSlice[] = [
  { params: { limit: "240", ...SORT_BY_VIEWERS } },
  { params: { limit: "48", isNew: "true", ...SORT_BY_VIEWERS } },
  { params: { limit: "24", tag: "couples/vr", ...SORT_BY_VIEWERS }, isVr: true },
  { params: { limit: "24", tag: "girls/vr-anal", ...SORT_BY_VIEWERS }, isVr: true },
  { params: { limit: "24", tag: "girls/vr-deepthroat", ...SORT_BY_VIEWERS }, isVr: true },
  { params: { limit: "60", tag: "men/old-young", ...SORT_BY_VIEWERS } },
  { params: { limit: "60", tag: "men/student", ...SORT_BY_VIEWERS } },
  { params: { limit: "60", tag: "men/gays", ...SORT_BY_VIEWERS } },
  { params: { limit: "60", tag: "trans/young", ...SORT_BY_VIEWERS } },
  { params: { limit: "60", tag: "trans/shemale", ...SORT_BY_VIEWERS } },
  { params: { limit: "60", tag: "trans/hd", ...SORT_BY_VIEWERS } },
  { params: { limit: "60", tag: "couples/latex", ...SORT_BY_VIEWERS } },
  { params: { limit: "60", tag: "couples/handjob", ...SORT_BY_VIEWERS } },
  { params: { limit: "24", tag: "girls/latex-bdsm", ...SORT_BY_VIEWERS }, isBdsm: true },
  { params: { limit: "24", tag: "girls/bdsm-dirty-talk", ...SORT_BY_VIEWERS }, isBdsm: true },
  { params: { limit: "24", tag: "men/bdsm", ...SORT_BY_VIEWERS }, isBdsm: true },
  { params: { limit: "24", tag: "trans/bdsm", ...SORT_BY_VIEWERS }, isBdsm: true },
];

export interface FeedCounts extends Record<ModelCategoryKey, number> {}

export interface FeedPageResult {
  ok: boolean;
  status: number;
  models: StripcashModel[];
  shelves?: Partial<Record<ModelCategoryKey, StripcashModel[]>>;
  counts: FeedCounts;
  total: number;
  hasMore: boolean;
  error?: string;
  diagnostic?: string | null;
}

export interface FeedQuery {
  category?: string;
  limit?: number;
  offset?: number;
  shelves?: boolean;
  filter?: string;
  value?: string;
}

export interface PoolSnapshot {
  pool: StripcashModel[];
  counts: FeedCounts;
  builtAt: number;
  diagnostic: string | null;
}

const EMPTY_COUNTS: FeedCounts = {
  girls: 0,
  couples: 0,
  guys: 0,
  trans: 0,
  solo: 0,
  vr: 0,
  bdsm: 0,
  new: 0,
};

function clampNumber(value: number | undefined, fallback: number, min: number, max: number): number {
  const numeric = typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : fallback;
  return Math.min(max, Math.max(min, numeric));
}

function uniqueStrings(values: Array<string | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}

function viewersOf(model: StripcashModel): number {
  const value = Number(model.viewersCount ?? model.usersCount ?? 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function isPublicLiveRoom(model: StripcashModel): boolean {
  if (model.isLive === false) return false;
  const status = (model.status || "").toLowerCase();
  if (
    status &&
    ["private", "p2p", "virtualprivate", "p2pvoice", "offline", "rejected"].includes(status)
  ) {
    return false;
  }
  return true;
}

function mergeIntoMap(map: Map<string, StripcashModel>, incoming: StripcashModel) {
  const key = (incoming.username || String(incoming.id ?? "")).trim().toLowerCase();
  if (!key) return;
  const existing = map.get(key);
  if (!existing) {
    map.set(key, incoming);
    return;
  }

  const previewUrls = uniqueStrings([
    ...(Array.isArray(existing.previewUrls) ? existing.previewUrls : []),
    ...(Array.isArray(incoming.previewUrls) ? incoming.previewUrls : []),
  ]);
  const tags = uniqueStrings([
    ...(Array.isArray(existing.tags) ? existing.tags : []),
    ...(Array.isArray(incoming.tags) ? incoming.tags : []),
  ]);

  const merged: StripcashModel = {
    ...existing,
    ...incoming,
    previewUrl: existing.previewUrl || incoming.previewUrl,
    previewUrls,
    avatar: existing.avatar || incoming.avatar,
    tags: tags.length ? tags : incoming.tags,
    isBdsm: Boolean(existing.isBdsm || incoming.isBdsm),
    isVr: Boolean(existing.isVr || incoming.isVr || existing.broadcastVR || incoming.broadcastVR),
    broadcastVR: Boolean(existing.broadcastVR || incoming.broadcastVR),
    isNew: Boolean(existing.isNew || incoming.isNew),
  };
  map.set(key, merged);
}

function compactFeedModel(model: StripcashModel): StripcashModel {
  return {
    id: model.id,
    username: model.username,
    displayName: model.displayName,
    name: model.name,
    subject: model.subject,
    previewUrl: model.previewUrl,
    previewUrls: Array.isArray(model.previewUrls) ? model.previewUrls.slice(0, 6) : undefined,
    thumbnailUrl: model.thumbnailUrl,
    snapshotUrl: model.snapshotUrl,
    widgetPreviewUrl: model.widgetPreviewUrl,
    popularSnapshotUrl: model.popularSnapshotUrl,
    verifiedPopularSnapshotUrl: model.verifiedPopularSnapshotUrl,
    imageUrl: model.imageUrl,
    thumbUrl: model.thumbUrl,
    previewUrlThumbBig: model.previewUrlThumbBig,
    previewUrlThumbSmall: model.previewUrlThumbSmall,
    avatar: model.avatar,
    avatarUrl: model.avatarUrl,
    roomUrl: model.roomUrl,
    viewersCount: model.viewersCount,
    usersCount: model.usersCount,
    tags: model.tags,
    resolution: model.resolution,
    isLive: model.isLive,
    isHd: model.isHd,
    isVr: model.isVr,
    isMobile: model.isMobile,
    isLovense: model.isLovense,
    isNew: model.isNew,
    isBdsm: model.isBdsm,
    broadcastVR: model.broadcastVR,
    gender: model.gender,
    broadcastGender: model.broadcastGender,
    country: model.country,
    modelsCountry: model.modelsCountry,
    status: model.status,
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function run() {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index]);
    }
  }

  const runners = Array.from({ length: Math.min(limit, items.length) }, () => run());
  await Promise.all(runners);
  return results;
}

async function buildPool(): Promise<PoolSnapshot> {
  const results = await mapWithConcurrency(POOL_SLICES, 6, (slice) =>
    fetchStripcashModels({ params: slice.params })
  );

  const map = new Map<string, StripcashModel>();
  let succeeded = 0;
  let lastDiagnostic: string | null = null;

  for (let index = 0; index < results.length; index += 1) {
    const result = results[index];
    const slice = POOL_SLICES[index];
    if (result.error) {
      lastDiagnostic = result.diagnostic ?? result.error;
      continue;
    }
    succeeded += 1;
    for (const model of result.models) {
      const decorated =
        slice.isBdsm || slice.isVr
          ? {
              ...model,
              ...(slice.isBdsm ? { isBdsm: true } : {}),
              ...(slice.isVr ? { isVr: true, broadcastVR: true } : {}),
            }
          : model;
      mergeIntoMap(map, decorated);
    }
  }

  if (succeeded === 0) {
    throw new Error(lastDiagnostic || "The live models feed is temporarily unavailable.");
  }

  const pool = Array.from(map.values())
    .filter(isPublicLiveRoom)
    .sort((left, right) => viewersOf(right) - viewersOf(left));

  return {
    pool,
    counts: categoryCounts(pool),
    builtAt: Date.now(),
    diagnostic: succeeded < results.length ? lastDiagnostic : null,
  };
}

let snapshot: PoolSnapshot | null = null;
let building: Promise<PoolSnapshot> | null = null;
let lastError: { message: string; diagnostic: string | null } | null = null;

function refreshPool(): Promise<PoolSnapshot> {
  if (!building) {
    building = buildPool()
      .then((built) => {
        snapshot = built;
        lastError = null;
        return built;
      })
      .catch((error: unknown) => {
        const message =
          error instanceof Error ? error.message : "The live models feed is temporarily unavailable.";
        lastError = { message, diagnostic: message };
        throw error;
      })
      .finally(() => {
        building = null;
      });
  }
  return building;
}

export async function getFeedPool(): Promise<PoolSnapshot> {
  const now = Date.now();
  if (snapshot) {
    const age = now - snapshot.builtAt;
    if (age > POOL_TTL_MS && age < POOL_STALE_LIMIT_MS) {
      void refreshPool().catch(() => undefined);
      return snapshot;
    }
    if (age < POOL_TTL_MS) return snapshot;
  }

  try {
    return await refreshPool();
  } catch (error) {
    if (snapshot) return snapshot;
    throw error;
  }
}

function buildShelves(pool: StripcashModel[]): Partial<Record<ModelCategoryKey, StripcashModel[]>> {
  const shelves: Partial<Record<ModelCategoryKey, StripcashModel[]>> = {};
  for (const category of MODEL_CATEGORIES) {
    const matches = pool.filter(category.matches).slice(0, SHELF_SIZE);
    if (matches.length > 0) {
      shelves[category.id] = matches.map(compactFeedModel);
    }
  }
  return shelves;
}

export async function getFeedPage(query: FeedQuery = {}): Promise<FeedPageResult> {
  const limit = clampNumber(query.limit, 24, 1, MAX_PAGE_SIZE);
  const offset = clampNumber(query.offset, 0, 0, 5000);
  const categoryId: ModelCategoryId = resolveModelCategory(query.category);
  const hasSearchFilter = Boolean(query.filter && query.value);

  let poolSnapshot: PoolSnapshot;
  try {
    poolSnapshot = await getFeedPool();
  } catch (error) {
    const failure =
      error instanceof Error ? error.message : "The live models feed is temporarily unavailable.";
    return {
      ok: false,
      status: 502,
      models: [],
      counts: { ...EMPTY_COUNTS },
      total: 0,
      hasMore: false,
      error: lastError?.message || failure,
      diagnostic: lastError?.diagnostic || failure,
    };
  }

  const filteredPool = hasSearchFilter
    ? poolSnapshot.pool.filter((model) =>
        clientFilterModel(model, { filter: query.filter, value: query.value })
      )
    : poolSnapshot.pool;

  const counts = hasSearchFilter ? categoryCounts(filteredPool) : poolSnapshot.counts;
  const categoryModels = filterModelsByCategory(filteredPool, categoryId);
  const total = categoryModels.length;
  const pageModels = categoryModels
    .slice(offset, offset + limit)
    .map(compactFeedModel);

  const shelves =
    query.shelves || categoryId === "all" ? buildShelves(filteredPool) : undefined;

  return {
    ok: true,
    status: 200,
    models: pageModels,
    shelves,
    counts,
    total,
    hasMore: offset + limit < total,
    diagnostic:
      hasSearchFilter && filteredPool.length === 0 && poolSnapshot.pool.length > 0
        ? `No models matched the selected filters (${poolSnapshot.pool.length} rooms scanned).`
        : poolSnapshot.diagnostic,
  };
}
