import type { StripcashModel } from "@/lib/modelFilters";

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function firstValue(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}

function asText(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function asCount(value: unknown): number | undefined {
  const count = typeof value === "number" ? value : Number(value);
  return Number.isFinite(count) && count >= 0 ? count : undefined;
}

function asBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    if (["true", "1", "yes", "on"].includes(value.toLowerCase())) return true;
    if (["false", "0", "no", "off"].includes(value.toLowerCase())) return false;
  }
  return undefined;
}

function asTags(value: unknown): string[] | undefined {
  const values = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[|,]/) : [];
  const tags = values.map(asText).filter((tag): tag is string => Boolean(tag));
  return tags.length ? tags : undefined;
}

export function normalizeStripcashModel(value: unknown): StripcashModel | null {
  const raw = recordOf(value);
  const username = asText(firstValue(raw, ["username", "login", "modelUsername", "model_username", "nickname", "name", "displayName", "display_name", "handle"]));
  if (!username) return null;

  const previewUrl = asText(firstValue(raw, ["previewUrl", "preview_url", "preview", "previewImage", "preview_image", "thumbnailUrl", "thumbnail_url", "thumbnail", "imageUrl", "image_url", "image", "avatar", "avatarUrl", "avatar_url", "snapshot"]));
  const roomUrl = asText(firstValue(raw, ["affiliateUrl", "affiliate_url", "roomUrl", "room_url", "room", "roomLink", "room_link", "url", "link", "profileUrl", "profile_url"]));
  const liveValue = firstValue(raw, ["isLive", "is_live", "live", "status", "online", "isOnline", "is_online"]);
  const status = asText(liveValue);
  const normalizedStatus = status?.toLowerCase();
  const liveFromStatus = normalizedStatus
    ? ["live", "online", "1", "true", "yes", "public"].includes(normalizedStatus)
      ? true
      : ["offline", "off", "0", "false", "no", "private"].includes(normalizedStatus)
        ? false
        : undefined
    : undefined;
  const tags = asTags(firstValue(raw, ["tags", "tagList", "tag_list", "labels", "categories"]));
  const resolution = asText(firstValue(raw, ["resolution", "quality", "videoQuality", "video_quality", "hd"]));
  const id = firstValue(raw, ["id", "modelId", "model_id", "userId", "user_id", "username", "login"]);

  return {
    ...raw,
    id: typeof id === "string" || typeof id === "number" ? id : username,
    username,
    displayName: asText(firstValue(raw, ["displayName", "display_name", "name", "nickname"])) || username,
    name: asText(raw.name) || username,
    subject: asText(firstValue(raw, ["subject", "statusText", "status_text", "description", "headline", "title", "topic"])),
    previewUrl,
    thumbnailUrl: previewUrl,
    avatar: asText(firstValue(raw, ["avatar", "avatarUrl", "avatar_url"])) || previewUrl,
    imageUrl: asText(firstValue(raw, ["imageUrl", "image_url", "image"])) || previewUrl,
    roomUrl,
    affiliateUrl: asText(firstValue(raw, ["affiliateUrl", "affiliate_url", "affiliateLink", "affiliate_link"])),
    streamUrl: asText(firstValue(raw, ["streamUrl", "stream_url", "hlsUrl", "hls_url", "hls", "m3u8"])),
    hlsUrl: asText(firstValue(raw, ["hlsUrl", "hls_url", "hls", "m3u8", "streamUrl", "stream_url"])),
    viewersCount: asCount(firstValue(raw, ["viewersCount", "viewers_count", "viewerCount", "viewer_count", "usersCount", "users_count", "viewers", "numViewers", "num_viewers"])),
    usersCount: asCount(firstValue(raw, ["usersCount", "users_count", "viewersCount", "viewers_count", "viewers", "numViewers", "num_viewers"])),
    tags,
    resolution,
    isLive: asBoolean(liveValue) ?? liveFromStatus ?? true,
    isVr: asBoolean(firstValue(raw, ["isVr", "is_vr", "vr"])) ?? tags?.some((tag) => tag.toLowerCase() === "vr"),
    isMobile: asBoolean(firstValue(raw, ["isMobile", "is_mobile", "mobile", "broadcastMobile", "broadcast_mobile"])),
    isLovense: asBoolean(firstValue(raw, ["isLovense", "is_lovense", "lovense"])),
    isNew: asBoolean(firstValue(raw, ["isNew", "is_new", "new"])),
    isHd: asBoolean(firstValue(raw, ["isHd", "is_hd", "broadcastHD", "broadcast_hd"])) ?? Boolean(resolution?.toLowerCase().includes("hd")),
    gender: asText(raw.gender),
    country: asText(firstValue(raw, ["country", "countryCode", "country_code"])),
    status,
  } as StripcashModel;
}

export function extractModelsArray(data: unknown): StripcashModel[] {
  if (Array.isArray(data)) return data.map(normalizeStripcashModel).filter((model): model is StripcashModel => model !== null);
  const obj = recordOf(data);
  for (const key of ["models", "result", "data", "results", "items", "response", "list"]) {
    const nested = obj[key];
    if (Array.isArray(nested)) return nested.map(normalizeStripcashModel).filter((model): model is StripcashModel => model !== null);
    if (nested && typeof nested === "object") {
      const models = extractModelsArray(nested);
      if (models.length) return models;
    }
  }
  return [];
}

export function buildAffiliateUrl(model: StripcashModel): string {
  const suppliedUrl = model.affiliateUrl || model.roomUrl || model.url || model.link;
  if (suppliedUrl) {
    try {
      const parsed = new URL(suppliedUrl);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.toString();
    } catch {
      // Fall back to a safely encoded room URL below.
    }
  }

  const username = model.username || model.displayName || model.name || "";
  if (!username) return "https://stripchat.com";
  const room = new URL(`https://stripchat.com/${encodeURIComponent(username)}`);
  const userId = process.env.NEXT_PUBLIC_STRIPCASH_USER_ID || process.env.STRIPCASH_USER_ID;
  if (userId) room.searchParams.set("tourId", userId);
  return room.toString();
}
