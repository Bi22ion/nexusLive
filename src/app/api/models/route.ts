import { NextRequest, NextResponse } from "next/server";

const STRIPCASH_API_BASE =
  process.env.STRIPCASH_API_BASE || "https://go.whitetrafra.com/api";
const STRIPCASH_API_KEY = process.env.STRIPCASH_API_KEY;
const STRIPCASH_DOMAIN = process.env.STRIPCASH_DOMAIN;
const STRIPCASH_MODELS_PATH = process.env.STRIPCASH_MODELS_PATH === "models" ? "models" : "models/online";
const FILTER_KEYS = [
  "tag",
  "limit",
  "offset",
  "strict",
  "broadcastHD",
  "broadcastMobile",
  "ageRange",
  "ethnicity",
  "bodyType",
  "tags",
  "gender",
  "isVr",
  "isMobile",
  "isLovense",
  "isNew",
  "isHd",
  "sortBy",
] as const;

function extractModelsArray(data: unknown): unknown[] | null {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return null;

  const obj = data as Record<string, unknown>;
  for (const key of ["models", "result", "data", "results", "items", "response", "list"]) {
    if (Array.isArray(obj[key])) return obj[key] as unknown[];
    const nested = obj[key];
    if (nested && typeof nested === "object") {
      const found = extractModelsArray(nested);
      if (found) return found;
    }
  }
  return null;
}

const responseHeaders = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest) {
  const userId = process.env.STRIPCASH_USER_ID;
  if (!userId) {
    return NextResponse.json(
      { models: [], error: "STRIPCASH_USER_ID is not configured", diagnostic: "Missing server configuration" },
      { status: 500, headers: responseHeaders }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const params = new URLSearchParams({ userId });
    if (STRIPCASH_DOMAIN) params.set("domain", STRIPCASH_DOMAIN);
    for (const key of FILTER_KEYS) {
      const value = searchParams.get(key);
      if (value) params.set(key, key === "limit" ? String(Math.min(100, Math.max(1, Number(value) || 24))) : value);
    }

    const base = STRIPCASH_API_BASE.replace(/\/+$/, "");
    const upstreamUrl = `${base}/${STRIPCASH_MODELS_PATH}?${params.toString()}`;
    const headers: Record<string, string> = { Accept: "application/json" };
    if (STRIPCASH_API_KEY) {
      headers.Authorization = `Bearer ${STRIPCASH_API_KEY}`;
      headers["X-Api-Key"] = STRIPCASH_API_KEY;
    }
    if (STRIPCASH_DOMAIN) {
      headers.Origin = `https://${STRIPCASH_DOMAIN}`;
      headers.Referer = `https://${STRIPCASH_DOMAIN}/`;
    }

    const res = await fetch(upstreamUrl, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(12000),
      cache: "no-store",
    });

    if (!res.ok) {
      return NextResponse.json(
        { models: [], error: `Stripcash API returned HTTP ${res.status}`, diagnostic: `Upstream HTTP ${res.status}` },
        { status: 502, headers: responseHeaders }
      );
    }

    const data: unknown = await res.json();
    const models = extractModelsArray(data);
    if (!models) {
      return NextResponse.json(
        { models: [], error: "Stripcash returned an unrecognized response", diagnostic: "Unexpected response shape" },
        { status: 502, headers: responseHeaders }
      );
    }

    return NextResponse.json({ models, diagnostic: models.length ? null : "Empty response: no matching models were returned" }, { headers: responseHeaders });
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "TimeoutError";
    const message = isTimeout ? "Stripcash API request timed out" : "Could not reach the Stripcash API";
    return NextResponse.json(
      { models: [], error: message, diagnostic: isTimeout ? "Upstream timeout" : "Network or invalid JSON response" },
      { status: 502, headers: responseHeaders }
    );
  }
}
