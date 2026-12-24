import type { StripcashModel } from "@/lib/modelFilters";

const PREVIEW_KEYS = [
  "previewUrl",
  "preview_url",
  "preview",
  "previewImage",
  "preview_image",
  "snapshotUrl",
  "snapshot_url",
  "snapshot",
  "widgetPreviewUrl",
  "widget_preview_url",
  "popularSnapshotUrl",
  "popular_snapshot_url",
  "verifiedPopularSnapshotUrl",
  "verified_popular_snapshot_url",
  "imageUrl",
  "image_url",
  "image",
  "thumbUrl",
  "thumb_url",
  "thumbnailUrl",
  "thumbnail_url",
  "thumbnail",
  "previewUrlThumbBig",
  "preview_url_thumb_big",
  "previewUrlThumbSmall",
  "preview_url_thumb_small",
  "avatarUrl",
  "avatar_url",
  "avatar",
] as const;

const BDSM_PATTERN = /bdsm|bondage|femdom|domin|fetish|kink|mistress|latex|pegging/i;

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function firstValue(record: Record<string, unknown>, keys: readonly string[]): unknown {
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

function asImageUrl(value: unknown): string | undefined {
  const text = asText(value);
  if (!text) return undefined;
  const normalized = text.startsWith("//") ? `https:${text}` : text;
  if (normalized.startsWith("/")) return normalized;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.toString();
  } catch {
    return undefined;
  }
  return undefined;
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

function collectPreviewUrls(raw: Record<string, unknown>): string[] {
  return uniqueStrings(PREVIEW_KEYS.map((key) => asImageUrl(raw[key])));
}

function asCount(value: unknown): number | undefined {
  const count = typeof value === "number" ? value : Number(value);
  return Number.isFinite(count) && count >= 0 ? count : undefined;
}

function asBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1 ? true : value === 0 ? false : undefined;
  if (typeof value === "string") {
    if (["true", "1", "yes", "on"].includes(value.toLowerCase())) return true;
    if (["false", "0", "no", "off"].includes(value.toLowerCase())) return false;
  }
  return undefined;
}

function asTags(value: unknown): string[] | undefined {
  const values = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[|,]/)
      : [];
  const tags = values.map(asText).filter((tag): tag is string => Boolean(tag));
  return tags.length ? tags : undefined;
}

function asStringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.map(asText).filter((item): item is string => Boolean(item));
  return items.length ? items : undefined;
}

export function normalizeStripcashModel(value: unknown): StripcashModel | null {
  const raw = recordOf(value);
  const username = asText(
    firstValue(raw, [
      "username",
      "login",
      "modelUsername",
      "model_username",
      "nickname",
      "name",
      "displayName",
      "display_name",
      "handle",
    ])
  );
  if (!username) return null;

  const previewUrls = collectPreviewUrls(raw);
  const stream = recordOf(raw.stream);
  const streamUrls = recordOf(stream.urls);
  const streamUrl =
    asText(
      firstValue(raw, ["streamUrl", "stream_url", "hlsUrl", "hls_url", "hls", "m3u8"])
    ) ||
    asText(firstValue(stream, ["url", "hls", "m3u8"])) ||
    asText(firstValue(streamUrls, ["original", "480p", "720p", "240p", "url"]));

  const liveValue = firstValue(raw, [
    "isLive",
    "is_live",
    "live",
    "status",
    "online",
    "isOnline",
    "is_online",
  ]);
  const status = asText(liveValue);
  const normalizedStatus = status?.toLowerCase();
  const liveFromStatus = normalizedStatus
    ? ["live", "online", "1", "true", "yes", "public", "groupshow", "group_show"].includes(
        normalizedStatus
      )
      ? true
      : ["offline", "off", "0", "false", "no", "private", "p2p", "virtualprivate", "p2pvoice"].includes(
          normalizedStatus
        )
        ? false
        : undefined
    : undefined;

  const tags = asTags(
    firstValue(raw, ["tags", "tagList", "tag_list", "labels", "categories", "category", "tag"])
  );
  const resolution = asText(
    firstValue(raw, ["resolution", "quality", "videoQuality", "video_quality", "hd"])
  );
  const id = firstValue(raw, ["id", "modelId", "model_id", "userId", "user_id", "username", "login"]);

  const snapshotUrl =
    asImageUrl(firstValue(raw, ["snapshotUrl", "snapshot_url"])) || previewUrls[0];
  const widgetPreviewUrl =
    asImageUrl(firstValue(raw, ["widgetPreviewUrl", "widget_preview_url"])) || snapshotUrl;
  const popularSnapshotUrl = asImageUrl(
    firstValue(raw, ["popularSnapshotUrl", "popular_snapshot_url"])
  );
  const verifiedPopularSnapshotUrl = asImageUrl(
    firstValue(raw, ["verifiedPopularSnapshotUrl", "verified_popular_snapshot_url"])
  );
  const imageUrl =
    asImageUrl(firstValue(raw, ["imageUrl", "image_url", "image"])) || popularSnapshotUrl;
  const thumbUrl =
    asImageUrl(firstValue(raw, ["thumbUrl", "thumb_url", "thumbnailUrl", "thumbnail_url", "thumbnail"])) ||
    imageUrl;
  const avatarUrl =
    asImageUrl(firstValue(raw, ["avatarUrl", "avatar_url", "avatar"])) || previewUrls[0];
  const previewUrlThumbBig = asImageUrl(
    firstValue(raw, ["previewUrlThumbBig", "preview_url_thumb_big"])
  );
  const previewUrlThumbSmall = asImageUrl(
    firstValue(raw, ["previewUrlThumbSmall", "preview_url_thumb_small"])
  );

  const roomUrl = asText(
    firstValue(raw, [
      "affiliateUrl",
      "affiliate_url",
      "roomUrl",
      "room_url",
      "room",
      "roomLink",
      "room_link",
      "url",
      "link",
      "profileUrl",
      "profile_url",
    ])
  );
  const gender = asText(firstValue(raw, ["gender", "profileGender", "profile_gender", "sex"]));
  const broadcastGender = asText(firstValue(raw, ["broadcastGender", "broadcast_gender"]));
  const interactiveToys = asStringList(
    firstValue(raw, ["broadcastInteractiveToy", "broadcast_interactive_toy"])
  );

  return {
    ...raw,
    id: typeof id === "string" || typeof id === "number" ? id : username,
    username,
    displayName: asText(firstValue(raw, ["displayName", "display_name", "name", "nickname"])) || username,
    name: asText(raw.name) || username,
    subject: asText(
      firstValue(raw, [
        "subject",
        "statusText",
        "status_text",
        "description",
        "headline",
        "title",
        "topic",
      ])
    ),
    previewUrl: previewUrls[0],
    previewUrls,
    thumbnailUrl: thumbUrl || previewUrls[0],
    snapshotUrl,
    widgetPreviewUrl,
    popularSnapshotUrl,
    verifiedPopularSnapshotUrl,
    imageUrl,
    thumbUrl,
    previewUrlThumbBig,
    previewUrlThumbSmall,
    avatar: avatarUrl,
    avatarUrl,
    roomUrl,
    affiliateUrl: asText(
      firstValue(raw, ["affiliateUrl", "affiliate_url", "affiliateLink", "affiliate_link"])
    ),
    streamUrl,
    hlsUrl: streamUrl,
    viewersCount: asCount(
      firstValue(raw, [
        "viewersCount",
        "viewers_count",
        "viewerCount",
        "viewer_count",
        "usersCount",
        "users_count",
        "viewers",
        "numViewers",
        "num_viewers",
      ])
    ),
    usersCount: asCount(
      firstValue(raw, [
        "usersCount",
        "users_count",
        "viewersCount",
        "viewers_count",
        "viewers",
        "numViewers",
        "num_viewers",
      ])
    ),
    tags,
    resolution,
    isLive: asBoolean(liveValue) ?? liveFromStatus ?? true,
    isVr:
      asBoolean(firstValue(raw, ["isVr", "is_vr", "vr"])) ??
      asBoolean(firstValue(raw, ["broadcastVR", "broadcast_vr"])) ??
      tags?.some((tag) => tag.toLowerCase() === "vr" || tag.toLowerCase().includes("/vr")),
    broadcastVR: asBoolean(firstValue(raw, ["broadcastVR", "broadcast_vr"])),
    isMobile:
      asBoolean(firstValue(raw, ["isMobile", "is_mobile", "mobile"])) ??
      asBoolean(firstValue(raw, ["broadcastMobile", "broadcast_mobile"])),
    broadcastMobile: asBoolean(firstValue(raw, ["broadcastMobile", "broadcast_mobile"])),
    isLovense:
      asBoolean(firstValue(raw, ["isLovense", "is_lovense", "lovense"])) ??
      Boolean(interactiveToys?.length),
    broadcastInteractiveToy: interactiveToys,
    isNew: asBoolean(firstValue(raw, ["isNew", "is_new", "new"])),
    isHd:
      asBoolean(firstValue(raw, ["isHd", "is_hd"])) ??
      asBoolean(firstValue(raw, ["broadcastHD", "broadcast_hd"])) ??
      Boolean(resolution?.toLowerCase().includes("hd")),
    broadcastHD: asBoolean(firstValue(raw, ["broadcastHD", "broadcast_hd"])),
    isBdsm:
      asBoolean(firstValue(raw, ["isBdsm", "is_bdsm", "bdsm"])) ??
      (tags ? tags.some((tag) => BDSM_PATTERN.test(tag)) : undefined),
    gender,
    broadcastGender,
    country: asText(
      firstValue(raw, ["modelsCountry", "models_country", "country", "countryCode", "country_code"])
    ),
    modelsCountry: asText(firstValue(raw, ["modelsCountry", "models_country"])),
    status,
  } as StripcashModel;
}

export function extractModelsArray(data: unknown): StripcashModel[] {
  if (Array.isArray(data)) {
    return data
      .map(normalizeStripcashModel)
      .filter((model): model is StripcashModel => model !== null);
  }
  const obj = recordOf(data);
  for (const key of ["models", "result", "data", "results", "items", "response", "list"]) {
    const nested = obj[key];
    if (Array.isArray(nested)) {
      return nested
        .map(normalizeStripcashModel)
        .filter((model): model is StripcashModel => model !== null);
    }
    if (nested && typeof nested === "object") {
      const models = extractModelsArray(nested);
      if (models.length) return models;
    }
  }
  return [];
}

export function modelPreviewSources(model: StripcashModel): string[] {
  const candidates = [
    ...(Array.isArray(model.previewUrls) ? model.previewUrls : []),
    model.previewUrl,
    model.snapshotUrl,
    model.widgetPreviewUrl,
    model.popularSnapshotUrl,
    model.verifiedPopularSnapshotUrl,
    model.imageUrl,
    model.thumbUrl,
    model.thumbnailUrl,
    model.previewUrlThumbBig,
    model.previewUrlThumbSmall,
    model.avatar,
    model.avatarUrl,
  ];
  return uniqueStrings(
    candidates.map((value) => (typeof value === "string" ? asImageUrl(value) : undefined))
  );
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
  const userId = process.env.STRIPCASH_USER_ID;
  if (userId) room.searchParams.set("tourId", userId);
  return room.toString();
}
