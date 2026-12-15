import { NextRequest, NextResponse } from "next/server";
import {
  buildApiFilterParams,
  getSpecialCategoryFilter,
  mapSearchToTag,
} from "@/lib/modelFilters";
import { normalizeModels } from "@/lib/stripcashUtils";

const DEFAULT_USER_ID =
  "724d1086ec244c5a6586e3464ef86a997f4282651cb73c47223c7a31f3d122cb";

function apiRoot(): string {
  const configured = process.env.STRIPCASH_API_BASE || "https://go.whitetrafsa.com";
  return configured.replace(/\/+$/, "").replace(/\/api$/i, "");
}

function isOn(value: string | null | undefined): boolean {
  return value === "1" || value === "true";
}

function buildUpstreamParams(searchParams: URLSearchParams, userId: string): URLSearchParams {
  const params = new URLSearchParams();
  params.set("userId", userId);

  const requestedLimit = Number(searchParams.get("limit") || "60");
  const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 60) : 60;
  params.set("limit", String(limit));

  const category = searchParams.get("category") || "";
  const special = category ? getSpecialCategoryFilter(category) : null;
  const fromFilter = buildApiFilterParams({
    filter: searchParams.get("filter") || undefined,
    value: searchParams.get("value") || undefined,
    category: category || undefined,
  });

  let tag =
    searchParams.get("tag") ||
    fromFilter.tag ||
    special?.tag ||
    mapSearchToTag(searchParams.get("q") || "") ||
    "";

  if (tag === "teen" || tag.includes("18")) tag = "";

  const isNew = isOn(searchParams.get("isNew")) || isOn(fromFilter.isNew) || isOn(special?.isNew);
  const broadcastVR =
    isOn(searchParams.get("broadcastVR")) ||
    isOn(searchParams.get("isVr")) ||
    isOn(fromFilter.broadcastVR) ||
    isOn(special?.broadcastVR);
  const goalEnabled =
    isOn(searchParams.get("goalEnabled")) ||
    isOn(fromFilter.goalEnabled) ||
    isOn(special?.goalEnabled);

  if (!tag && !isNew && !broadcastVR && !goalEnabled) tag = "girls";

  if (tag) params.set("tag", tag);
  if (isNew) params.set("isNew", "1");
  if (broadcastVR) params.set("broadcastVR", "1");
  if (goalEnabled) params.set("goalEnabled", "1");

  return params;
}

async function fetchFeed(url: string): Promise<unknown> {
  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    next: { revalidate: 30 },
  });
  if (!response.ok) {
    throw new Error(`Feed request failed (${response.status})`);
  }
  return response.json();
}

export async function GET(req: NextRequest) {
  const userId = process.env.STRIPCASH_USER_ID || DEFAULT_USER_ID;
  const params = buildUpstreamParams(req.nextUrl.searchParams, userId);
  const root = apiRoot();
  const urls = [`${root}/api/models?${params.toString()}`, `${root}/api/models/online?${params.toString()}`];

  let lastError = "Live feed is temporarily unavailable";

  for (const url of urls) {
    try {
      const payload = await fetchFeed(url);
      const models = normalizeModels(payload, userId);
      if (models.length > 0 || url === urls[urls.length - 1]) {
        return NextResponse.json(
          { models },
          { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } }
        );
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
    }
  }

  return NextResponse.json(
    { models: [], error: lastError },
    {
      status: 200,
      headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" },
    }
  );
}
