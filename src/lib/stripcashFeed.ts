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
import {
  fetchStripcashModels,
  type StripcashFetchResult,
} from "@/lib/stripcashServer";

const POOL_TTL_MS = 75_000;
const POOL_STALE_LIMIT_MS = 10 * 60_000;
const MAX_PAGE_SIZE = 48;
const MAX_OFFSET = 20_000;
const SHELF_SIZE = 4;

// The upstream /models endpoint caps `limit` at 400, so the full live catalog
// (~9k rooms) is assembled from multiple offset pages and merged by room key.
const PRIMARY_PAGE_SIZE = 400;
const PRIMARY_MAX_MODELS = 12_000;
const FETCH_CONCURRENCY = 6;

const SORT_BY_VIEWERS = { sortBy: "viewersCount", sortOrder: "desc" };

interface PoolSlice {
  params: Record<string, string>;
  isBdsm?: boolean;
  isVr?: boolean;
}

const PRIMARY_SEED_SLICE: PoolSlice = {
  params: { limit: String(PRIMARY_PAGE_SIZE), offset: "0", ...SORT_BY_VIEWERS },
};

// The primary /models pages carry gender/isNew/broadcastVR but no tags, so the
// tag slices below keep the VR, BDSM and specialty category distribution.
const SPECIAL_SLICES: PoolSlice[] = [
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

const SEED_SLICES: PoolSlice[] = [PRIMARY_SEED_SLICE, ...SPECIAL_SLICES];

export interface FeedCounts extends Record<ModelCategoryKey, number> {}

export interface FeedPageResult {
  ok: boolean;
  status: number;
  models: StripcashModel[];
  shelves?: Partial<Record<ModelCategoryKey, StripcashModel[]>>;
  counts: FeedCounts;
  total: number;
  hasMore: boolean;
  warming?: boolean;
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
  // False while only the fast seed page is cached and the full catalog is loading.
  complete: boolean;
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

function roomKey(model: StripcashModel): string {
  return String(model.username || model.id || "").trim().toLowerCase();
}

function mergeIntoMap(map: Map<string, StripcashModel>, incoming: StripcashModel) {
  const key = roomKey(incoming);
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

interface PoolBuild {
  map: Map<string, StripcashModel>;
  successes: number;
  failures: number;
  lastDiagnostic: string | null;
}

function createBuild(): PoolBuild {
  return {
    map: new Map<string, StripcashModel>(),
    successes: 0,
    failures: 0,
    lastDiagnostic: null,
  };
}

function applySliceResult(build: PoolBuild, slice: PoolSlice, result: StripcashFetchResult) {
  if (result.error) {
    build.failures += 1;
    build.lastDiagnostic = result.diagnostic ?? result.error;
    return;
  }
  build.successes += 1;
  for (const model of result.models) {
    const decorated =
      slice.isBdsm || slice.isVr
        ? {
            ...model,
            ...(slice.isBdsm ? { isBdsm: true } : {}),
            ...(slice.isVr ? { isVr: true, broadcastVR: true } : {}),
          }
        : model;
    mergeIntoMap(build.map, decorated);
  }
}

function fetchPrimaryPage(offset: number): Promise<StripcashFetchResult> {
  return fetchStripcashModels({
    params: {
      limit: String(PRIMARY_PAGE_SIZE),
      offset: String(offset),
      ...SORT_BY_VIEWERS,
    },
  });
}

// Seed build: the top page plus every tagged slice so all category tabs have
// results right away. The rest of the catalog streams into the cache after.
async function fetchSeedBuild(): Promise<PoolBuild> {
  const results = await mapWithConcurrency(SEED_SLICES, FETCH_CONCURRENCY, (slice) =>
    fetchStripcashModels({ params: slice.params })
  );

  const build = createBuild();
  results.forEach((result, index) => applySliceResult(build, SEED_SLICES[index], result));

  if (build.successes === 0) {
    throw new Error(build.lastDiagnostic || "The live models feed is temporarily unavailable.");
  }
  return build;
}

async function fetchRemainingCatalog(build: PoolBuild): Promise<void> {
  let offset = PRIMARY_PAGE_SIZE;
  while (offset < PRIMARY_MAX_MODELS) {
    const offsets: number[] = [];
    for (let step = 0; step < FETCH_CONCURRENCY && offset < PRIMARY_MAX_MODELS; step += 1) {
      offsets.push(offset);
      offset += PRIMARY_PAGE_SIZE;
    }

    const results = await Promise.all(offsets.map((value) => fetchPrimaryPage(value)));
    let succeeded = 0;
    let emptyPages = 0;
    for (const result of results) {
      if (result.error) {
        build.failures += 1;
        build.lastDiagnostic = result.diagnostic ?? result.error;
        continue;
      }
      succeeded += 1;
      build.successes += 1;
      // Upstream occasionally returns a slightly short page mid-catalog, so the
      // catalog is only treated as exhausted when a whole batch comes back empty.
      if (result.models.length === 0) {
        emptyPages += 1;
        continue;
      }
      for (const model of result.models) {
        mergeIntoMap(build.map, model);
      }
    }
    if (succeeded > 0 && emptyPages === succeeded) return;
  }
}

function buildSnapshot(build: PoolBuild, complete: boolean): PoolSnapshot {
  const pool = Array.from(build.map.values())
    .filter(isPublicLiveRoom)
    .sort((left, right) => viewersOf(right) - viewersOf(left));

  return {
    pool,
    counts: categoryCounts(pool),
    builtAt: Date.now(),
    diagnostic: build.failures > 0 ? build.lastDiagnostic : null,
    complete,
  };
}

let snapshot: PoolSnapshot | null = null;
let activeBuild: PoolBuild | null = null;
let building: Promise<PoolSnapshot> | null = null;
let extension: Promise<void> | null = null;
let lastError: { message: string; diagnostic: string | null } | null = null;

function startPoolBuild(): Promise<PoolSnapshot> {
  if (building) return building;

  building = (async () => {
    const build = await fetchSeedBuild();
    const seedSnapshot = buildSnapshot(build, false);
    // A refresh keeps serving the previous complete catalog until the new full
    // build finishes; only a cold cache exposes the seed snapshot first.
    const previousComplete = snapshot?.complete ? snapshot : null;
    activeBuild = build;
    lastError = null;
    if (!previousComplete) {
      snapshot = seedSnapshot;
    }

    // Expand to the full multi-page catalog in the background while the seed
    // snapshot already serves the first page of live cards.
    const previousExtension = extension ?? Promise.resolve();
    extension = previousExtension
      .catch(() => undefined)
      .then(() => fetchRemainingCatalog(build))
      .then(() => {
        if (activeBuild === build) {
          snapshot = buildSnapshot(build, true);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        extension = null;
      });

    return previousComplete ?? seedSnapshot;
  })()
    .catch((error: unknown) => {
      const message =
        error instanceof Error ? error.message : "The live models feed is temporarily unavailable.";
      lastError = { message, diagnostic: message };
      throw error;
    })
    .finally(() => {
      building = null;
    });

  return building;
}

export async function getFeedPool(): Promise<PoolSnapshot> {
  const now = Date.now();
  if (snapshot) {
    const age = now - snapshot.builtAt;
    if (age < POOL_TTL_MS) return snapshot;
    if (age < POOL_STALE_LIMIT_MS) {
      void startPoolBuild().catch(() => undefined);
      return snapshot;
    }
  }

  try {
    return await startPoolBuild();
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
  const offset = clampNumber(query.offset, 0, 0, MAX_OFFSET);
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
    warming: !poolSnapshot.complete,
    diagnostic:
      hasSearchFilter && filteredPool.length === 0 && poolSnapshot.pool.length > 0
        ? `No models matched the selected filters (${poolSnapshot.pool.length} rooms scanned).`
        : poolSnapshot.diagnostic,
  };
}
