import type { StripcashModel } from "@/lib/modelFilters";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return undefined;
}

function firstNumber(...values: unknown[]): number {
  for (const value of values) {
    const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

function asBool(...values: unknown[]): boolean {
  return values.some((value) => value === true || value === 1 || value === "1" || value === "true");
}

function readTags(raw: Record<string, unknown>): string[] {
  const value = raw.tags ?? raw.tag ?? raw.categories ?? raw.category;
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === "string") return item.trim();
        const record = asRecord(item);
        return firstString(record?.name, record?.tag, record?.title, record?.slug) ?? "";
      })
      .filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

export function extractModelsArray(data: unknown): StripcashModel[] {
  if (Array.isArray(data)) return data as StripcashModel[];

  const obj = asRecord(data);
  if (!obj) return [];

  const keys = ["models", "result", "data", "results", "items", "response", "list", "online"];
  for (const key of keys) {
    if (Array.isArray(obj[key])) return obj[key] as StripcashModel[];
    const nested = asRecord(obj[key]);
    if (nested) {
      for (const nestedKey of keys) {
        if (Array.isArray(nested[nestedKey])) return nested[nestedKey] as StripcashModel[];
      }
    }
  }

  for (const val of Object.values(obj)) {
    if (Array.isArray(val)) return val as StripcashModel[];
  }

  return [];
}

function ensureUserId(url: string, userId: string): string {
  try {
    const parsed = new URL(url);
    const hasUser =
      parsed.searchParams.has("userId") ||
      parsed.searchParams.has("userid") ||
      parsed.searchParams.has("userID") ||
      parsed.searchParams.has("user_id");
    if (!hasUser && userId) parsed.searchParams.set("userId", userId);
    return parsed.toString();
  } catch {
    if (!userId || url.includes("userId=") || url.includes("userid=")) return url;
    const joiner = url.includes("?") ? "&" : "?";
    return `${url}${joiner}userId=${encodeURIComponent(userId)}`;
  }
}

export function normalizeModels(data: unknown, userId: string): StripcashModel[] {
  return extractModelsArray(data)
    .map((item) => normalizeModel(item, userId))
    .filter((model) => Boolean(model.username || model.displayName || model.previewUrl || model.roomUrl));
}

export function normalizeModel(item: unknown, userId: string): StripcashModel {
  const raw = asRecord(item) ?? {};
  const nested = asRecord(raw.model) ?? asRecord(raw.profile) ?? {};
  const stream = asRecord(raw.stream) ?? asRecord(nested.stream) ?? {};
  const source = { ...raw, ...nested };

  const username = firstString(source.username, source.login, source.name, source.displayName);
  const displayName = firstString(source.displayName, source.nickname, source.name, username);
  const previewUrl = firstString(
    source.popularSnapshotUrl,
    source.snapshotUrl,
    source.previewUrl,
    source.previewUrlThumbBig,
    source.imageUrl,
    source.thumbnailUrl,
    source.avatarUrl,
    source.avatar
  );
  const hlsUrl = firstString(source.hlsUrl, source.hlsPlaylist, source.hls, stream.hlsUrl, stream.url, stream.playlist);
  const streamUrl = firstString(source.streamUrl, stream.streamUrl, hlsUrl);
  const embedUrl = firstString(source.embedUrl, source.iframeUrl, source.playerUrl, source.embed, stream.embedUrl);
  const roomUrl = firstString(
    source.roomUrl,
    source.clickUrl,
    source.affiliateUrl,
    source.url,
    source.link,
    stream.roomUrl
  );

  return {
    id: firstString(source.id, source.modelId, username),
    username,
    displayName,
    name: displayName,
    subject: firstString(source.subject, source.status, source.goalMessage, source.topic),
    previewUrl,
    snapshotUrl: firstString(source.snapshotUrl),
    popularSnapshotUrl: firstString(source.popularSnapshotUrl),
    avatarUrl: firstString(source.avatarUrl, source.avatar),
    avatar: firstString(source.avatar, source.avatarUrl),
    imageUrl: previewUrl,
    thumbnailUrl: previewUrl,
    streamUrl,
    hlsUrl: hlsUrl && hlsUrl.includes(".m3u8") ? hlsUrl : firstString(source.hlsUrl, source.hlsPlaylist),
    embedUrl,
    roomUrl: roomUrl ? ensureUserId(roomUrl, userId) : undefined,
    viewersCount: firstNumber(source.viewersCount, source.viewers, source.usersCount, source.membersCount),
    usersCount: firstNumber(source.usersCount, source.viewersCount),
    tags: readTags(source),
    isHd: asBool(source.isHd, source.broadcastHD, source.hd, source.broadcastHd),
    isVr: asBool(source.isVr, source.broadcastVR, source.vr),
    isNew: asBool(source.isNew, source.new, source.broadcastNew),
    isMobile: asBool(source.isMobile, source.mobile),
    isLovense: asBool(source.isLovense, source.lovense, source.interactiveToy),
    gender: firstString(source.gender) ?? null,
    country: firstString(source.country, source.countryCode, source.modelsCountry) ?? null,
    ethnicity: firstString(source.ethnicity) ?? null,
    bodyType: firstString(source.bodyType) ?? null,
    age: (() => {
      const age = firstNumber(source.age);
      return age > 0 ? age : null;
    })(),
    status: firstString(source.status) ?? "live",
  };
}

export function buildAffiliateUrl(model: StripcashModel): string {
  return model.roomUrl || model.affiliateUrl || model.url || model.link || "";
}

export function previewFor(model: StripcashModel): string | undefined {
  return (
    model.popularSnapshotUrl ||
    model.snapshotUrl ||
    model.previewUrl ||
    model.imageUrl ||
    model.thumbnailUrl ||
    model.avatarUrl ||
    model.avatar
  );
}
